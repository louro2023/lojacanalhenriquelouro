import { readJsonBody, verifyBearerHeader } from './_lib/adminAuth.ts';
import {
  ensureSchema,
  getSql,
  sendJson,
  databaseError,
  PUBLIC_CACHE,
  validText,
  type ApiRequest,
} from './_lib/db.ts';
import type { ServerResponse } from 'node:http';

// GET  /api/settings -> configuracoes publicas (licencas/aviso)
// POST /api/settings -> atualizacao somente com sessao admin valida
export default async function handler(req: ApiRequest, res: ServerResponse) {
  try {
    if (req.method === 'GET') {
      await ensureSchema();
      const sql = getSql();
      const rows = await sql`SELECT data FROM system_settings WHERE id = 'licenses'`;
      const data = (rows[0]?.data ?? {}) as Record<string, unknown>;
      sendJson(res, 200, {
        settings: {
          availableLicenses: typeof data.availableLicenses === 'number' ? data.availableLicenses : 10,
          noticeEnabled: data.noticeEnabled !== false,
          customNoticeMessage: typeof data.customNoticeMessage === 'string' ? data.customNoticeMessage : '',
          updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
        },
      }, PUBLIC_CACHE);
      return;
    }

    if (req.method === 'POST') {
      if (!verifyBearerHeader(req.headers.authorization).ok) {
        sendJson(res, 401, { error: 'Sessao expirada ou invalida. Entre novamente.' });
        return;
      }
      const parsed = await readJsonBody(req, 4 * 1024);
      if (parsed.ok === false) { sendJson(res, parsed.status, { error: parsed.error }); return; }
      const updates: Record<string, unknown> = {};
      if (parsed.data.availableLicenses !== undefined) {
        const value = parsed.data.availableLicenses;
        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 100000) {
          sendJson(res, 400, { error: 'Campo invalido: availableLicenses.' });
          return;
        }
        updates.availableLicenses = value;
      }
      if (parsed.data.noticeEnabled !== undefined) {
        if (typeof parsed.data.noticeEnabled !== 'boolean') {
          sendJson(res, 400, { error: 'Campo invalido: noticeEnabled.' });
          return;
        }
        updates.noticeEnabled = parsed.data.noticeEnabled;
      }
      if (parsed.data.customNoticeMessage !== undefined) {
        const message = validText(parsed.data.customNoticeMessage, 300);
        if (message === null) {
          sendJson(res, 400, { error: 'Campo invalido: customNoticeMessage.' });
          return;
        }
        updates.customNoticeMessage = message;
      }
      updates.updatedAt = new Date().toISOString();
      await ensureSchema();
      const sql = getSql();
      await sql`
        INSERT INTO system_settings (id, data) VALUES ('licenses', ${JSON.stringify(updates)}::jsonb)
        ON CONFLICT (id) DO UPDATE
          SET data = system_settings.data || EXCLUDED.data, updated_at = now()`;
      sendJson(res, 200, { success: true });
      return;
    }

    sendJson(res, 405, { error: 'Metodo nao permitido.' });
  } catch (error) {
    databaseError(res, 'Settings API', error);
  }
}
