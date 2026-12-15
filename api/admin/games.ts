import type { IncomingMessage, ServerResponse } from 'node:http';
import { readJsonBody, verifyBearerHeader } from '../_lib/adminAuth.ts';
import { validateGame } from '../_lib/catalogValidation.ts';
import { adminDatabase } from '../_lib/adminFirestore.ts';

export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  const send = (status: number, data: Record<string, unknown>) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(data));
  };
  if (req.method !== 'POST') { send(405, { error: 'Metodo nao permitido.' }); return; }
  if (!verifyBearerHeader(req.headers.authorization).ok) { send(401, { error: 'Sessao expirada ou invalida. Entre novamente.' }); return; }
  const parsed = await readJsonBody(req, 64 * 1024);
  if (parsed.ok === false) { send(parsed.status, { error: parsed.error }); return; }
  let game: Record<string, unknown>;
  try { game = validateGame(parsed.data.id, parsed.data.game); }
  catch (error) { send(400, { error: (error as Error).message }); return; }
  try {
    const db = adminDatabase();
    const ref = db.collection('games').doc(parsed.data.id);
    await db.runTransaction(async transaction => {
      const existing = await transaction.get(ref);
      const previous = existing.data();
      const now = new Date().toISOString();
      transaction.set(ref, {
        ...game,
        // Preserve live counters when editing a potentially stale catalog entry.
        likes: previous?.likes ?? game.likes,
        downloads: previous?.downloads ?? game.downloads,
        createdAt: previous?.createdAt || now,
        createdByAdmin: previous?.createdByAdmin ?? game.createdByAdmin,
        updatedAt: now,
      });
    });
    send(200, { success: true, id: parsed.data.id });
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    console.error('Admin catalog write failed:', code || 'configuration-or-database', (error as Error).message);
    // Firestore gRPC code 8 = RESOURCE_EXHAUSTED: daily free quota exhausted.
    if (code === 8 || code === 'resource-exhausted') {
      send(503, { error: 'Limite diario do banco de dados atingido (quota do Firebase). Tente novamente apos a virada do dia ou faca upgrade do plano Firebase para Blaze.' });
      return;
    }
    send(503, { error: 'Nao foi possivel salvar no banco. Confira a conta de servico Firebase e as permissoes do servidor.' });
  }
}
