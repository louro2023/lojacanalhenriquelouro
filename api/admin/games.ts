import type { ServerResponse } from 'node:http';
import { readJsonBody, verifyBearerHeader } from '../_lib/adminAuth.ts';
import { validateGame } from '../_lib/catalogValidation.ts';
import { sendJson, databaseError, type ApiRequest } from '../_lib/db.ts';
import { adminUpsertGame } from '../_lib/store.ts';

// POST /api/admin/games -> grava jogo no banco principal e espelha no outro.
// Com DB_PROVIDER=firebase, exige FIREBASE_SERVICE_ACCOUNT (regras do
// Firestore nao permitem escrita completa do catalogo sem credencial).
export default async function handler(req: ApiRequest, res: ServerResponse) {
  if (req.method !== 'POST') { sendJson(res, 405, { error: 'Metodo nao permitido.' }); return; }
  if (!verifyBearerHeader(req.headers.authorization).ok) { sendJson(res, 401, { error: 'Sessao expirada ou invalida. Entre novamente.' }); return; }
  const parsed = await readJsonBody(req, 64 * 1024);
  if (parsed.ok === false) { sendJson(res, parsed.status, { error: parsed.error }); return; }
  let game: Record<string, unknown>;
  try { game = validateGame(parsed.data.id, parsed.data.game); }
  catch (error) { sendJson(res, 400, { error: (error as Error).message }); return; }
  try {
    const id = parsed.data.id as string;
    await adminUpsertGame(id, game);
    sendJson(res, 200, { success: true, id });
  } catch (error) {
    databaseError(res, 'Admin catalog write', error);
  }
}
