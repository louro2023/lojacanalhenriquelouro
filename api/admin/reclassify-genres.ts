import type { ServerResponse } from 'node:http';
import { verifyBearerHeader } from '../_lib/adminAuth.ts';
import { ensureSchema, getSql, sendJson, databaseError, type ApiRequest } from '../_lib/db.ts';

// Temporario: reclassifica jogos existentes nos generos novos
// (Sobrevivencia, CRPG, Turnos). Remover apos rodar uma vez.
const RULES: { genre: string; names: string[] }[] = [
  {
    genre: 'Sobrevivência',
    names: ['grounded', 'palworld', 'subnautica', 'minecraft', 'v rising', 'the long dark'],
  },
  {
    genre: 'CRPG',
    names: ['baldur', 'divinity original sin', 'disco elysium'],
  },
  {
    genre: 'Turnos',
    names: ['metaphor', 'clair obscur', 'like a dragon'],
  },
];

export default async function handler(req: ApiRequest, res: ServerResponse) {
  if (req.method !== 'POST') { sendJson(res, 405, { error: 'Metodo nao permitido.' }); return; }
  if (!verifyBearerHeader(req.headers.authorization).ok) {
    sendJson(res, 401, { error: 'Sessao expirada ou invalida. Entre novamente.' });
    return;
  }
  try {
    await ensureSchema();
    const sql = getSql();
    const rows = await sql`SELECT id, data FROM games WHERE deleted = false`;
    let updated = 0;
    const details: string[] = [];
    for (const row of rows as Record<string, any>[]) {
      const data = (row.data ?? {}) as Record<string, unknown>;
      const name = String(data.realName ?? '').toLowerCase();
      const rule = RULES.find((r) => r.names.some((n) => name.includes(n)));
      if (!rule || data.genre === rule.genre) continue;
      const next = { ...data, genre: rule.genre, updatedAt: new Date().toISOString() };
      await sql`UPDATE games SET data = ${JSON.stringify(next)}::jsonb, updated_at = now() WHERE id = ${row.id}`;
      updated += 1;
      details.push(`${String(data.realName)} -> ${rule.genre}`);
    }
    sendJson(res, 200, { success: true, updated, details });
  } catch (error) {
    databaseError(res, 'Reclassify genres', error);
  }
}
