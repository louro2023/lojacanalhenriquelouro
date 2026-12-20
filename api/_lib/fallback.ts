import catalog from './fallback-catalog.json' with { type: 'json' };

// Catalogo reserva (snapshot estatico versionado no repo).
// Usado SOMENTE quando os dois bancos (Neon e Firebase) falham na leitura
// (ex.: quota gratuita dos dois estourada, como em 19-20/12/2026), para a
// loja nunca ficar vazia. Inclui TODOS os itens de todas as guias/categorias
// (jogos PS5, PS4 e homebrews/itens dos videos) — nunca filtrar o snapshot.
// Atualizar com: node scripts/refresh-fallback.mjs (ver docs/bancos.md).

interface FallbackCatalog {
  generatedAt: string | null;
  games: Record<string, unknown>[];
  settings: Record<string, unknown>;
}

const snapshot = catalog as FallbackCatalog;

export function fallbackGeneratedAt(): string | null {
  return snapshot.generatedAt ?? null;
}

// Retorna copia dos jogos do snapshot (vazio se ainda nao populado).
export function fallbackGames(): Record<string, unknown>[] {
  return Array.isArray(snapshot.games)
    ? snapshot.games.map((game) => ({ ...game }))
    : [];
}

export function fallbackSettings(): Record<string, unknown> {
  return snapshot.settings && typeof snapshot.settings === 'object'
    ? { ...snapshot.settings }
    : {};
}
