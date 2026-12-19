import { readJsonBody } from './_lib/adminAuth.ts';
import {
  sendJson,
  databaseError,
  PUBLIC_CACHE,
  validText,
  ID_PATTERN,
  type ApiRequest,
} from './_lib/db.ts';
import { listGameRequests, createGameRequest, likeGameRequest } from './_lib/store.ts';
import type { ServerResponse } from 'node:http';

// GET  /api/game-requests                          -> lista de pedidos
// POST /api/game-requests {gameTitle,userName,notes} -> novo pedido
// POST /api/game-requests {action:'like',id,delta}   -> curtir/descurtir (+1 ou -1)
export default async function handler(req: ApiRequest, res: ServerResponse) {
  try {
    if (req.method === 'GET') {
      const requests = await listGameRequests();
      sendJson(res, 200, { requests }, PUBLIC_CACHE);
      return;
    }

    if (req.method === 'POST') {
      const parsed = await readJsonBody(req, 4 * 1024);
      if (parsed.ok === false) { sendJson(res, parsed.status, { error: parsed.error }); return; }
      if (parsed.data.action === 'like') {
        const id = parsed.data.id;
        const delta = parsed.data.delta === -1 ? -1 : 1;
        if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
          sendJson(res, 400, { error: 'Identificador de pedido invalido.' });
          return;
        }
        const likes = await likeGameRequest(id, delta);
        if (likes === null) { sendJson(res, 404, { error: 'Pedido nao encontrado.' }); return; }
        sendJson(res, 200, { success: true, id, likes });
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
      await createGameRequest({ id, gameTitle, userName, notes, createdAt });
      sendJson(res, 201, { success: true, id });
      return;
    }

    sendJson(res, 405, { error: 'Metodo nao permitido.' });
  } catch (error) {
    databaseError(res, 'Game requests API', error);
  }
}
