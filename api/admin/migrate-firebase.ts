import type { ServerResponse } from 'node:http';
import { verifyBearerHeader } from '../_lib/adminAuth.ts';
import { ensureSchema, getSql, sendJson, type ApiRequest } from '../_lib/db.ts';

// MIGRACAO UNICA Firebase -> Postgres (Neon).
// POST /api/admin/migrate-firebase  (requer sessao admin valida)
// Le as colecoes atuais do Firestore pela REST publica (leitura permitida pelas
// regras vigentes) e importa para o Postgres com upsert idempotente: rodar de
// novo nao duplica e nao reduz contadores (GREATEST em likes/downloads).
// Depois de confirmar as contagens, este arquivo pode ser removido do repo.

const FIRESTORE_BASE =
  'https://firestore.googleapis.com/v1/projects/gen-lang-client-0876449043' +
  '/databases/ai-studio-playzonegameswol-b458d5ce-43ef-4e08-bcb3-342b1c7b5e0e/documents';

type FirestoreValue = Record<string, any>;

function decodeValue(value: FirestoreValue): unknown {
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('booleanValue' in value) return value.booleanValue;
  if ('nullValue' in value) return null;
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) {
    return (value.arrayValue.values || []).map((item: FirestoreValue) => decodeValue(item));
  }
  if ('mapValue' in value) return decodeFields(value.mapValue.fields || {});
  return undefined;
}

function decodeFields(fields: Record<string, FirestoreValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) out[key] = decodeValue(value);
  return out;
}

interface FirestoreDoc {
  id: string;
  data: Record<string, unknown>;
}

async function listCollection(name: string): Promise<FirestoreDoc[]> {
  const docs: FirestoreDoc[] = [];
  let pageToken = '';
  do {
    const url = `${FIRESTORE_BASE}/${name}?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const response = await fetch(url);
    if (!response.ok) {
      const detail = response.status === 429
        ? 'cota diaria gratuita de leitura do Firestore esgotada; tente apos a virada do dia (meia-noite no horario do Pacifico)'
        : `Firestore REST respondeu HTTP ${response.status}`;
      throw new Error(`${name}: ${detail}`);
    }
    const payload = (await response.json()) as Record<string, any>;
    for (const doc of payload.documents || []) {
      const id = String(doc.name || '').split('/').pop() || '';
      if (id) docs.push({ id, data: decodeFields(doc.fields || {}) });
    }
    pageToken = payload.nextPageToken || '';
  } while (pageToken);
  return docs;
}

async function getDocument(path: string): Promise<Record<string, unknown> | null> {
  const response = await fetch(`${FIRESTORE_BASE}/${path}`);
  if (response.status === 404) return null;
  if (!response.ok) {
    const detail = response.status === 429
      ? 'cota diaria gratuita de leitura do Firestore esgotada; tente apos a virada do dia (meia-noite no horario do Pacifico)'
      : `Firestore REST respondeu HTTP ${response.status}`;
    throw new Error(`${path}: ${detail}`);
  }
  const payload = (await response.json()) as Record<string, any>;
  return decodeFields(payload.fields || {});
}

function asInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function asText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

export default async function handler(req: ApiRequest, res: ServerResponse) {
  if (req.method !== 'POST') { sendJson(res, 405, { error: 'Metodo nao permitido.' }); return; }
  if (!verifyBearerHeader(req.headers.authorization).ok) {
    sendJson(res, 401, { error: 'Sessao expirada ou invalida. Entre novamente.' });
    return;
  }

  const imported: Record<string, number> = {};
  const errors: string[] = [];

  // A REST publica do Firestore nega listagem (403) neste projeto, entao o
  // painel admin (que ja le as colecoes pelo SDK) envia os dados no corpo.
  const payload = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, any>;
  const payloadDocs = (value: unknown): FirestoreDoc[] | null =>
    Array.isArray(value)
      ? value
          .filter((item) => item && typeof item === 'object' && typeof item.id === 'string')
          .map((item) => ({ id: item.id, data: item as Record<string, unknown> }))
      : null;

  try {
    await ensureSchema();
  } catch (error) {
    sendJson(res, 503, { error: `Nao foi possivel preparar o banco Postgres: ${(error as Error).message}` });
    return;
  }
  const sql = getSql();

  try {
    const games = payloadDocs(payload.games) ?? (await listCollection('games'));
    for (const { id, data } of games) {
      await sql`
        INSERT INTO games (id, data, likes, downloads, deleted, updated_at)
        VALUES (${id}, ${JSON.stringify(data)}::jsonb, ${asInt(data.likes)},
                ${asInt(data.downloads)}, ${data.isDeleted === true}, now())
        ON CONFLICT (id) DO UPDATE SET
          data = EXCLUDED.data,
          likes = GREATEST(games.likes, EXCLUDED.likes),
          downloads = GREATEST(games.downloads, EXCLUDED.downloads),
          deleted = EXCLUDED.deleted,
          updated_at = now()`;
    }
    imported.games = games.length;
  } catch (error) {
    errors.push((error as Error).message);
  }

  try {
    const messages = payloadDocs(payload.supporterMessages) ?? (await listCollection('supporterMessages'));
    for (const { id, data } of messages) {
      const ts = typeof data.timestamp === 'string' ? data.timestamp : null;
      await sql`
        INSERT INTO supporter_messages (id, name, message, game_requested, created_at, created_ts)
        VALUES (${id}, ${asText(data.name, 60)}, ${asText(data.message, 300)},
                ${asText(data.gameRequested, 120)}, ${asText(data.createdAt, 64)},
                COALESCE(${ts}::timestamptz, now()))
        ON CONFLICT (id) DO NOTHING`;
    }
    imported.supporterMessages = messages.length;
  } catch (error) {
    errors.push((error as Error).message);
  }

  try {
    const requests = payloadDocs(payload.gameRequests) ?? (await listCollection('gameRequests'));
    for (const { id, data } of requests) {
      const ts = typeof data.timestamp === 'string' ? data.timestamp : null;
      const status = ['voting', 'in_review', 'testing', 'added'].includes(String(data.status))
        ? String(data.status)
        : 'voting';
      await sql`
        INSERT INTO game_requests (id, game_title, user_name, notes, likes, status, created_at, created_ts)
        VALUES (${id}, ${asText(data.gameTitle, 100)}, ${asText(data.userName, 60)},
                ${asText(data.notes, 200)}, ${asInt(data.likes)}, ${status},
                ${asText(data.createdAt, 64)}, COALESCE(${ts}::timestamptz, now()))
        ON CONFLICT (id) DO UPDATE SET likes = GREATEST(game_requests.likes, EXCLUDED.likes)`;
    }
    imported.gameRequests = requests.length;
  } catch (error) {
    errors.push((error as Error).message);
  }

  try {
    const settings = await getDocument('systemSettings/licenses');
    if (settings) {
      await sql`
        INSERT INTO system_settings (id, data) VALUES ('licenses', ${JSON.stringify(settings)}::jsonb)
        ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
      imported.systemSettings = 1;
    } else {
      imported.systemSettings = 0;
    }
  } catch (error) {
    errors.push((error as Error).message);
  }

  const totals = await sql`
    SELECT (SELECT COUNT(*)::int FROM games) AS games,
           (SELECT COUNT(*)::int FROM supporter_messages) AS supporter_messages,
           (SELECT COUNT(*)::int FROM game_requests) AS game_requests`;

  sendJson(res, errors.length ? 502 : 200, {
    success: errors.length === 0,
    imported,
    totalsInPostgres: totals[0],
    errors,
  });
}
