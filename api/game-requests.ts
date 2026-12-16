import { readJsonBody } from './_lib/adminAuth.ts';
import {
  ensureSchema,
  getSql,
  sendJson,
  databaseError,
  PUBLIC_CACHE,
  validText,
  ID_PATTERN,
  type ApiRequest,
} from './_lib/db.ts';
import type { ServerResponse } from 'node:http';

// GET  /api/game-requests                          -> lista de pedidos
// POST /api/game-requests {gameTitle,userName,notes} -> novo pedido
// POST /api/game-requests {action:'like',id,delta}   -> curtir/descurtir (+1 ou -1)
export default async function handler(req: ApiRequest, res: ServerResponse) {
  try {
    if (req.method === 'GET') {
      await ensureSchema();
      const sql = getSql();
      const rows = await sql`
        SELECT id, game_title, user_name, notes, likes, status, created_at
        FROM game_requests ORDER BY created_ts DESC LIMIT 300`;
      const requests = rows.map((row: Record<string, any>) => ({
        id: row.id,
        gameTitle: row.game_title,
        userName: row.user_name,
        notes: row.notes,
        likes: row.likes,
        status: row.status,
        createdAt: row.created_at,
      }));
      sendJson(res, 200, { requests }, PUBLIC_CACHE);
      return;
    }

    if (req.method === 'POST') {
      const parsed = await readJsonBody(req, 4 * 1024);
      if (parsed.ok === false) { sendJson(res, parsed.status, { error: parsed.error }); return; }
      await ensureSchema();
      const sql = getSql();

      if (parsed.data.action === 'like') {
        const id = parsed.data.id;
        const delta = parsed.data.delta === -1 ? -1 : 1;
        if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
          sendJson(res, 400, { error: 'Identificador de pedido invalido.' });
          return;
        }
        const rows = await sql`
          UPDATE game_requests SET likes = GREATEST(0, likes + ${delta})
          WHERE id = ${id} RETURNING likes`;
        if (rows.length === 0) { sendJson(res, 404, { error: 'Pedido nao encontrado.' }); return; }
        sendJson(res, 200, { success: true, id, likes: rows[0].likes });
        return;
      }

      const gameTitle = validText(parsed.data.gameTitle, 100, true);
      const userName = validText(parsed.data.userName, 60, true);
      const notes = validText(parsed.data.notes, 200);
      if (gameTitle === null || userName === null || notes === null) {
        sendJson(res, 400, { error: 'Pedido invalido.' });
        return;
      }
      const id = `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      const createdAt = new Date().toLocaleDateString('pt-BR');
      await sql`
        INSERT INTO game_requests (id, game_title, user_name, notes, likes, status, created_at)
        VALUES (${id}, ${gameTitle}, ${userName}, ${notes}, 1, 'voting', ${createdAt})`;
      sendJson(res, 201, { success: true, id });
      return;
    }

    sendJson(res, 405, { error: 'Metodo nao permitido.' });
  } catch (error) {
    databaseError(res, 'Game requests API', error);
  }
}
