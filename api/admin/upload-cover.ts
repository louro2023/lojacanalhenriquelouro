import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyBearerHeader } from '../_lib/adminAuth.ts';

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Método não permitido.' });
    return;
  }

  const check = verifyBearerHeader(req.headers.authorization);
  if (!check.ok) {
    sendJson(res, 401, { error: check.error || 'Autenticação administrativa necessária.' });
    return;
  }

  sendJson(res, 501, {
    error:
      'Na hospedagem Vercel o disco é somente leitura. Cole a URL pública da imagem de capa (https://...) no campo de URL.',
  });
}
