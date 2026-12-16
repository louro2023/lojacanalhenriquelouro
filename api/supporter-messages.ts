import { readJsonBody } from './_lib/adminAuth.ts';
import {
  ensureSchema,
  getSql,
  sendJson,
  databaseError,
  PUBLIC_CACHE,
  validText,
  type ApiRequest,
} from './_lib/db.ts';
import type { ServerResponse } from 'node:http';

// GET  /api/supporter-messages -> ultimas 15 mensagens
// POST /api/supporter-messages -> nova mensagem (validacao equivalente as antigas firestore.rules)
export default async function handler(req: ApiRequest, res: ServerResponse) {
  try {
    if (req.method === 'GET') {
      await ensureSchema();
      const sql = getSql();
      const rows = await sql`
        SELECT id, name, message, game_requested, created_at
        FROM supporter_messages ORDER BY created_ts DESC LIMIT 15`;
      const messages = rows.map((row: Record<string, any>) => ({
        id: row.id,
        name: row.name,
        message: row.message,
        gameRequested: row.game_requested,
        createdAt: row.created_at,
      }));
      sendJson(res, 200, { messages }, PUBLIC_CACHE);
      return;
    }

    if (req.method === 'POST') {
      const parsed = await readJsonBody(req, 4 * 1024);
      if (parsed.ok === false) { sendJson(res, parsed.status, { error: parsed.error }); return; }
      const name = validText(parsed.data.name, 60, true);
      const message = validText(parsed.data.message, 300, true);
      const gameRequested = validText(parsed.data.gameRequested, 120);
      if (name === null || message === null || gameRequested === null) {
        sendJson(res, 400, { error: 'Mensagem invalida.' });
        return;
      }
      await ensureSchema();
      const sql = getSql();
      const id = `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      const createdAt = new Date().toLocaleDateString('pt-BR');
      await sql`
        INSERT INTO supporter_messages (id, name, message, game_requested, created_at)
        VALUES (${id}, ${name}, ${message}, ${gameRequested || message}, ${createdAt})`;
      sendJson(res, 201, { success: true, id });
      return;
    }

    sendJson(res, 405, { error: 'Metodo nao permitido.' });
  } catch (error) {
    databaseError(res, 'Supporter messages API', error);
  }
}
