import dotenv from 'dotenv';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { getSupabaseConnectionUrl, parsePostgresConnectionUrl } from './connectionString.ts';

dotenv.config();

declare global {
  var _postgresPool: Pool | undefined;
  var _postgresPoolKey: string | undefined;
  var _schemaReadyPromise: Promise<void> | undefined;
}

export function isSqlConfigured(): boolean {
  return Boolean(getSupabaseConnectionUrl(process.env));
}

export const createPool = (): Pool | null => {
  const connUrl = getSupabaseConnectionUrl(process.env);
  if (!connUrl) {
    return null;
  }

  if (!global._postgresPool || global._postgresPoolKey !== connUrl) {
    try {
      const cfg = parsePostgresConnectionUrl(connUrl);
      if (global._postgresPool) {
        global._postgresPool.end().catch(() => {});
      }
      global._postgresPool = new Pool({
        host: cfg.host,
        port: cfg.port,
        user: cfg.user,
        password: cfg.password,
        database: cfg.database,
        ssl: cfg.ssl,
        max: 10,
        connectionTimeoutMillis: 15000,
      });
      global._postgresPoolKey = connUrl;
      global._schemaReadyPromise = undefined;

      global._postgresPool.on('error', (err) => {
        console.error('Unexpected error on idle Supabase SQL pool client:', err);
      });
    } catch (err) {
      console.warn(
        'Invalid Supabase PostgreSQL configuration; falling back to memory store:',
        err instanceof Error ? err.message : String(err)
      );
      return null;
    }
  }

  return global._postgresPool;
};

export function getDb() {
  const pool = createPool();
  if (!pool) return null;
  return drizzle(pool, { schema });
}

export async function ensureSchema(): Promise<void> {
  if (!global._schemaReadyPromise) {
    global._schemaReadyPromise = (async () => {
      try {
        const pool = createPool();
        if (!pool) return;
        await pool.query(`
          CREATE TABLE IF NOT EXISTS users (
            id SERIAL PRIMARY KEY,
            uid TEXT NOT NULL UNIQUE,
            email TEXT NOT NULL,
            display_name TEXT NOT NULL DEFAULT 'Operative',
            gender TEXT NOT NULL DEFAULT 'male',
            country TEXT NOT NULL DEFAULT 'usa',
            created_at TIMESTAMP NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMP NOT NULL DEFAULT NOW()
          );
          CREATE TABLE IF NOT EXISTS match_scores (
            id SERIAL PRIMARY KEY,
            user_id INTEGER REFERENCES users(id),
            player_name TEXT NOT NULL,
            country TEXT NOT NULL DEFAULT 'usa',
            score INTEGER NOT NULL DEFAULT 0,
            kills INTEGER NOT NULL DEFAULT 0,
            cards_collected INTEGER NOT NULL DEFAULT 0,
            is_winner INTEGER NOT NULL DEFAULT 0,
            created_at TIMESTAMP NOT NULL DEFAULT NOW()
          );
          CREATE TABLE IF NOT EXISTS arena_players (
            id TEXT PRIMARY KEY,
            payload_json TEXT NOT NULL,
            updated_at BIGINT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS arena_events (
            id TEXT PRIMARY KEY,
            kind TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            created_at BIGINT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS arena_mines (
            id TEXT PRIMARY KEY,
            owner_id TEXT NOT NULL,
            x DOUBLE PRECISION NOT NULL,
            y DOUBLE PRECISION NOT NULL,
            z DOUBLE PRECISION NOT NULL,
            placed_at BIGINT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS game_sessions (
            id TEXT PRIMARY KEY,
            active INTEGER NOT NULL DEFAULT 1,
            created_at BIGINT NOT NULL,
            ended_at BIGINT NOT NULL DEFAULT 0
          );
          CREATE TABLE IF NOT EXISTS session_participants (
            id SERIAL PRIMARY KEY,
            session_id TEXT NOT NULL,
            identity_hash TEXT NOT NULL,
            ip_hash TEXT NOT NULL,
            ua_hash TEXT NOT NULL,
            device_hash TEXT NOT NULL,
            hw_hash TEXT NOT NULL,
            player_name TEXT NOT NULL,
            country TEXT NOT NULL,
            dead_until BIGINT NOT NULL DEFAULT 0,
            respawn_message TEXT NOT NULL DEFAULT '',
            banned INTEGER NOT NULL DEFAULT 0,
            ban_reason TEXT NOT NULL DEFAULT '',
            updated_at BIGINT NOT NULL
          );
          CREATE UNIQUE INDEX IF NOT EXISTS session_participants_sess_ident_idx
            ON session_participants (session_id, identity_hash);
          CREATE INDEX IF NOT EXISTS session_participants_ip_ua_idx
            ON session_participants (session_id, ip_hash, ua_hash);
          CREATE INDEX IF NOT EXISTS session_participants_device_idx
            ON session_participants (session_id, device_hash);
        `);
      } catch (err) {
        global._schemaReadyPromise = undefined;
        console.warn('Unable to initialize Supabase PostgreSQL schema:', err);
      }
    })();
  }
  await global._schemaReadyPromise;
}
