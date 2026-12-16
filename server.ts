import 'dotenv/config';
import adminGamesHandler from './api/admin/games.ts';
import migrateFirebaseHandler from './api/admin/migrate-firebase.ts';
import gamesHandler from './api/games.ts';
import supporterMessagesHandler from './api/supporter-messages.ts';
import gameRequestsHandler from './api/game-requests.ts';
import settingsHandler from './api/settings.ts';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  getAdminAuthStatus,
  setupInitialAdmin,
  loginAdmin,
  verifyBearerHeader,
  detectImageExtension,
} from './api/_lib/adminAuth.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const UPLOADS_ROOT = path.resolve(process.cwd(), 'public', 'uploads');
const COVERS_UPLOAD_DIR = path.resolve(UPLOADS_ROOT, 'covers');
fs.mkdirSync(COVERS_UPLOAD_DIR, { recursive: true });

interface AuthenticatedRequest extends Request {
  adminUser?: string;
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const check = verifyBearerHeader(req.headers.authorization);
  if (!check.ok) {
    res.status(401).json({ error: check.error || 'Autenticação administrativa necessária.' });
    return;
  }
  req.adminUser = check.username;
  next();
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

  // Prevent caching on admin API routes
  app.use('/api/admin', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    next();
  });

  app.post('/api/admin/games', express.json({ limit: '64kb' }), (req, res) => {
    void adminGamesHandler(req, res);
  });

  // Migracao unica Firebase -> Postgres (admin)
  app.post('/api/admin/migrate-firebase', express.json({ limit: '64kb' }), (req, res) => {
    void migrateFirebaseHandler(req, res);
  });

  // Rotas publicas de dados (Postgres Neon). Sem DATABASE_URL local, retornam
  // erro claro e o cliente cai para INITIAL_GAMES, como fazia offline.
  app.all('/api/games', express.json({ limit: '64kb' }), (req, res) => {
    void gamesHandler(req, res);
  });
  app.all('/api/supporter-messages', express.json({ limit: '64kb' }), (req, res) => {
    void supporterMessagesHandler(req, res);
  });
  app.all('/api/game-requests', express.json({ limit: '64kb' }), (req, res) => {
    void gameRequestsHandler(req, res);
  });
  app.all('/api/settings', express.json({ limit: '64kb' }), (req, res) => {
    void settingsHandler(req, res);
  });

  // Admin auth status (checks if configured via env or first-run setup needed)
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    res.json(getAdminAuthStatus());
  });

  // One-time first-run admin setup when process.env.ADMIN_PASSWORD is unset
  app.post('/api/admin/setup', express.json({ limit: '64kb' }), (req: Request, res: Response) => {
    const result = setupInitialAdmin(req.body?.username, req.body?.password);
    res.status(result.status).json(result.body);
  });

  // Admin login
  app.post('/api/admin/login', express.json({ limit: '64kb' }), (req: Request, res: Response) => {
    const result = loginAdmin(req.body?.username, req.body?.password);
    res.status(result.status).json(result.body);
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
