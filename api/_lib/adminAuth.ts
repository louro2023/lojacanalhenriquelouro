import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';

export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

// All instances must share the same secret in Vercel environment variables.
function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET || '';
  if (secret.length < 32) throw new Error('Configure SESSION_SECRET com pelo menos 32 caracteres.');
  return secret;
}

function sha256Digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256Digest(a), sha256Digest(b));
}

export function getEnvAdminCredentials(): { username: string; password: string }[] {
  if (process.env.ADMIN_USERS) {
    try {
      const users: unknown = JSON.parse(process.env.ADMIN_USERS);
      if (Array.isArray(users) && users.length > 0 && users.length <= 30 &&
          users.every(user => user && typeof user.username === 'string' &&
            /^[a-zA-Z0-9_.-]{3,32}$/.test(user.username) &&
            typeof user.password === 'string' && user.password.length >= 12 && user.password.length <= 128) &&
          new Set(users.map(user => user.username)).size === users.length) return users;
    } catch { /* Invalid configuration fails closed. */ }
    return [];
  }
  const password = process.env.ADMIN_PASSWORD || '';
  const username = (process.env.ADMIN_USERNAME || 'admin').trim();
  return password.length >= 12 && password.length <= 128 && /^[a-zA-Z0-9_.-]{3,32}$/.test(username)
    ? [{ username, password }] : [];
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
    .createHmac('sha256', sessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyAdminToken(token: string): SessionPayload | null {
  if ((process.env.SESSION_SECRET || '').length < 32) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', sessionSecret())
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
      decoded.exp <= Date.now() ||
      !getEnvAdminCredentials().some(user => user.username === decoded.sub)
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
  const configured = getEnvAdminCredentials().length > 0 && (process.env.SESSION_SECRET || '').length >= 32;
  const isVercel = process.env.VERCEL === '1';
  return {
    configuredViaEnv: configured,
    needsSetup: false,
    storageWritable: !isVercel,
    platform: isVercel ? 'vercel' : 'node',
    ...(!configured ? { error: 'Configure ADMIN_USERNAME, ADMIN_PASSWORD (mínimo 12 caracteres) e SESSION_SECRET (mínimo 32 caracteres) no servidor e faça um novo deploy. Para vários administradores, use ADMIN_USERS.' } : {}),
  };
}

// Credentials must never be claimed through a public first-run endpoint.
export function setupInitialAdmin(_username: unknown, _password: unknown) {
  return { status: 403, body: { error: 'Configure os administradores nas variáveis de ambiente da hospedagem.' } };
}

export function loginAdmin(usernameRaw: unknown, passwordRaw: unknown): {
  status: number;
  body: Record<string, unknown>;
} {
  const username = typeof usernameRaw === 'string' ? usernameRaw.trim() : '';
  const password = typeof passwordRaw === 'string' ? passwordRaw : '';
  const users = getEnvAdminCredentials();
  if (!users.length || (process.env.SESSION_SECRET || '').length < 32) {
    return { status: 503, body: { error: 'Acesso administrativo não configurado no servidor.' } };
  }
  if (!username || !password || username.length > 32 || password.length > 128) {
    return { status: 400, body: { error: 'Informe usuário e senha válidos.' } };
  }
  let matched: string | null = null;
  for (const user of users) {
    const userMatch = timingSafeStringEqual(username, user.username);
    const passMatch = timingSafeStringEqual(password, user.password);
    if (userMatch && passMatch) matched = user.username;
  }
  if (!matched) return { status: 401, body: { error: 'Usuário ou senha inválidos.' } };
  return { status: 200, body: { token: signAdminToken(matched), username: matched, expiresInMs: SESSION_TTL_MS } };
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
    if (Buffer.byteLength(JSON.stringify(req.body), 'utf8') > maxBytes) {
      return { ok: false, status: 413, error: 'Requisição acima do limite permitido.' };
    }
    return { ok: true, data: req.body as Record<string, any> };
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
      return { ok: false, status: 413, error: 'Requisição acima do limite permitido.' };
    }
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
