import { readJsonBody } from './_lib/adminAuth.ts';
import {
  sendJson,
  databaseError,
  catalogCache,
  ID_PATTERN,
  type ApiRequest,
} from './_lib/db.ts';
import { listGames, likeGame } from './_lib/store.ts';
import type { ServerResponse } from 'node:http';

// GET  /api/games            -> catalogo (banco principal, fallback no outro)
// POST /api/games {id}       -> curtida publica (+1, escrita dupla)
export default async function handler(req: ApiRequest, res: ServerResponse) {
  try {
    if (req.method === 'GET') {
      const games = await listGames();
      sendJson(res, 200, { games }, catalogCache());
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
      const likes = await likeGame(id);
      sendJson(res, 200, { success: true, id, likes });
      return;
    }

    sendJson(res, 405, { error: 'Metodo nao permitido.' });
  } catch (error) {
    databaseError(res, 'Games API', error);
  }
}
