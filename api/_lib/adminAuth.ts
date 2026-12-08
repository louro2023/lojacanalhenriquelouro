import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';

export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

// Ephemeral fallback signing key when SESSION_SECRET is unset (never stored in files)
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface ClaimedAdminRecord {
  username: string;
  salt: string;
  hashHex: string;
}

// One-time first-run admin credential claim when env secret is unset
let claimedAdmin: ClaimedAdminRecord | null = null;

function sha256Digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256Digest(a), sha256Digest(b));
}

export function getEnvAdminCredentials(): { username: string; password: string } | null {
  const password = (process.env.ADMIN_PASSWORD || '').trim();
  if (!password) return null;
  const username = (process.env.ADMIN_USERNAME || 'admin').trim() || 'admin';
  return { username, password };
}

function hashPasswordScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyClaimedPassword(password: string, record: ClaimedAdminRecord): boolean {
  const candidateHex = hashPasswordScrypt(password, record.salt);
  const candidateBuf = Buffer.from(candidateHex, 'hex');
  const storedBuf = Buffer.from(record.hashHex, 'hex');
  if (candidateBuf.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(candidateBuf, storedBuf);
}

export interface SessionPayload {
  sub: string;
  role: 'admin';
  iat: number;
  exp: number;
}

export function signAdminToken(username: string): string {
  const now = Date.now();
  const payload: SessionPayload = {
    sub: username,
    role: 'admin',
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyAdminToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  if (!timingSafeStringEqual(providedSig, expectedSig)) return null;

  try {
    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as Partial<SessionPayload>;
    if (
      decoded.role !== 'admin' ||
      typeof decoded.sub !== 'string' ||
      typeof decoded.exp !== 'number' ||
      decoded.exp <= Date.now()
    ) {
      return null;
    }
    return decoded as SessionPayload;
  } catch {
    return null;
  }
}

export function verifyBearerHeader(authHeader: string | undefined): {
  ok: boolean;
  username?: string;
  error?: string;
} {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, error: 'Autenticação administrativa necessária.' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const verified = verifyAdminToken(token);
  if (!verified) {
    return { ok: false, error: 'Sessão administrativa inválida ou expirada.' };
  }
  return { ok: true, username: verified.sub };
}

export function getAdminAuthStatus() {
  const envCreds = getEnvAdminCredentials();
  const isVercel = process.env.VERCEL === '1';
  return {
    configuredViaEnv: !!envCreds,
    needsSetup: !envCreds && !claimedAdmin,
    storageWritable: !isVercel,
    platform: isVercel ? 'vercel' : 'node',
    vercelEnv: process.env.VERCEL_ENV || '',
    hasAdminUsernameEnv: Boolean((process.env.ADMIN_USERNAME || '').trim()),
    hasAdminPasswordEnv: Boolean((process.env.ADMIN_PASSWORD || '').trim()),
  };
}

export function setupInitialAdmin(usernameRaw: unknown, passwordRaw: unknown): {
  status: number;
  body: Record<string, unknown>;
} {
  if (getEnvAdminCredentials() || claimedAdmin) {
    return {
      status: 409,
      body: { error: 'O acesso administrativo já foi configurado.' },
    };
  }

  const username = typeof usernameRaw === 'string' ? usernameRaw.trim() : '';
  const password = typeof passwordRaw === 'string' ? passwordRaw : '';

  if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
    return {
      status: 400,
      body: { error: 'Usuário inválido. Use de 3 a 32 caracteres alfanuméricos.' },
    };
  }
  if (password.length < 6 || password.length > 128) {
    return {
      status: 400,
      body: { error: 'A senha deve ter entre 6 e 128 caracteres.' },
    };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hashHex = hashPasswordScrypt(password, salt);
  claimedAdmin = { username, salt, hashHex };

  const token = signAdminToken(username);
  return {
    status: 201,
    body: {
      token,
      username,
      expiresInMs: SESSION_TTL_MS,
    },
  };
}

export function loginAdmin(usernameRaw: unknown, passwordRaw: unknown): {
  status: number;
  body: Record<string, unknown>;
} {
  const username = typeof usernameRaw === 'string' ? usernameRaw.trim() : '';
  const password = typeof passwordRaw === 'string' ? passwordRaw : '';

  if (!username || !password) {
    return {
      status: 400,
      body: { error: 'Informe usuário e senha.' },
    };
  }

  const envCreds = getEnvAdminCredentials();
  if (envCreds) {
    const userMatch = timingSafeStringEqual(username, envCreds.username);
    const passMatch = timingSafeStringEqual(password, envCreds.password);
    if (!userMatch || !passMatch) {
      return {
        status: 401,
        body: { error: 'Usuário ou senha inválidos.' },
      };
    }
    const token = signAdminToken(envCreds.username);
    return {
      status: 200,
      body: { token, username: envCreds.username, expiresInMs: SESSION_TTL_MS },
    };
  }

  if (!claimedAdmin) {
    return {
      status: 409,
      body: {
        error: 'Administrador ainda não configurado. Defina o acesso inicial.',
        needsSetup: true,
      },
    };
  }

  const userMatch = timingSafeStringEqual(username, claimedAdmin.username);
  const passMatch = verifyClaimedPassword(password, claimedAdmin);
  if (!userMatch || !passMatch) {
    return {
      status: 401,
      body: { error: 'Usuário ou senha inválidos.' },
    };
  }

  const token = signAdminToken(claimedAdmin.username);
  return {
    status: 200,
    body: { token, username: claimedAdmin.username, expiresInMs: SESSION_TTL_MS },
  };
}

export function detectImageExtension(buffer: Buffer, mimeType: string): 'jpg' | 'png' | 'webp' | null {
  if (buffer.length < 12) return null;
  if (
    mimeType === 'image/jpeg' &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'jpg';
  }
  if (
    mimeType === 'image/png' &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'png';
  }
  if (
    mimeType === 'image/webp' &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

export async function readJsonBody(
  req: IncomingMessage & { body?: unknown },
  maxBytes: number
): Promise<{ ok: true; data: Record<string, any> } | { ok: false; status: number; error: string }> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return { ok: true, data: req.body as Record<string, any> };
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      if (parsed && typeof parsed === 'object') {
        return { ok: true, data: parsed as Record<string, any> };
      }
    } catch {
      return { ok: false, status: 400, error: 'Formato JSON inválido na requisição.' };
    }
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        settled = true;
        resolve({ ok: false, status: 413, error: 'Arquivo ou requisição acima do limite permitido.' });
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({ ok: true, data: {} });
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          resolve({ ok: true, data: parsed as Record<string, any> });
        } else {
          resolve({ ok: false, status: 400, error: 'Formato JSON inválido na requisição.' });
        }
      } catch {
        resolve({ ok: false, status: 400, error: 'Formato JSON inválido na requisição.' });
      }
    });

    req.on('error', () => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, status: 400, error: 'Erro ao ler dados da requisição.' });
    });
  });
}
