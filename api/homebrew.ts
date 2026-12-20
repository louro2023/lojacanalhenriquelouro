import {
  sendJson,
  databaseError,
  HOMEBREW_CACHE,
  type ApiRequest,
} from './_lib/db.ts';
import { listHomebrew } from './_lib/store.ts';
import type { ServerResponse } from 'node:http';

// GET /api/homebrew -> somente itens category='homebrew' (Arquivo dos
// Videos). Poucos itens e leitura filtrada no banco, entao o cache e curto
// (5 min): homebrew novo dos videos aparece rapido sem gastar a cota
// gratuita com o catalogo inteiro (que continua em cache de 30 min).
export default async function handler(req: ApiRequest, res: ServerResponse) {
  try {
    if (req.method === 'GET') {
      const games = await listHomebrew();
      sendJson(res, 200, { games }, HOMEBREW_CACHE);
      return;
    }
    sendJson(res, 405, { error: 'Metodo nao permitido.' });
  } catch (error) {
    databaseError(res, 'Homebrew API', error);
  }
}
