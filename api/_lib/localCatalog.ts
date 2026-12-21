// Catalogo local (arquivo no repositorio) como fonte principal, a pedido de
// Henrique (2026-12-21): nao depender dos bancos (cotas gratuitas estouram)
// e atualizacao do admin aparecer quase instantaneamente.
//
// - O arquivo data/catalog.json no repo louro2023/lojacanalhenriquelouro
//   guarda { generatedAt, games[], settings } (mesmo formato do reserva).
// - Leitura: GitHub Contents API (raw), cache curto na borda (handlers).
// - Escrita do admin: commit no arquivo via Contents API, exige
//   GITHUB_TOKEN (fine-grained, Contents: write, so neste repo) na Vercel.
// - Reversao: CATALOG_SOURCE=db volta a ler/gravar nos bancos Neon+Firebase
//   (codigo e dados dos bancos ficam intactos). Sem CATALOG_SOURCE=local,
//   nada muda.
//
// Curtidas, pedidos e mensagens continuam nos bancos (dados dinamicos de
// visitantes; gravar cada curtida como commit nao faz sentido). Se os
// bancos cairem, so essas funcoes pausam - o catalogo segue no ar.

const REPO = process.env.CATALOG_REPO?.trim() || 'louro2023/lojacanalhenriquelouro';
const PATH = process.env.CATALOG_PATH?.trim() || 'data/catalog.json';
const BRANCH = process.env.CATALOG_BRANCH?.trim() || 'main';

export interface LocalCatalog {
  generatedAt: string | null;
  games: Record<string, unknown>[];
  settings: Record<string, unknown>;
}

export function catalogSource(): 'local' | 'db' {
  return process.env.CATALOG_SOURCE?.trim().toLowerCase() === 'local'
    ? 'local'
    : 'db';
}

function ghHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'lojacanalhenriquelouro',
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function fetchCatalogFile(): Promise<{ catalog: LocalCatalog; sha: string }> {
  const url =
    `https://api.github.com/repos/${REPO}/contents/${PATH}` +
    `?ref=${encodeURIComponent(BRANCH)}`;
  const res = await fetch(url, { headers: ghHeaders() });
  if (!res.ok) throw new Error(`GitHub catalog read HTTP ${res.status}`);
  const body = (await res.json()) as { content?: string; sha?: string };
  if (!body.content || !body.sha) throw new Error('GitHub catalog: resposta sem conteudo');
  const text = Buffer.from(body.content.replace(/\n/g, ''), 'base64').toString('utf8');
  const parsed = JSON.parse(text) as Partial<LocalCatalog>;
  return {
    sha: body.sha,
    catalog: {
      generatedAt: typeof parsed.generatedAt === 'string' ? parsed.generatedAt : null,
      games: Array.isArray(parsed.games) ? parsed.games : [],
      settings:
        parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {},
    },
  };
}

export async function readLocalCatalog(): Promise<LocalCatalog> {
  const { catalog } = await fetchCatalogFile();
  if (catalog.games.length === 0) throw new Error('Catalogo local vazio');
  return catalog;
}

// Aplica a mutacao sobre o catalogo atual e commita. Em conflito de sha
// (dois admins salvando ao mesmo tempo), relê e tenta de novo uma vez.
export async function updateLocalCatalog(
  mutate: (catalog: LocalCatalog) => void,
  message: string
): Promise<void> {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) throw new Error('GITHUB_TOKEN nao configurada na Vercel');
  for (let attempt = 0; attempt < 2; attempt++) {
    const { catalog, sha } = await fetchCatalogFile();
    mutate(catalog);
    catalog.generatedAt = new Date().toISOString();
    const content = Buffer.from(JSON.stringify(catalog, null, 1), 'utf8').toString('base64');
    const res = await fetch(`https://api.github.com/repos/${REPO}/contents/${PATH}`, {
      method: 'PUT',
      headers: { ...ghHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, content, sha, branch: BRANCH }),
    });
    if (res.ok) return;
    if (res.status === 409 && attempt === 0) continue; // conflito: relê e reaplica
    throw new Error(`GitHub catalog write HTTP ${res.status}`);
  }
}
