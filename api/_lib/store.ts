import { ensureSchema, getSql } from './db.ts';
import { fsGet, fsList, fsMerge, fsQueryEquals, fsSet } from './firestore.ts';
import { fallbackGames, fallbackGeneratedAt, fallbackSettings } from './fallback.ts';
import { catalogSource, readLocalCatalog, updateLocalCatalog } from './localCatalog.ts';

// Dois bancos com troca manual + sincronizacao (ver docs/bancos.md):
// - DB_PROVIDER=neon (padrao) ou firebase define o banco PRINCIPAL.
// - Escrita dupla: toda escrita vai ao principal e, em seguida, ao outro
//   banco (best-effort: falha no secundario so loga, nao quebra a resposta).
// - Fallback de leitura: se o principal falhar (ex.: quota do Neon Free),
//   a leitura tenta o outro banco antes de desistir (503 no handler).
// - Catalogo reserva: se os DOIS bancos falharem, listGames/getSettings
//   servem o snapshot estatico de api/_lib/fallback-catalog.json (todos os
//   itens, sem filtro) para a loja nunca ficar vazia.
// Assim os dois bancos ficam atualizados e a troca manual e so mudar a
// variavel DB_PROVIDER na Vercel e fazer redeploy.

export type DbProvider = 'neon' | 'firebase';

export function primaryProvider(): DbProvider {
  return process.env.DB_PROVIDER?.trim().toLowerCase() === 'firebase'
    ? 'firebase'
    : 'neon';
}

function secondaryProvider(): DbProvider {
  return primaryProvider() === 'neon' ? 'firebase' : 'neon';
}

async function readWithFallback<T>(
  label: string,
  read: (provider: DbProvider) => Promise<T>
): Promise<T> {
  try {
    return await read(primaryProvider());
  } catch (primaryError) {
    console.error(
      `${label}: leitura no principal (${primaryProvider()}) falhou, tentando ${secondaryProvider()}:`,
      (primaryError as Error)?.message
    );
    return read(secondaryProvider());
  }
}

// Executa a escrita no principal (resultado vale) e espelha no secundario.
async function writeDual<T>(
  label: string,
  writePrimary: (provider: DbProvider) => Promise<T>,
  mirror: (provider: DbProvider, result: T) => Promise<void>
): Promise<T> {
  const result = await writePrimary(primaryProvider());
  try {
    await mirror(secondaryProvider(), result);
  } catch (error) {
    console.error(
      `${label}: espelho no secundario (${secondaryProvider()}) falhou:`,
      (error as Error)?.message
    );
  }
  return result;
}

function asInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : 0;
}

// ---------------- Catalogo (games) ----------------

export async function listGames(): Promise<Record<string, unknown>[]> {
  if (catalogSource() === 'local') {
    try {
      return (await readLocalCatalog()).games;
    } catch (error) {
      const games = fallbackGames();
      if (games.length === 0) throw error;
      console.error('Games: catalogo local falhou, servindo reserva:', (error as Error)?.message);
      return games;
    }
  }
  try {
    return await readWithFallback('Games', async (provider) => {
    if (provider === 'neon') {
      await ensureSchema();
      const rows = await getSql()`
        SELECT id, data, likes, downloads, deleted FROM games LIMIT 300`;
      return rows.map((row: Record<string, any>) => ({
        ...(row.data as Record<string, unknown>),
        id: row.id,
        likes: row.likes,
        downloads: row.downloads,
        isDeleted: row.deleted === true,
      }));
    }
    const docs = await fsList('games');
    return docs.map((doc) => ({ ...doc.data, id: doc.id }));
    });
  } catch (error) {
    // Os dois bancos falharam: serve o catalogo reserva (snapshot completo).
    const games = fallbackGames();
    if (games.length === 0) throw error; // snapshot vazio: 503 honesto
    console.error(
      `Games: os dois bancos falharam, servindo catalogo reserva ` +
        `(${games.length} itens, snapshot de ${fallbackGeneratedAt() ?? 'data desconhecida'}):`,
      (error as Error)?.message
    );
    return games;
  }
}

// Somente homebrew/Arquivo dos Videos (category='homebrew', poucos itens):
// leitura filtrada no banco (SQL no Neon, runQuery no Firestore) para poder
// usar cache curto sem gastar a cota com o catalogo inteiro.
export async function listHomebrew(): Promise<Record<string, unknown>[]> {
  if (catalogSource() === 'local') {
    const games = await listGames();
    return games.filter((g) => g.category === 'homebrew');
  }
  try {
    return await readWithFallback('Homebrew', async (provider) => {
      if (provider === 'neon') {
        await ensureSchema();
        const rows = await getSql()`
          SELECT id, data, likes, downloads, deleted FROM games
          WHERE data->>'category' = 'homebrew' LIMIT 100`;
        return rows.map((row: Record<string, any>) => ({
          ...(row.data as Record<string, unknown>),
          id: row.id,
          likes: row.likes,
          downloads: row.downloads,
          isDeleted: row.deleted === true,
        }));
      }
      const docs = await fsQueryEquals('games', 'category', 'homebrew');
      return docs.map((doc) => ({ ...doc.data, id: doc.id }));
    });
  } catch (error) {
    // Os dois bancos falharam: reserva filtrado so homebrew.
    const items = fallbackGames().filter((g) => g.category === 'homebrew');
    if (items.length === 0) throw error;
    console.error(
      `Homebrew: os dois bancos falharam, servindo catalogo reserva ` +
        `(${items.length} itens, snapshot de ${fallbackGeneratedAt() ?? 'data desconhecida'}):`,
      (error as Error)?.message
    );
    return items;
  }
}

async function neonSetGameLikes(id: string, likes: number): Promise<void> {
  await ensureSchema();
  await getSql()`
    INSERT INTO games (id, data, likes) VALUES (${id}, '{}'::jsonb, ${likes})
    ON CONFLICT (id) DO UPDATE SET likes = ${likes}, updated_at = now()`;
}

export async function likeGame(id: string): Promise<number> {
  return writeDual(
    'Like game',
    async (provider) => {
      if (provider === 'neon') {
        await ensureSchema();
        // Cria stub so de likes se o jogo ainda nao existir (comportamento antigo).
        const rows = await getSql()`
          INSERT INTO games (id, data, likes) VALUES (${id}, '{}'::jsonb, 1)
          ON CONFLICT (id) DO UPDATE SET likes = games.likes + 1, updated_at = now()
          RETURNING likes`;
        return asInt(rows[0]?.likes);
      }
      const existing = await fsGet(`games/${id}`);
      const likes = asInt(existing?.likes) + 1;
      if (existing) await fsMerge(`games/${id}`, { likes });
      else await fsSet(`games/${id}`, { likes });
      return likes;
    },
    // Espelho grava o valor absoluto resultante, sem incrementar de novo.
    async (provider, likes) => {
      if (provider === 'neon') return neonSetGameLikes(id, likes);
      const existing = await fsGet(`games/${id}`);
      if (existing) await fsMerge(`games/${id}`, { likes });
      else await fsSet(`games/${id}`, { likes });
    }
  );
}

// Escrita completa do admin. Preserva contadores/createdAt do principal
// (mesma regra de antes) e espelha o documento final no outro banco.
// Sem FIREBASE_SERVICE_ACCOUNT, o espelho/admin no Firestore e recusado
// pelas regras (so loga, se for secundario; erro, se for principal).
export async function adminUpsertGame(
  id: string,
  game: Record<string, unknown>
): Promise<void> {
  if (catalogSource() === 'local') {
    await updateLocalCatalog((catalog) => {
      const idx = catalog.games.findIndex((g) => g.id === id);
      const previous = idx >= 0 ? catalog.games[idx] : {};
      const now = new Date().toISOString();
      const data: Record<string, unknown> = {
        ...game,
        id,
        likes: previous.likes ?? game.likes,
        downloads: previous.downloads ?? game.downloads,
        createdAt:
          (typeof previous.createdAt === 'string' && previous.createdAt) || now,
        createdByAdmin:
          typeof previous.createdByAdmin === 'boolean'
            ? previous.createdByAdmin
            : game.createdByAdmin,
        updatedAt: now,
      };
      if (idx >= 0) catalog.games[idx] = data;
      else catalog.games.push(data);
    }, `admin: atualiza ${String(game.title ?? id)}`);
    return;
  }
  await writeDual(
    'Admin game',
    async (provider) => {
      let previousData: Record<string, unknown> = {};
      let previousLikes: unknown;
      let previousDownloads: unknown;
      if (provider === 'neon') {
        await ensureSchema();
        const rows = await getSql()`
          SELECT data, likes, downloads FROM games WHERE id = ${id}`;
        const previous = rows[0] as Record<string, any> | undefined;
        previousData = (previous?.data ?? {}) as Record<string, unknown>;
        previousLikes = previous?.likes;
        previousDownloads = previous?.downloads;
      } else {
        previousData = (await fsGet(`games/${id}`)) ?? {};
        previousLikes = previousData.likes;
        previousDownloads = previousData.downloads;
      }
      const now = new Date().toISOString();
      const data: Record<string, unknown> = {
        ...game,
        likes: previousLikes ?? game.likes,
        downloads: previousDownloads ?? game.downloads,
        createdAt:
          (typeof previousData.createdAt === 'string' && previousData.createdAt) || now,
        createdByAdmin:
          typeof previousData.createdByAdmin === 'boolean'
            ? previousData.createdByAdmin
            : game.createdByAdmin,
        updatedAt: now,
      };
      if (provider === 'neon') await neonUpsertGame(id, data);
      else await fsSet(`games/${id}`, data);
      return data;
    },
    async (provider, data) => {
      if (provider === 'neon') await neonUpsertGame(id, data);
      else await fsSet(`games/${id}`, data);
    }
  );
}

async function neonUpsertGame(id: string, data: Record<string, unknown>): Promise<void> {
  await ensureSchema();
  await getSql()`
    INSERT INTO games (id, data, likes, downloads, deleted, updated_at)
    VALUES (${id}, ${JSON.stringify(data)}::jsonb, ${asInt(data.likes)},
            ${asInt(data.downloads)}, ${data.isDeleted === true}, now())
    ON CONFLICT (id) DO UPDATE SET
      data = EXCLUDED.data,
      likes = EXCLUDED.likes,
      downloads = EXCLUDED.downloads,
      deleted = EXCLUDED.deleted,
      updated_at = now()`;
}

// ---------------- Pedidos de jogos (game_requests / gameRequests) ----------------

export interface GameRequest {
  id: string;
  gameTitle: string;
  userName: string;
  notes: string;
  likes: number;
  status: string;
  createdAt: string;
}

function sortByTimestampDesc<T extends { timestamp?: unknown }>(items: T[]): T[] {
  return items.sort((a, b) => asInt(b.timestamp) - asInt(a.timestamp));
}

export async function listGameRequests(): Promise<GameRequest[]> {
  return readWithFallback('Game requests', async (provider) => {
    if (provider === 'neon') {
      await ensureSchema();
      const rows = await getSql()`
        SELECT id, game_title, user_name, notes, likes, status, created_at
        FROM game_requests ORDER BY created_ts DESC LIMIT 300`;
      return rows.map((row: Record<string, any>) => ({
        id: row.id,
        gameTitle: row.game_title,
        userName: row.user_name,
        notes: row.notes,
        likes: row.likes,
        status: row.status,
        createdAt: row.created_at,
      }));
    }
    const docs = await fsList('gameRequests');
    const requests = docs.map((doc) => ({
      id: doc.id,
      gameTitle: String(doc.data.gameTitle ?? ''),
      userName: String(doc.data.userName ?? ''),
      notes: String(doc.data.notes ?? ''),
      likes: asInt(doc.data.likes),
      status: String(doc.data.status ?? 'voting'),
      createdAt: String(doc.data.createdAt ?? ''),
      timestamp: doc.data.timestamp,
    }));
    return sortByTimestampDesc(requests).map(({ timestamp, ...rest }) => rest);
  });
}

export async function createGameRequest(input: {
  id: string;
  gameTitle: string;
  userName: string;
  notes: string;
  createdAt: string;
}): Promise<void> {
  const write = async (provider: DbProvider) => {
    if (provider === 'neon') {
      await ensureSchema();
      await getSql()`
        INSERT INTO game_requests (id, game_title, user_name, notes, likes, status, created_at)
        VALUES (${input.id}, ${input.gameTitle}, ${input.userName}, ${input.notes}, 1, 'voting', ${input.createdAt})
        ON CONFLICT (id) DO NOTHING`;
    } else {
      await fsSet(`gameRequests/${input.id}`, {
        gameTitle: input.gameTitle,
        userName: input.userName,
        notes: input.notes,
        likes: 1,
        status: 'voting',
        createdAt: input.createdAt,
        timestamp: Date.now(),
      });
    }
  };
  await writeDual('Create game request', write, write);
}

// Retorna o novo total de curtidas, ou null se o pedido nao existir.
export async function likeGameRequest(id: string, delta: number): Promise<number | null> {
  return writeDual(
    'Like game request',
    async (provider) => {
      if (provider === 'neon') {
        await ensureSchema();
        const rows = await getSql()`
          UPDATE game_requests SET likes = GREATEST(0, likes + ${delta})
          WHERE id = ${id} RETURNING likes`;
        return rows.length ? asInt(rows[0].likes) : null;
      }
      const existing = await fsGet(`gameRequests/${id}`);
      if (!existing) return null;
      const likes = Math.max(0, asInt(existing.likes) + delta);
      await fsMerge(`gameRequests/${id}`, { likes });
      return likes;
    },
    async (provider, likes) => {
      if (likes === null) return;
      if (provider === 'neon') {
        await ensureSchema();
        await getSql()`UPDATE game_requests SET likes = ${likes} WHERE id = ${id}`;
      } else {
        const existing = await fsGet(`gameRequests/${id}`);
        if (existing) await fsMerge(`gameRequests/${id}`, { likes });
      }
    }
  );
}

// ---------------- Mensagens de apoiadores ----------------

export interface SupporterMessage {
  id: string;
  name: string;
  message: string;
  gameRequested: string;
  createdAt: string;
}

export async function listSupporterMessages(): Promise<SupporterMessage[]> {
  return readWithFallback('Supporter messages', async (provider) => {
    if (provider === 'neon') {
      await ensureSchema();
      const rows = await getSql()`
        SELECT id, name, message, game_requested, created_at
        FROM supporter_messages ORDER BY created_ts DESC LIMIT 15`;
      return rows.map((row: Record<string, any>) => ({
        id: row.id,
        name: row.name,
        message: row.message,
        gameRequested: row.game_requested,
        createdAt: row.created_at,
      }));
    }
    const docs = await fsList('supporterMessages');
    const messages = docs.map((doc) => ({
      id: doc.id,
      name: String(doc.data.name ?? ''),
      message: String(doc.data.message ?? ''),
      gameRequested: String(doc.data.gameRequested ?? ''),
      createdAt: String(doc.data.createdAt ?? ''),
      timestamp: doc.data.timestamp,
    }));
    return sortByTimestampDesc(messages)
      .slice(0, 15)
      .map(({ timestamp, ...rest }) => rest);
  });
}

export async function createSupporterMessage(input: {
  id: string;
  name: string;
  message: string;
  gameRequested: string;
  createdAt: string;
}): Promise<void> {
  const write = async (provider: DbProvider) => {
    if (provider === 'neon') {
      await ensureSchema();
      await getSql()`
        INSERT INTO supporter_messages (id, name, message, game_requested, created_at)
        VALUES (${input.id}, ${input.name}, ${input.message}, ${input.gameRequested}, ${input.createdAt})
        ON CONFLICT (id) DO NOTHING`;
    } else {
      await fsSet(`supporterMessages/${input.id}`, {
        name: input.name,
        message: input.message,
        gameRequested: input.gameRequested,
        createdAt: input.createdAt,
        timestamp: Date.now(),
      });
    }
  };
  await writeDual('Create supporter message', write, write);
}

// ---------------- Configuracoes (system_settings / systemSettings) ----------------

export async function getSettings(): Promise<Record<string, unknown>> {
  if (catalogSource() === 'local') {
    try {
      return (await readLocalCatalog()).settings;
    } catch (error) {
      console.error('Settings: catalogo local falhou, servindo reserva:', (error as Error)?.message);
      return fallbackSettings();
    }
  }
  try {
    return await readWithFallback('Settings', async (provider) => {
      if (provider === 'neon') {
        await ensureSchema();
        const rows = await getSql()`
          SELECT data FROM system_settings WHERE id = 'licenses'`;
        return (rows[0]?.data ?? {}) as Record<string, unknown>;
      }
      return (await fsGet('systemSettings/licenses')) ?? {};
    });
  } catch (error) {
    // Os dois bancos falharam: configuracoes do catalogo reserva.
    // Sem snapshot de jogos populado, relanca (503 honesto, como listGames).
    if (fallbackGames().length === 0) throw error;
    console.error(
      `Settings: os dois bancos falharam, servindo configuracoes do catalogo reserva ` +
        `(snapshot de ${fallbackGeneratedAt() ?? 'data desconhecida'}):`,
      (error as Error)?.message
    );
    return fallbackSettings();
  }
}

export async function updateSettings(updates: Record<string, unknown>): Promise<void> {
  if (catalogSource() === 'local') {
    await updateLocalCatalog((catalog) => {
      catalog.settings = { ...catalog.settings, ...updates };
    }, 'admin: atualiza configuracoes');
    return;
  }
  const write = async (provider: DbProvider) => {
    if (provider === 'neon') {
      await ensureSchema();
      await getSql()`
        INSERT INTO system_settings (id, data) VALUES ('licenses', ${JSON.stringify(updates)}::jsonb)
        ON CONFLICT (id) DO UPDATE
          SET data = system_settings.data || EXCLUDED.data, updated_at = now()`;
    } else {
      await fsMerge('systemSettings/licenses', updates);
    }
  };
  await writeDual('Update settings', write, write);
}
