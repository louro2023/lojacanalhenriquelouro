import { readJsonBody } from './_lib/adminAuth.ts';
import {
  ensureSchema,
  getSql,
  sendJson,
  databaseError,
  PUBLIC_CACHE,
  ID_PATTERN,
  type ApiRequest,
} from './_lib/db.ts';
import type { ServerResponse } from 'node:http';

// GET  /api/games            -> catalogo (docs do banco; cliente mescla com INITIAL_GAMES)
// POST /api/games {id}       -> curtida publica (+1), equivalente a regra antiga do Firestore
export default async function handler(req: ApiRequest, res: ServerResponse) {
  try {
    if (req.method === 'GET') {
      await ensureSchema();
      const sql = getSql();
      const rows = await sql`
        SELECT id, data, likes, downloads, deleted FROM games LIMIT 300`;
      const games = rows.map((row: Record<string, any>) => ({
        ...(row.data as Record<string, unknown>),
        id: row.id,
        likes: row.likes,
        downloads: row.downloads,
        isDeleted: row.deleted === true,
      }));
      sendJson(res, 200, { games }, PUBLIC_CACHE);
      return;
    }

    if (req.method === 'POST') {
      const parsed = await readJsonBody(req, 4 * 1024);
      if (parsed.ok === false) { sendJson(res, parsed.status, { error: parsed.error }); return; }
      const id = parsed.data.id;
      if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
        sendJson(res, 400, { error: 'Identificador de jogo invalido.' });
        return;
      }
      await ensureSchema();
      const sql = getSql();
      // Cria stub so de likes se o jogo ainda nao existir no banco (mesmo comportamento do Firestore).
      const rows = await sql`
        INSERT INTO games (id, data, likes) VALUES (${id}, '{}'::jsonb, 1)
        ON CONFLICT (id) DO UPDATE SET likes = games.likes + 1, updated_at = now()
        RETURNING likes`;
      sendJson(res, 200, { success: true, id, likes: rows[0]?.likes ?? null });
      return;
    }

    sendJson(res, 405, { error: 'Metodo nao permitido.' });
  } catch (error) {
    databaseError(res, 'Games API', error);
  }
}
