import { createPool, ensureSchema, isSqlConfigured } from '../db/index.ts';
import type { NetworkCompanion, NetworkPlayer } from '../game/types.ts';

export interface ArenaSyncEvent {
  id: string;
  kind: string;
  senderId: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

interface StoredArenaEnvelope {
  player: NetworkPlayer;
  companion?: NetworkCompanion | null;
}

const memPlayers = new Map<string, { envelope: StoredArenaEnvelope; updatedAt: number }>();
const memEvents: ArenaSyncEvent[] = [];

function parseEnvelope(rawJson: string): StoredArenaEnvelope | null {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object' && parsed.player && typeof parsed.player === 'object') {
      return {
        player: parsed.player as NetworkPlayer,
        companion: (parsed.companion as NetworkCompanion | null | undefined) ?? null,
      };
    }
    if (parsed && typeof parsed.id === 'string') {
      return { player: parsed as unknown as NetworkPlayer, companion: null };
    }
    return null;
  } catch {
    return null;
  }
}

export async function syncArenaState(params: {
  player?: NetworkPlayer | null;
  companion?: NetworkCompanion | null;
  since?: number;
  events?: Array<{ id: string; kind: string; senderId: string; payload: Record<string, unknown> }>;
}): Promise<{
  serverTime: number;
  players: NetworkPlayer[];
  companions: NetworkCompanion[];
  events: ArenaSyncEvent[];
}> {
  const now = Date.now();
  const since = Number(params.since) || now - 4000;
  const incomingEvents = Array.isArray(params.events) ? params.events.slice(0, 25) : [];
  const validCompanion =
    params.companion &&
    typeof params.companion.id === 'string' &&
    params.companion.hp > 0 &&
    params.companion.expiresAt > now
      ? params.companion
      : null;

  if (isSqlConfigured()) {
    try {
      await ensureSchema();
      const pool = createPool();
      if (pool) {
        if (params.player && typeof params.player.id === 'string' && params.player.id.length > 0) {
          const envelope: StoredArenaEnvelope = {
            player: params.player,
            companion: validCompanion,
          };
          await pool.query(
            `INSERT INTO arena_players (id, payload_json, updated_at)
             VALUES ($1, $2, $3)
             ON CONFLICT (id) DO UPDATE SET payload_json = EXCLUDED.payload_json, updated_at = EXCLUDED.updated_at`,
            [params.player.id, JSON.stringify(envelope), now]
          );
        }

        for (const ev of incomingEvents) {
          if (!ev || typeof ev.id !== 'string' || typeof ev.kind !== 'string') continue;
          await pool.query(
            `INSERT INTO arena_events (id, kind, payload_json, created_at)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (id) DO NOTHING`,
            [ev.id, ev.kind, JSON.stringify({ senderId: ev.senderId, payload: ev.payload || {} }), now]
          );
        }

        await pool.query(`DELETE FROM arena_players WHERE updated_at < $1`, [now - 14000]);
        await pool.query(`DELETE FROM arena_events WHERE created_at < $1`, [now - 10000]);

        const [playersRes, eventsRes] = await Promise.all([
          pool.query(`SELECT payload_json FROM arena_players WHERE updated_at >= $1 LIMIT 40`, [now - 14000]),
          pool.query(
            `SELECT id, kind, payload_json, created_at FROM arena_events WHERE created_at > $1 ORDER BY created_at ASC LIMIT 60`,
            [since]
          ),
        ]);

        const players: NetworkPlayer[] = [];
        const companions: NetworkCompanion[] = [];
        for (const row of playersRes.rows) {
          const env = parseEnvelope(String(row.payload_json || ''));
          if (!env) continue;
          players.push(env.player);
          if (env.companion && env.companion.hp > 0 && env.companion.expiresAt > now) {
            companions.push(env.companion);
          }
        }
        const events: ArenaSyncEvent[] = [];
        for (const row of eventsRes.rows) {
          try {
            const parsed = JSON.parse(row.payload_json as string) as {
              senderId?: string;
              payload?: Record<string, unknown>;
            };
            events.push({
              id: String(row.id),
              kind: String(row.kind),
              senderId: String(parsed.senderId || ''),
              payload: parsed.payload || {},
              createdAt: Number(row.created_at) || now,
            });
          } catch {
            // ignore malformed row
          }
        }
        return { serverTime: now, players, companions, events };
      }
    } catch (err) {
      console.warn('Supabase arena sync fallback:', err instanceof Error ? err.message : String(err));
    }
  }

  // In-memory fallback (single instance / local dev)
  if (params.player && typeof params.player.id === 'string' && params.player.id.length > 0) {
    memPlayers.set(params.player.id, {
      envelope: { player: params.player, companion: validCompanion },
      updatedAt: now,
    });
  }
  for (const [pid, rec] of memPlayers.entries()) {
    if (now - rec.updatedAt > 14000) memPlayers.delete(pid);
  }
  for (const ev of incomingEvents) {
    if (!ev || typeof ev.id !== 'string' || typeof ev.kind !== 'string') continue;
    if (!memEvents.some((m) => m.id === ev.id)) {
      memEvents.push({
        id: ev.id,
        kind: ev.kind,
        senderId: ev.senderId || '',
        payload: ev.payload || {},
        createdAt: now,
      });
    }
  }
  while (memEvents.length > 0 && now - memEvents[0].createdAt > 10000) {
    memEvents.shift();
  }

  const players: NetworkPlayer[] = [];
  const companions: NetworkCompanion[] = [];
  for (const rec of memPlayers.values()) {
    players.push(rec.envelope.player);
    if (rec.envelope.companion && rec.envelope.companion.hp > 0 && rec.envelope.companion.expiresAt > now) {
      companions.push(rec.envelope.companion);
    }
  }

  return {
    serverTime: now,
    players,
    companions,
    events: memEvents.filter((e) => e.createdAt > since),
  };
}
