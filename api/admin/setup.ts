import type { IncomingMessage, ServerResponse } from 'node:http';
import { readJsonBody, setupInitialAdmin } from '../_lib/adminAuth.ts';

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Método não permitido.' });
    return;
  }

  const parsed = await readJsonBody(req, 64 * 1024);
  if (parsed.ok === false) {
    sendJson(res, parsed.status, { error: parsed.error });
    return;
  }

  const result = setupInitialAdmin(parsed.data.username, parsed.data.password);
  sendJson(res, result.status, result.body);
}
