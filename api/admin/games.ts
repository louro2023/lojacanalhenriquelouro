import type { ServerResponse } from 'node:http';
import { readJsonBody, verifyBearerHeader } from '../_lib/adminAuth.ts';
import { validateGame } from '../_lib/catalogValidation.ts';
import { ensureSchema, getSql, sendJson, databaseError, type ApiRequest } from '../_lib/db.ts';

export default async function handler(req: ApiRequest, res: ServerResponse) {
  if (req.method !== 'POST') { sendJson(res, 405, { error: 'Metodo nao permitido.' }); return; }
  if (!verifyBearerHeader(req.headers.authorization).ok) { sendJson(res, 401, { error: 'Sessao expirada ou invalida. Entre novamente.' }); return; }
  const parsed = await readJsonBody(req, 64 * 1024);
  if (parsed.ok === false) { sendJson(res, parsed.status, { error: parsed.error }); return; }
  let game: Record<string, unknown>;
  try { game = validateGame(parsed.data.id, parsed.data.game); }
  catch (error) { sendJson(res, 400, { error: (error as Error).message }); return; }
  try {
    await ensureSchema();
    const sql = getSql();
    const id = parsed.data.id as string;
    const existingRows = await sql`SELECT data, likes, downloads FROM games WHERE id = ${id}`;
    const previous = existingRows[0] as Record<string, any> | undefined;
    const previousData = (previous?.data ?? {}) as Record<string, unknown>;
    const now = new Date().toISOString();
    const data: Record<string, unknown> = {
      ...game,
      // Preserve live counters when editing a potentially stale catalog entry.
      likes: previous?.likes ?? game.likes,
      downloads: previous?.downloads ?? game.downloads,
      createdAt: (typeof previousData.createdAt === 'string' && previousData.createdAt) || now,
      createdByAdmin: typeof previousData.createdByAdmin === 'boolean' ? previousData.createdByAdmin : game.createdByAdmin,
      updatedAt: now,
    };
    await sql`
      INSERT INTO games (id, data, likes, downloads, deleted, updated_at)
      VALUES (${id}, ${JSON.stringify(data)}::jsonb, ${data.likes as number},
              ${data.downloads as number}, ${game.isDeleted as boolean}, now())
      ON CONFLICT (id) DO UPDATE SET
        data = EXCLUDED.data,
        likes = EXCLUDED.likes,
        downloads = EXCLUDED.downloads,
        deleted = EXCLUDED.deleted,
        updated_at = now()`;
    sendJson(res, 200, { success: true, id });
  } catch (error) {
    databaseError(res, 'Admin catalog write', error);
  }
}
