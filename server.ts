import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral fallback signing key when SESSION_SECRET is unset (never stored in files)
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

interface ClaimedAdminRecord {
  username: string;
  salt: string;
  hashHex: string;
}

// One-time first-run admin credential claim when env secret is unset
let claimedAdmin: ClaimedAdminRecord | null = null;

const UPLOADS_ROOT = path.resolve(process.cwd(), 'public', 'uploads');
const COVERS_UPLOAD_DIR = path.resolve(UPLOADS_ROOT, 'covers');
fs.mkdirSync(COVERS_UPLOAD_DIR, { recursive: true });

function sha256Digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function timingSafeStringEqual(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256Digest(a), sha256Digest(b));
}

function getEnvAdminCredentials(): { username: string; password: string } | null {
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

interface SessionPayload {
  sub: string;
  role: 'admin';
  iat: number;
  exp: number;
}

function signAdminToken(username: string): string {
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

function verifyAdminToken(token: string): SessionPayload | null {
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

interface AuthenticatedRequest extends Request {
  adminUser?: string;
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autenticação administrativa necessária.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const verified = verifyAdminToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Sessão administrativa inválida ou expirada.' });
    return;
  }
  req.adminUser = verified.sub;
  next();
}

function detectImageExtension(buffer: Buffer, mimeType: string): 'jpg' | 'png' | 'webp' | null {
  if (buffer.length < 12) return null;
  // JPEG magic: FF D8 FF
  if (
    mimeType === 'image/jpeg' &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'jpg';
  }
  // PNG magic: 89 50 4E 47 0D 0A 1A 0A
  if (
    mimeType === 'image/png' &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'png';
  }
  // WEBP magic: RIFF....WEBP
  if (
    mimeType === 'image/webp' &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

async function startServer() {
  const app = express();

  app.disable('x-powered-by');

  // Serve uploaded cover assets safely
  app.use(
    '/uploads',
    express.static(UPLOADS_ROOT, {
      fallthrough: true,
      maxAge: '1d',
      index: false,
    })
  );

  // Admin auth status (checks if configured via env or first-run setup needed)
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const envCreds = getEnvAdminCredentials();
    res.json({
      configuredViaEnv: !!envCreds,
      needsSetup: !envCreds && !claimedAdmin,
    });
  });

  // One-time first-run admin setup when process.env.ADMIN_PASSWORD is unset
  app.post('/api/admin/setup', express.json({ limit: '64kb' }), (req: Request, res: Response) => {
    if (getEnvAdminCredentials() || claimedAdmin) {
      res.status(409).json({ error: 'O acesso administrativo já foi configurado.' });
      return;
    }

    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
      res.status(400).json({ error: 'Usuário inválido. Use de 3 a 32 caracteres alfanuméricos.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'A senha deve ter entre 6 e 128 caracteres.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hashHex = hashPasswordScrypt(password, salt);
    claimedAdmin = { username, salt, hashHex };

    const token = signAdminToken(username);
    res.status(201).json({
      token,
      username,
      expiresInMs: SESSION_TTL_MS,
    });
  });

  // Admin login
  app.post('/api/admin/login', express.json({ limit: '64kb' }), (req: Request, res: Response) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Informe usuário e senha.' });
      return;
    }

    const envCreds = getEnvAdminCredentials();
    if (envCreds) {
      const userMatch = timingSafeStringEqual(username, envCreds.username);
      const passMatch = timingSafeStringEqual(password, envCreds.password);
      if (!userMatch || !passMatch) {
        res.status(401).json({ error: 'Usuário ou senha inválidos.' });
        return;
      }
      const token = signAdminToken(envCreds.username);
      res.json({ token, username: envCreds.username, expiresInMs: SESSION_TTL_MS });
      return;
    }

    if (!claimedAdmin) {
      res.status(409).json({
        error: 'Administrador ainda não configurado. Defina o acesso inicial.',
        needsSetup: true,
      });
      return;
    }

    const userMatch = timingSafeStringEqual(username, claimedAdmin.username);
    const passMatch = verifyClaimedPassword(password, claimedAdmin);
    if (!userMatch || !passMatch) {
      res.status(401).json({ error: 'Usuário ou senha inválidos.' });
      return;
    }

    const token = signAdminToken(claimedAdmin.username);
    res.json({ token, username: claimedAdmin.username, expiresInMs: SESSION_TTL_MS });
  });

  // Verify active Bearer session
  app.get('/api/admin/session', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    res.json({ authenticated: true, username: req.adminUser });
  });

  // Authenticated cover upload (stores static file on disk and returns public path, avoiding Firestore base64 bloat)
  app.post(
    '/api/admin/upload-cover',
    express.json({ limit: '8mb' }),
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : '';
      const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64.trim() : '';

      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
        res.status(400).json({ error: 'Formato inválido. Envie uma imagem JPG, PNG ou WEBP.' });
        return;
      }

      const rawBase64 = dataBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
      if (!rawBase64 || rawBase64.length > 7_200_000) {
        res.status(400).json({ error: 'Imagem muito grande. O limite máximo é 5 MB.' });
        return;
      }

      const buffer = Buffer.from(rawBase64, 'base64');
      if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
        res.status(400).json({ error: 'Imagem inválida ou acima de 5 MB.' });
        return;
      }

      const ext = detectImageExtension(buffer, mimeType);
      if (!ext) {
        res.status(400).json({ error: 'Arquivo de imagem corrompido ou incompatível.' });
        return;
      }

      const safeFilename = `cover_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
      const resolvedPath = path.resolve(COVERS_UPLOAD_DIR, safeFilename);
      if (!resolvedPath.startsWith(COVERS_UPLOAD_DIR + path.sep)) {
        res.status(400).json({ error: 'Caminho de arquivo inválido.' });
        return;
      }

      fs.writeFileSync(resolvedPath, buffer);
      res.status(201).json({ coverUrl: `/uploads/covers/${safeFilename}` });
    }
  );

  // Ensure API routes always respond with JSON on parse/size/unexpected errors
  app.use('/api', (err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Arquivo ou requisição acima do limite permitido.' });
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'Formato JSON inválido na requisição.' });
      return;
    }
    res.status(500).json({ error: 'Erro interno no servidor.' });
  });

  // Mount Vite middlewares in development or static dist in production
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
