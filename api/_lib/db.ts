import { neon, type NeonQueryFunction } from '@neondatabase/serverless';
import type { IncomingMessage, ServerResponse } from 'node:http';

// Postgres (Neon, plano Free) substitui o Firestore.
// A connection string vem dos envs provisionados pela integração Vercel/Neon.
let cachedSql: NeonQueryFunction<false, false> | null = null;

export function getSql(): NeonQueryFunction<false, false> {
  if (cachedSql) return cachedSql;
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw new Error('DATABASE_URL nao configurada');
  cachedSql = neon(url);
  return cachedSql;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL);
}

let schemaPromise: Promise<void> | null = null;

// Cria as tabelas se ainda nao existirem (idempotente; roda uma vez por instancia).
export function ensureSchema(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const sql = getSql();
      await sql`
        CREATE TABLE IF NOT EXISTS games (
          id TEXT PRIMARY KEY,
          data JSONB NOT NULL DEFAULT '{}'::jsonb,
          likes INTEGER NOT NULL DEFAULT 0,
          downloads INTEGER NOT NULL DEFAULT 0,
          deleted BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS supporter_messages (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          message TEXT NOT NULL,
          game_requested TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT '',
          created_ts TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`
        CREATE INDEX IF NOT EXISTS supporter_messages_created_ts_idx
          ON supporter_messages (created_ts DESC)`;
      await sql`
        CREATE TABLE IF NOT EXISTS game_requests (
          id TEXT PRIMARY KEY,
          game_title TEXT NOT NULL,
          user_name TEXT NOT NULL,
          notes TEXT NOT NULL DEFAULT '',
          likes INTEGER NOT NULL DEFAULT 1,
          status TEXT NOT NULL DEFAULT 'voting',
          created_at TEXT NOT NULL DEFAULT '',
          created_ts TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      await sql`
        CREATE TABLE IF NOT EXISTS system_settings (
          id TEXT PRIMARY KEY,
          data JSONB NOT NULL DEFAULT '{}'::jsonb,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
    })().catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
}

export function sendJson(
  res: ServerResponse,
  status: number,
  body: Record<string, unknown>,
  cacheControl = 'no-store'
) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.end(JSON.stringify(body));
}

// Cache de borda para leituras publicas: economiza quota dos planos
// gratuitos (a maioria dos visitantes recebe a resposta do cache da Vercel).
// 30 min de cache + 2h de stale-while-revalidate: em 19-20/12/2026 as quotas
// gratuitas do Neon E do Firebase estouraram; jogo novo pode levar ate
// ~30 min para aparecer, mas a loja nao fica vazia (catalogo reserva cobre).
// A pedido de Henrique (2026-12-20): prazos maiores para o banco durar mais.
export const PUBLIC_CACHE = 'public, s-maxage=1800, stale-while-revalidate=7200';
export const GAMES_CACHE = 'public, s-maxage=1800, stale-while-revalidate=7200';
// Homebrew/Arquivo dos Videos: poucos itens, leitura barata, cache curto
// para item novo dos videos aparecer em ~5 min (pedido de Henrique 2026-12-20).
export const HOMEBREW_CACHE = 'public, s-maxage=300, stale-while-revalidate=900';
// Catalogo local (CATALOG_SOURCE=local): sem cota de banco para economizar,
// cache curto para a atualizacao do admin aparecer em segundos.
export const LOCAL_CACHE = 'public, s-maxage=15, stale-while-revalidate=60';
export function catalogCache(): string {
  return process.env.CATALOG_SOURCE?.trim().toLowerCase() === 'local'
    ? LOCAL_CACHE
    : GAMES_CACHE;
}

export const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export function validText(value: unknown, max: number, required = false): string | null {
  if (typeof value !== 'string') return required ? null : '';
  const trimmed = value.trim();
  if (trimmed.length > max || (required && !trimmed)) return null;
  return trimmed;
}

export type ApiRequest = IncomingMessage & { body?: unknown };

export function databaseError(res: ServerResponse, context: string, error: unknown) {
  console.error(`${context} failed:`, (error as Error)?.message || 'database');
  sendJson(res, 503, {
    error: 'Banco de dados indisponivel no momento. Tente novamente em instantes.',
  });
}
