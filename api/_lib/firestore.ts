import { createSign } from 'node:crypto';
import config from '../../firebase-applet-config.json' with { type: 'json' };

// Cliente Firestore via REST (fetch), sem SDK.
// Leitura publica e algumas escritas (curtidas, pedidos, mensagens,
// configuracoes) sao permitidas pelas firestore.rules vigentes, entao
// funcionam sem credencial. Escrita completa do catalogo (admin) exige
// service account: defina FIREBASE_SERVICE_ACCOUNT na Vercel com o JSON
// da chave (mesma variavel que o antigo helper firebase-admin usava).
// Com service account, geramos um access token OAuth2 (JWT RS256) e as
// requisicoes ignoram as regras de seguranca, como o Admin SDK fazia.

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || config.projectId;
const DATABASE_ID =
  process.env.FIREBASE_DATABASE_ID || config.firestoreDatabaseId || '(default)';
const BASE =
  `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}` +
  `/databases/${DATABASE_ID}/documents`;

export function isFirestoreConfigured(): boolean {
  return Boolean(PROJECT_ID && DATABASE_ID);
}

export function hasServiceAccount(): boolean {
  return Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);
}

let tokenCache: { token: string; expiresAt: number } | null = null;

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

async function serviceAccountToken(): Promise<string | null> {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  if (tokenCache && tokenCache.expiresAt > Date.now() + 60_000) {
    return tokenCache.token;
  }
  const account = JSON.parse(raw) as {
    client_email?: string;
    private_key?: string;
    token_uri?: string;
  };
  if (!account.client_email || !account.private_key) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT sem client_email/private_key');
  }
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: account.token_uri || 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  const signature = signer.sign(account.private_key).toString('base64url');
  const assertion = `${header}.${claims}.${signature}`;

  const response = await fetch(account.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!response.ok) {
    throw new Error(`OAuth2 do Firebase respondeu HTTP ${response.status}`);
  }
  const payload = (await response.json()) as { access_token: string; expires_in: number };
  tokenCache = {
    token: payload.access_token,
    expiresAt: Date.now() + (payload.expires_in || 3600) * 1000,
  };
  return tokenCache.token;
}

async function firestoreFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await serviceAccountToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const apiKey = process.env.FIREBASE_API_KEY;
  const separator = path.includes('?') ? '&' : '?';
  const fullPath = path.startsWith(':') ? `${BASE}${path}` : `${BASE}/${path}`;
  const url = apiKey && !token ? `${fullPath}${separator}key=${apiKey}` : fullPath;
  return fetch(url, { ...init, headers });
}

function firestoreError(action: string, status: number): Error {
  const hint =
    status === 429
      ? 'cota diaria gratuita do Firestore esgotada'
      : status === 403
        ? 'permissao negada pelas regras (escrita admin exige FIREBASE_SERVICE_ACCOUNT)'
        : `HTTP ${status}`;
  return new Error(`Firestore ${action}: ${hint}`);
}

// ---- Conversao de valores JS <-> formato REST do Firestore ----

type FirestoreValue = Record<string, any>;

export function encodeValue(value: unknown): FirestoreValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(encodeValue) } };
  }
  if (typeof value === 'object') {
    return { mapValue: { fields: encodeFields(value as Record<string, unknown>) } };
  }
  return { stringValue: String(value) };
}

export function encodeFields(data: Record<string, unknown>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) fields[key] = encodeValue(value);
  }
  return fields;
}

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

export function decodeFields(fields: Record<string, FirestoreValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) out[key] = decodeValue(value);
  return out;
}

export interface FirestoreDoc {
  id: string;
  data: Record<string, unknown>;
}

export async function fsList(collection: string, pageSize = 300): Promise<FirestoreDoc[]> {
  const docs: FirestoreDoc[] = [];
  let pageToken = '';
  do {
    const query = `pageSize=${pageSize}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const response = await firestoreFetch(`${collection}?${query}`);
    if (!response.ok) throw firestoreError(`listar ${collection}`, response.status);
    const payload = (await response.json()) as Record<string, any>;
    for (const doc of payload.documents || []) {
      const id = String(doc.name || '').split('/').pop() || '';
      if (id) docs.push({ id, data: decodeFields(doc.fields || {}) });
    }
    pageToken = payload.nextPageToken || '';
  } while (pageToken);
  return docs;
}

// Query estruturada com filtro de igualdade (runQuery): le SOMENTE os
// documentos que casam (ex.: category=homebrew, ~6 itens), em vez de listar
// a colecao inteira (~186) -- economiza leituras da cota gratuita.
export async function fsQueryEquals(
  collection: string,
  field: string,
  value: string,
  limit = 100
): Promise<FirestoreDoc[]> {
  const response = await firestoreFetch(':runQuery', {
    method: 'POST',
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collection }],
        where: {
          fieldFilter: {
            field: { fieldPath: field },
            op: 'EQUAL',
            value: { stringValue: value },
          },
        },
        limit,
      },
    }),
  });
  if (!response.ok) throw firestoreError(`consultar ${collection}`, response.status);
  const payload = (await response.json()) as Array<Record<string, any>>;
  const docs: FirestoreDoc[] = [];
  for (const entry of Array.isArray(payload) ? payload : []) {
    const doc = entry?.document;
    if (!doc) continue;
    const id = String(doc.name || '').split('/').pop() || '';
    if (id) docs.push({ id, data: decodeFields(doc.fields || {}) });
  }
  return docs;
}

export async function fsGet(path: string): Promise<Record<string, unknown> | null> {
  const response = await firestoreFetch(path);
  if (response.status === 404) return null;
  if (!response.ok) throw firestoreError(`ler ${path}`, response.status);
  const payload = (await response.json()) as Record<string, any>;
  return decodeFields(payload.fields || {});
}

// Grava o documento inteiro (cria ou substitui todos os campos).
export async function fsSet(path: string, data: Record<string, unknown>): Promise<void> {
  const response = await firestoreFetch(path, {
    method: 'PATCH',
    body: JSON.stringify({ fields: encodeFields(data) }),
  });
  if (!response.ok) throw firestoreError(`gravar ${path}`, response.status);
}

// Atualiza apenas os campos informados, preservando o resto do documento.
export async function fsMerge(path: string, data: Record<string, unknown>): Promise<void> {
  const mask = Object.keys(data)
    .map((key) => `updateMask.fieldPaths=${encodeURIComponent(key)}`)
    .join('&');
  const response = await firestoreFetch(`${path}?${mask}`, {
    method: 'PATCH',
    body: JSON.stringify({ fields: encodeFields(data) }),
  });
  if (!response.ok) throw firestoreError(`atualizar ${path}`, response.status);
}
