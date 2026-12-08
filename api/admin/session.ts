import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyBearerHeader } from '../_lib/adminAuth.ts';

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.end(JSON.stringify(body));
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Método não permitido.' });
    return;
  }

  const check = verifyBearerHeader(req.headers.authorization);
  if (!check.ok) {
    sendJson(res, 401, { error: check.error || 'Não autorizado.' });
    return;
  }

  sendJson(res, 200, { authenticated: true, username: check.username });
}
