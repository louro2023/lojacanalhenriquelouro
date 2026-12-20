// Atualiza o catalogo reserva (api/_lib/fallback-catalog.json) a partir da
// API publica da loja. Uso: node scripts/refresh-fallback.mjs
// (rode quando os bancos estiverem saudaveis; depois commit/push + deploy).
//
// Regras de seguranca:
// - Snapshot inclui TODOS os itens de todas as guias/categorias (jogos PS5,
//   PS4 e homebrews/itens dos videos) — nada e filtrado.
// - Se a API estiver fora, retornar erro ou o catalogo vier pequeno/incompleto
//   (sem homebrews, por exemplo), o script FALHA sem sobrescrever o snapshot
//   atual — nunca trocar um reserva bom por um vazio.

import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.STORE_BASE_URL || 'https://henriquelouroyt.store';
const OUT = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'api',
  '_lib',
  'fallback-catalog.json'
);
const MIN_GAMES = 100;

async function fetchJson(path) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`${path} retornou HTTP ${res.status}`);
  return res.json();
}

function countBy(games, key) {
  const counts = {};
  for (const game of games) {
    const value = String(game?.[key] ?? '(sem)');
    counts[value] = (counts[value] ?? 0) + 1;
  }
  return counts;
}

async function main() {
  const [gamesData, settingsData] = await Promise.all([
    fetchJson('/api/games'),
    fetchJson('/api/settings'),
  ]);

  const games = gamesData?.games;
  if (!Array.isArray(games) || games.length <= MIN_GAMES) {
    throw new Error(
      `Catalogo pequeno demais (${Array.isArray(games) ? games.length : 'sem lista'} itens, minimo ${MIN_GAMES + 1}). Snapshot NAO sobrescrito.`
    );
  }

  // Todas as guias/categorias precisam estar presentes: jogos e homebrews
  // (itens dos videos). Sem homebrew, o snapshot esta incompleto.
  const byCategory = countBy(games, 'category');
  const byPlatform = countBy(games, 'platform');
  if (!byCategory.homebrew) {
    throw new Error(
      `Nenhum item homebrew no catalogo (${JSON.stringify(byCategory)}). Snapshot NAO sobrescrito.`
    );
  }
  if (!Object.keys(byCategory).some((c) => c !== 'homebrew')) {
    throw new Error(
      `Nenhum jogo (categoria diferente de homebrew) no catalogo. Snapshot NAO sobrescrito.`
    );
  }

  const settings =
    settingsData?.settings && typeof settingsData.settings === 'object'
      ? settingsData.settings
      : {};

  const snapshot = {
    generatedAt: new Date().toISOString(),
    games,
    settings,
  };
  await writeFile(OUT, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');

  console.log(`Catalogo reserva atualizado: ${OUT}`);
  console.log(`  gerado em: ${snapshot.generatedAt}`);
  console.log(`  itens: ${games.length} (sem nenhum filtro)`);
  console.log(`  por categoria: ${JSON.stringify(byCategory)}`);
  console.log(`  por plataforma: ${JSON.stringify(byPlatform)}`);
  console.log('  Proximo passo: commit/push + deploy para o reserva valer.');
}

main().catch((error) => {
  console.error(`refresh-fallback falhou: ${error.message}`);
  process.exit(1);
});
