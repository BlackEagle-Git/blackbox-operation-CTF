import { createPool, ensureSchema, isSqlConfigured } from '../db/index.ts';
import type { NetworkCompanion, NetworkMine, NetworkPlayer, WwiiiState } from '../game/types.ts';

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

function createDefaultWwiiiState(): WwiiiState {
  return {
    active: false,
    launching: false,
    launchAt: 0,
    impactAt: 0,
    originX: 0,
    originY: 0,
    originZ: 0,
    impactX: 0,
    impactY: 0,
    impactZ: 0,
    detonatedAt: 0,
    launcherId: '',
    gameoverReason: null,
  };
}

const memPlayers = new Map<string, { envelope: StoredArenaEnvelope; updatedAt: number }>();
const memEvents: ArenaSyncEvent[] = [];
const memMines = new Map<string, NetworkMine>();
let memWwiiiState: WwiiiState = createDefaultWwiiiState();

export function __resetMemoryArenaForTests(): void {
  memPlayers.clear();
  memEvents.length = 0;
  memMines.clear();
  memWwiiiState = createDefaultWwiiiState();
}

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

export async function clearArenaMines(): Promise<void> {
  memMines.clear();
  if (isSqlConfigured()) {
    try {
      await ensureSchema();
      const pool = createPool();
      if (pool) {
        await pool.query(`DELETE FROM arena_mines`);
      }
    } catch {
      // ignore SQL cleanup failure
    }
  }
}

export async function resetArenaStoreSession(clearPlayersAndEvents = true): Promise<void> {
  memWwiiiState = createDefaultWwiiiState();
  memMines.clear();
  if (clearPlayersAndEvents) {
    memPlayers.clear();
    memEvents.length = 0;
  }
  if (isSqlConfigured()) {
    try {
      await ensureSchema();
      const pool = createPool();
      if (pool) {
        await pool.query(`DELETE FROM arena_mines`);
        if (clearPlayersAndEvents) {
          await pool.query(`DELETE FROM arena_players`);
          await pool.query(`DELETE FROM arena_events`);
        }
      }
    } catch {
      // ignore SQL cleanup failure
    }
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
  mines: NetworkMine[];
  events: ArenaSyncEvent[];
  wwiiiState: WwiiiState;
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
          const p = ev.payload || {};
          if (ev.kind === 'mine_placed') {
            const mineId = String(p.id || ev.id);
            const mx = Number(p.x) || 0;
            const my = Number(p.y) || 0;
            const mz = Number(p.z) || 0;
            const placedAt = Number(p.placedAt) || now;
            await pool.query(
              `INSERT INTO arena_mines (id, owner_id, x, y, z, placed_at)
               VALUES ($1, $2, $3, $4, $5, $6)
               ON CONFLICT (id) DO NOTHING`,
              [mineId, String(p.ownerId || ev.senderId || 'unknown'), mx, my, mz, placedAt]
            );
          } else if (ev.kind === 'mine_destroyed') {
            const ids = Array.isArray(p.ids)
              ? p.ids.map((v) => String(v))
              : p.id
                ? [String(p.id)]
                : [];
            if (ids.length > 0) {
              await pool.query(`DELETE FROM arena_mines WHERE id = ANY($1::text[])`, [ids]);
            }
          } else if (ev.kind === 'admin_session' || ev.kind === 'match_reset') {
            memWwiiiState = createDefaultWwiiiState();
            memMines.clear();
            await pool.query(`DELETE FROM arena_mines`);
            await pool.query(`DELETE FROM arena_events`);
            if (params.player?.id) {
              await pool.query(`DELETE FROM arena_players WHERE id <> $1`, [params.player.id]);
            } else {
              await pool.query(`DELETE FROM arena_players`);
            }
          } else if (ev.kind === 'nuclear_launched') {
            memWwiiiState = {
              active: false,
              launching: true,
              launchAt: Number(p.launchAt) || now,
              impactAt: Number(p.impactAt) || now + 3400,
              originX: Number(p.ox) || 0,
              originY: Number(p.oy) || 4,
              originZ: Number(p.oz) || 0,
              impactX: Number(p.tx) || 0,
              impactY: Number(p.ty) || 0,
              impactZ: Number(p.tz) || 0,
              detonatedAt: 0,
              launcherId: String(p.launcherId || ev.senderId || ''),
              gameoverReason: null,
            };
          } else if (ev.kind === 'nuclear_detonated') {
            memWwiiiState = {
              ...memWwiiiState,
              active: true,
              launching: false,
              impactX: Number(p.x) ?? memWwiiiState.impactX,
              impactY: Number(p.y) ?? memWwiiiState.impactY,
              impactZ: Number(p.z) ?? memWwiiiState.impactZ,
              detonatedAt: Number(p.detonatedAt) || now,
            };
          } else if (ev.kind === 'wwiii_gameover') {
            memWwiiiState = {
              ...memWwiiiState,
              active: true,
              launching: false,
              gameoverReason: 'wwiii',
            };
          }

          await pool.query(
            `INSERT INTO arena_events (id, kind, payload_json, created_at)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (id) DO NOTHING`,
            [ev.id, ev.kind, JSON.stringify({ senderId: ev.senderId, payload: p }), now]
          );
        }

        await pool.query(`DELETE FROM arena_players WHERE updated_at < $1`, [now - 14000]);
        await pool.query(`DELETE FROM arena_events WHERE created_at < $1`, [now - 10000]);

        const [playersRes, eventsRes, minesRes] = await Promise.all([
          pool.query(`SELECT payload_json FROM arena_players WHERE updated_at >= $1 LIMIT 40`, [now - 14000]),
          pool.query(
            `SELECT id, kind, payload_json, created_at FROM arena_events WHERE created_at > $1 ORDER BY created_at ASC LIMIT 60`,
            [since]
          ),
          pool.query(`SELECT id, owner_id, x, y, z, placed_at FROM arena_mines LIMIT 300`),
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
        const mines: NetworkMine[] = minesRes.rows.map((row) => ({
          id: String(row.id),
          ownerId: String(row.owner_id),
          x: Number(row.x) || 0,
          y: Number(row.y) || 0,
          z: Number(row.z) || 0,
          placedAt: Number(row.placed_at) || 0,
        }));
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
        return { serverTime: now, players, companions, mines, events, wwiiiState: memWwiiiState };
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
    const p = ev.payload || {};
    if (ev.kind === 'mine_placed') {
      const mineId = String(p.id || ev.id);
      if (!memMines.has(mineId)) {
        memMines.set(mineId, {
          id: mineId,
          ownerId: String(p.ownerId || ev.senderId || 'unknown'),
          x: Number(p.x) || 0,
          y: Number(p.y) || 0,
          z: Number(p.z) || 0,
          placedAt: Number(p.placedAt) || now,
        });
      }
    } else if (ev.kind === 'mine_destroyed') {
      const ids = Array.isArray(p.ids)
        ? p.ids.map((v) => String(v))
        : p.id
          ? [String(p.id)]
          : [];
      for (const id of ids) {
        memMines.delete(id);
      }
    } else if (ev.kind === 'admin_session' || ev.kind === 'match_reset') {
      memWwiiiState = createDefaultWwiiiState();
      memMines.clear();
      memEvents.length = 0;
      const keepPid = params.player?.id;
      for (const pid of Array.from(memPlayers.keys())) {
        if (pid !== keepPid) memPlayers.delete(pid);
      }
    } else if (ev.kind === 'nuclear_launched') {
      memWwiiiState = {
        active: false,
        launching: true,
        launchAt: Number(p.launchAt) || now,
        impactAt: Number(p.impactAt) || now + 3400,
        originX: Number(p.ox) || 0,
        originY: Number(p.oy) || 4,
        originZ: Number(p.oz) || 0,
        impactX: Number(p.tx) || 0,
        impactY: Number(p.ty) || 0,
        impactZ: Number(p.tz) || 0,
        detonatedAt: 0,
        launcherId: String(p.launcherId || ev.senderId || ''),
        gameoverReason: null,
      };
    } else if (ev.kind === 'nuclear_detonated') {
      memWwiiiState = {
        ...memWwiiiState,
        active: true,
        launching: false,
        impactX: Number(p.x) ?? memWwiiiState.impactX,
        impactY: Number(p.y) ?? memWwiiiState.impactY,
        impactZ: Number(p.z) ?? memWwiiiState.impactZ,
        detonatedAt: Number(p.detonatedAt) || now,
      };
    } else if (ev.kind === 'wwiii_gameover') {
      memWwiiiState = {
        ...memWwiiiState,
        active: true,
        launching: false,
        gameoverReason: 'wwiii',
      };
    }

    if (!memEvents.some((m) => m.id === ev.id)) {
      memEvents.push({
        id: ev.id,
        kind: ev.kind,
        senderId: ev.senderId || '',
        payload: p,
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
    mines: Array.from(memMines.values()),
    events: memEvents.filter((e) => e.createdAt > since),
    wwiiiState: memWwiiiState,
  };
}
