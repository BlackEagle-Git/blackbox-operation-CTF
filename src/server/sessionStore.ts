import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { createPool, ensureSchema, isSqlConfigured } from '../db/index.ts';
import { abbreviatePlayerName } from '../game/rules.ts';
import type { CountryCode, MatchSessionInfo } from '../game/types.ts';
import { verifyAdminCode } from './adminAuth.ts';

export interface ClientSignalInput {
  ip?: string;
  userAgent?: string;
  deviceId?: string;
  hwSig?: string;
}

export interface ClientSignalHashes {
  ipHash: string;
  uaHash: string;
  deviceHash: string;
  hwHash: string;
  identityHash: string;
}

interface SessionRecord {
  id: string;
  active: boolean;
  createdAt: number;
  endedAt: number;
}

interface ParticipantRecord {
  sessionId: string;
  identityHash: string;
  ipHash: string;
  uaHash: string;
  deviceHash: string;
  hwHash: string;
  playerName: string;
  country: CountryCode;
  deadUntil: number;
  respawnMessage: string;
  banned: boolean;
  banReason: string;
  updatedAt: number;
}

const VALID_COUNTRIES: CountryCode[] = ['usa', 'russia', 'china', 'algeria', 'uk'];

// In-memory store (used as primary in tests / local non-SQL mode and fallback on transient DB errors)
const memSessions: SessionRecord[] = [];
const memParticipants: ParticipantRecord[] = [];

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function normalizeCountry(raw: unknown): CountryCode {
  return VALID_COUNTRIES.includes(raw as CountryCode) ? (raw as CountryCode) : 'usa';
}

export function extractSignalsFromRequest(
  req: Pick<IncomingMessage, 'headers' | 'socket'> | null | undefined,
  meta?: { deviceId?: string; hwSig?: string; userAgent?: string }
): ClientSignalInput {
  const headers = req?.headers || {};
  const xff = headers['x-forwarded-for'];
  const xReal = headers['x-real-ip'];
  const xVercel = headers['x-vercel-forwarded-for'];
  const cfIp = headers['cf-connecting-ip'];

  let rawIp = '';
  const pickFirst = (val: string | string[] | undefined): string => {
    if (!val) return '';
    const str = Array.isArray(val) ? val[0] || '' : val;
    return str.split(',')[0]?.trim() || '';
  };

  rawIp =
    pickFirst(xVercel) ||
    pickFirst(cfIp) ||
    pickFirst(xff) ||
    pickFirst(xReal) ||
    req?.socket?.remoteAddress ||
    '127.0.0.1';

  if (rawIp.startsWith('::ffff:')) {
    rawIp = rawIp.slice(7);
  }

  const uaHeader = headers['user-agent'];
  const rawUa =
    (typeof meta?.userAgent === 'string' && meta.userAgent.trim()) ||
    (Array.isArray(uaHeader) ? uaHeader[0] : uaHeader) ||
    'unknown-ua';

  return {
    ip: rawIp.trim() || '127.0.0.1',
    userAgent: rawUa.trim().toLowerCase(),
    deviceId: typeof meta?.deviceId === 'string' ? meta.deviceId.trim().slice(0, 128) : '',
    hwSig: typeof meta?.hwSig === 'string' ? meta.hwSig.trim().slice(0, 256) : '',
  };
}

export function hashClientSignals(input: ClientSignalInput): ClientSignalHashes {
  const ip = (input.ip || '127.0.0.1').trim();
  const ua = (input.userAgent || 'unknown-ua').trim().toLowerCase();
  const hw = (input.hwSig || ua).trim();
  const devRaw = (input.deviceId || '').trim() || `${ip}|${ua}|${hw}`;

  const ipHash = sha256Hex(`ip:${ip}`);
  const uaHash = sha256Hex(`ua:${ua}`);
  const hwHash = sha256Hex(`hw:${hw}`);
  const deviceHash = sha256Hex(`dev:${devRaw}`);
  const identityHash = sha256Hex(`${ipHash}|${uaHash}|${deviceHash}`);

  return { ipHash, uaHash, deviceHash, hwHash, identityHash };
}

function getOrInitMemLatestSession(): SessionRecord {
  if (memSessions.length === 0) {
    memSessions.push({
      id: 'session-1',
      active: true,
      createdAt: Date.now(),
      endedAt: 0,
    });
  }
  return memSessions[memSessions.length - 1];
}

async function getOrInitLatestSession(): Promise<SessionRecord> {
  if (isSqlConfigured()) {
    try {
      await ensureSchema();
      const pool = createPool();
      if (pool) {
        const res = await pool.query(
          `SELECT id, active, created_at, ended_at FROM game_sessions ORDER BY created_at DESC LIMIT 1`
        );
        if (res.rows.length > 0) {
          const row = res.rows[0];
          return {
            id: String(row.id),
            active: Number(row.active) === 1,
            createdAt: Number(row.created_at) || Date.now(),
            endedAt: Number(row.ended_at) || 0,
          };
        }
        const now = Date.now();
        await pool.query(
          `INSERT INTO game_sessions (id, active, created_at, ended_at) VALUES ($1, 1, $2, 0) ON CONFLICT (id) DO NOTHING`,
          ['session-1', now]
        );
        return { id: 'session-1', active: true, createdAt: now, endedAt: 0 };
      }
    } catch (err) {
      console.warn('Session lookup SQL fallback:', err instanceof Error ? err.message : String(err));
    }
  }
  return getOrInitMemLatestSession();
}

async function findMatchingParticipants(
  sessionId: string,
  hashes: ClientSignalHashes
): Promise<ParticipantRecord[]> {
  if (isSqlConfigured()) {
    try {
      await ensureSchema();
      const pool = createPool();
      if (pool) {
        const res = await pool.query(
          `SELECT session_id, identity_hash, ip_hash, ua_hash, device_hash, hw_hash,
                  player_name, country, dead_until, respawn_message, banned, ban_reason, updated_at
           FROM session_participants
           WHERE session_id = $1
             AND (
               identity_hash = $2
               OR device_hash = $3
               OR (ip_hash = $4 AND ua_hash = $5)
               OR (ip_hash = $4 AND hw_hash = $6)
             )
           ORDER BY updated_at DESC`,
          [
            sessionId,
            hashes.identityHash,
            hashes.deviceHash,
            hashes.ipHash,
            hashes.uaHash,
            hashes.hwHash,
          ]
        );
        return res.rows.map((r) => ({
          sessionId: String(r.session_id),
          identityHash: String(r.identity_hash),
          ipHash: String(r.ip_hash),
          uaHash: String(r.ua_hash),
          deviceHash: String(r.device_hash),
          hwHash: String(r.hw_hash),
          playerName: String(r.player_name),
          country: normalizeCountry(r.country),
          deadUntil: Number(r.dead_until) || 0,
          respawnMessage: String(r.respawn_message || ''),
          banned: Number(r.banned) === 1,
          banReason: String(r.ban_reason || ''),
          updatedAt: Number(r.updated_at) || 0,
        }));
      }
    } catch (err) {
      console.warn('Participant query SQL fallback:', err instanceof Error ? err.message : String(err));
    }
  }

  return memParticipants
    .filter(
      (p) =>
        p.sessionId === sessionId &&
        (p.identityHash === hashes.identityHash ||
          p.deviceHash === hashes.deviceHash ||
          (p.ipHash === hashes.ipHash && p.uaHash === hashes.uaHash) ||
          (p.ipHash === hashes.ipHash && p.hwHash === hashes.hwHash))
    )
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

async function upsertParticipant(record: ParticipantRecord): Promise<void> {
  if (isSqlConfigured()) {
    try {
      await ensureSchema();
      const pool = createPool();
      if (pool) {
        await pool.query(
          `INSERT INTO session_participants (
             session_id, identity_hash, ip_hash, ua_hash, device_hash, hw_hash,
             player_name, country, dead_until, respawn_message, banned, ban_reason, updated_at
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
           ON CONFLICT (session_id, identity_hash) DO UPDATE SET
             ip_hash = EXCLUDED.ip_hash,
             ua_hash = EXCLUDED.ua_hash,
             device_hash = EXCLUDED.device_hash,
             hw_hash = EXCLUDED.hw_hash,
             player_name = EXCLUDED.player_name,
             country = EXCLUDED.country,
             dead_until = EXCLUDED.dead_until,
             respawn_message = EXCLUDED.respawn_message,
             banned = EXCLUDED.banned,
             ban_reason = EXCLUDED.ban_reason,
             updated_at = EXCLUDED.updated_at`,
          [
            record.sessionId,
            record.identityHash,
            record.ipHash,
            record.uaHash,
            record.deviceHash,
            record.hwHash,
            record.playerName,
            record.country,
            record.deadUntil,
            record.respawnMessage,
            record.banned ? 1 : 0,
            record.banReason,
            record.updatedAt,
          ]
        );
        return;
      }
    } catch (err) {
      console.warn('Participant upsert SQL fallback:', err instanceof Error ? err.message : String(err));
    }
  }

  const idx = memParticipants.findIndex(
    (p) => p.sessionId === record.sessionId && p.identityHash === record.identityHash
  );
  if (idx >= 0) {
    memParticipants[idx] = { ...record };
  } else {
    memParticipants.push({ ...record });
  }
}

async function banMatchingInSession(
  sessionId: string,
  hashes: ClientSignalHashes,
  banReason: string
): Promise<void> {
  if (isSqlConfigured()) {
    try {
      await ensureSchema();
      const pool = createPool();
      if (pool) {
        await pool.query(
          `UPDATE session_participants
           SET banned = 1, ban_reason = $1, updated_at = $2
           WHERE session_id = $3
             AND (
               identity_hash = $4
               OR device_hash = $5
               OR (ip_hash = $6 AND ua_hash = $7)
               OR (ip_hash = $6 AND hw_hash = $8)
             )`,
          [
            banReason,
            Date.now(),
            sessionId,
            hashes.identityHash,
            hashes.deviceHash,
            hashes.ipHash,
            hashes.uaHash,
            hashes.hwHash,
          ]
        );
        return;
      }
    } catch (err) {
      console.warn('Ban update SQL fallback:', err instanceof Error ? err.message : String(err));
    }
  }

  for (const p of memParticipants) {
    if (
      p.sessionId === sessionId &&
      (p.identityHash === hashes.identityHash ||
        p.deviceHash === hashes.deviceHash ||
        (p.ipHash === hashes.ipHash && p.uaHash === hashes.uaHash) ||
        (p.ipHash === hashes.ipHash && p.hwHash === hashes.hwHash))
    ) {
      p.banned = true;
      p.banReason = banReason;
      p.updatedAt = Date.now();
    }
  }
}

export async function getSessionStatus(
  signals: ClientSignalInput
): Promise<MatchSessionInfo> {
  const session = await getOrInitLatestSession();
  const hashes = hashClientSignals(signals);
  const matches = await findMatchingParticipants(session.id, hashes);
  const exact = matches.find((m) => m.identityHash === hashes.identityHash || m.deviceHash === hashes.deviceHash) || matches[0];
  const bannedRow = matches.find((m) => m.banned);
  const now = Date.now();
  const deadRow = matches.find((m) => m.deadUntil > now);

  return {
    sessionId: session.id,
    active: session.active,
    createdAt: session.createdAt,
    endedAt: session.endedAt,
    lockedCountry: exact ? exact.country : null,
    registeredName: exact ? exact.playerName : null,
    banned: Boolean(bannedRow),
    banReason: bannedRow ? bannedRow.banReason : '',
    deadUntil: deadRow ? deadRow.deadUntil : 0,
    respawnMessage: deadRow ? deadRow.respawnMessage : '',
  };
}

export interface RegisterSessionParams {
  name: string;
  country: CountryCode;
  isAdmin?: boolean;
  adminCode?: string;
  acceptedRules?: boolean;
  signals: ClientSignalInput;
}

export interface RegisterSessionResult {
  ok: boolean;
  statusCode: number;
  error?: string;
  isAdminVerified: boolean;
  resolvedName: string;
  session: MatchSessionInfo;
}

export async function registerForSession(
  params: RegisterSessionParams
): Promise<RegisterSessionResult> {
  const session = await getOrInitLatestSession();
  const hashes = hashClientSignals(params.signals);
  const isAdminVerified = Boolean(params.isAdmin && verifyAdminCode(params.adminCode));
  const country = normalizeCountry(params.country);
  const now = Date.now();

  if (isAdminVerified) {
    const resolvedName = (params.name || '').trim().slice(0, 20);
    return {
      ok: true,
      statusCode: 200,
      isAdminVerified: true,
      resolvedName,
      session: {
        sessionId: session.id,
        active: session.active,
        createdAt: session.createdAt,
        endedAt: session.endedAt,
        lockedCountry: null,
        registeredName: resolvedName || null,
        banned: false,
        banReason: '',
        deadUntil: 0,
        respawnMessage: '',
      },
    };
  }

  if (!session.active) {
    const status = await getSessionStatus(params.signals);
    return {
      ok: false,
      statusCode: 403,
      error: 'The game session has ended. Wait for Admin to create a new match session.',
      isAdminVerified: false,
      resolvedName: '',
      session: status,
    };
  }

  const rawName = (params.name || '').trim();
  if (!rawName) {
    const status = await getSessionStatus(params.signals);
    return {
      ok: false,
      statusCode: 400,
      error: 'Operative account name is required before deploying.',
      isAdminVerified: false,
      resolvedName: '',
      session: status,
    };
  }

  if (!params.acceptedRules) {
    const status = await getSessionStatus(params.signals);
    return {
      ok: false,
      statusCode: 400,
      error: "You must accept: \"you can't quit the game session until it ends, choosing your military force is only once per session game\"",
      isAdminVerified: false,
      resolvedName: '',
      session: status,
    };
  }

  const playerName = abbreviatePlayerName(rawName, false);
  const matches = await findMatchingParticipants(session.id, hashes);
  const existingBanned = matches.find((m) => m.banned);
  if (existingBanned) {
    return {
      ok: false,
      statusCode: 403,
      error: existingBanned.banReason || 'You are banned from this game session.',
      isAdminVerified: false,
      resolvedName: playerName,
      session: {
        sessionId: session.id,
        active: session.active,
        createdAt: session.createdAt,
        endedAt: session.endedAt,
        lockedCountry: existingBanned.country,
        registeredName: existingBanned.playerName,
        banned: true,
        banReason: existingBanned.banReason,
        deadUntil: existingBanned.deadUntil,
        respawnMessage: existingBanned.respawnMessage,
      },
    };
  }

  // Anti-alt check: if a participant matching IP+UA, IP+HW, or Device is currently waiting out death
  // and tries to create another account (different name, different military force, or fresh deviceId)
  const deadMatch = matches.find((m) => m.deadUntil > now);
  if (deadMatch) {
    const isAltAttempt =
      deadMatch.playerName !== playerName ||
      deadMatch.country !== country ||
      deadMatch.deviceHash !== hashes.deviceHash;
    if (isAltAttempt) {
      const banReason =
        'Banned for the current session: attempted to create a new account while waiting for respawn countdown or match end.';
      await banMatchingInSession(session.id, hashes, banReason);
      await upsertParticipant({
        sessionId: session.id,
        identityHash: hashes.identityHash,
        ipHash: hashes.ipHash,
        uaHash: hashes.uaHash,
        deviceHash: hashes.deviceHash,
        hwHash: hashes.hwHash,
        playerName,
        country,
        deadUntil: deadMatch.deadUntil,
        respawnMessage: deadMatch.respawnMessage,
        banned: true,
        banReason,
        updatedAt: now,
      });
      return {
        ok: false,
        statusCode: 403,
        error: banReason,
        isAdminVerified: false,
        resolvedName: playerName,
        session: {
          sessionId: session.id,
          active: session.active,
          createdAt: session.createdAt,
          endedAt: session.endedAt,
          lockedCountry: deadMatch.country,
          registeredName: deadMatch.playerName,
          banned: true,
          banReason,
          deadUntil: deadMatch.deadUntil,
          respawnMessage: deadMatch.respawnMessage,
        },
      };
    }
  }

  const exact =
    matches.find((m) => m.identityHash === hashes.identityHash || m.deviceHash === hashes.deviceHash) ||
    matches.find((m) => m.playerName === playerName);

  if (exact && exact.country !== country) {
    return {
      ok: false,
      statusCode: 403,
      error: `Military force is locked to ${exact.country.toUpperCase()} for this session ("choosing your military force is only once per session game").`,
      isAdminVerified: false,
      resolvedName: exact.playerName,
      session: {
        sessionId: session.id,
        active: session.active,
        createdAt: session.createdAt,
        endedAt: session.endedAt,
        lockedCountry: exact.country,
        registeredName: exact.playerName,
        banned: false,
        banReason: '',
        deadUntil: exact.deadUntil > now ? exact.deadUntil : 0,
        respawnMessage: exact.deadUntil > now ? exact.respawnMessage : '',
      },
    };
  }

  const record: ParticipantRecord = {
    sessionId: session.id,
    identityHash: exact?.identityHash || hashes.identityHash,
    ipHash: hashes.ipHash,
    uaHash: hashes.uaHash,
    deviceHash: exact?.deviceHash || hashes.deviceHash,
    hwHash: hashes.hwHash,
    playerName,
    country,
    deadUntil: exact && exact.deadUntil > now ? exact.deadUntil : 0,
    respawnMessage: exact && exact.deadUntil > now ? exact.respawnMessage : '',
    banned: false,
    banReason: '',
    updatedAt: now,
  };
  await upsertParticipant(record);

  return {
    ok: true,
    statusCode: 200,
    isAdminVerified: false,
    resolvedName: playerName,
    session: {
      sessionId: session.id,
      active: session.active,
      createdAt: session.createdAt,
      endedAt: session.endedAt,
      lockedCountry: record.country,
      registeredName: record.playerName,
      banned: false,
      banReason: '',
      deadUntil: record.deadUntil,
      respawnMessage: record.respawnMessage,
    },
  };
}

export async function markParticipantDead(
  signals: ClientSignalInput,
  respawnMs: number,
  respawnMessage: string,
  playerName?: string,
  country?: CountryCode
): Promise<number> {
  const session = await getOrInitLatestSession();
  const hashes = hashClientSignals(signals);
  const now = Date.now();
  const deadUntil = now + Math.max(1000, respawnMs);

  const matches = await findMatchingParticipants(session.id, hashes);
  const existing =
    matches.find((m) => m.identityHash === hashes.identityHash || m.deviceHash === hashes.deviceHash) ||
    matches[0];

  if (existing) {
    existing.deadUntil = deadUntil;
    existing.respawnMessage = respawnMessage;
    existing.updatedAt = now;
    await upsertParticipant(existing);
  } else if (playerName) {
    await upsertParticipant({
      sessionId: session.id,
      identityHash: hashes.identityHash,
      ipHash: hashes.ipHash,
      uaHash: hashes.uaHash,
      deviceHash: hashes.deviceHash,
      hwHash: hashes.hwHash,
      playerName: abbreviatePlayerName(playerName, false),
      country: country || 'usa',
      deadUntil,
      respawnMessage,
      banned: false,
      banReason: '',
      updatedAt: now,
    });
  }
  return deadUntil;
}

export async function adminCreateSession(): Promise<MatchSessionInfo> {
  const now = Date.now();
  const newId = `session-${now.toString(36)}`;

  if (isSqlConfigured()) {
    try {
      await ensureSchema();
      const pool = createPool();
      if (pool) {
        await pool.query(`UPDATE game_sessions SET active = 0, ended_at = $1 WHERE active = 1`, [now]);
        await pool.query(
          `INSERT INTO game_sessions (id, active, created_at, ended_at) VALUES ($1, 1, $2, 0)`,
          [newId, now]
        );
        return {
          sessionId: newId,
          active: true,
          createdAt: now,
          endedAt: 0,
          lockedCountry: null,
          registeredName: null,
          banned: false,
          banReason: '',
          deadUntil: 0,
          respawnMessage: '',
        };
      }
    } catch (err) {
      console.warn('adminCreateSession SQL fallback:', err instanceof Error ? err.message : String(err));
    }
  }

  for (const s of memSessions) {
    if (s.active) {
      s.active = false;
      s.endedAt = now;
    }
  }
  memSessions.push({ id: newId, active: true, createdAt: now, endedAt: 0 });
  return {
    sessionId: newId,
    active: true,
    createdAt: now,
    endedAt: 0,
    lockedCountry: null,
    registeredName: null,
    banned: false,
    banReason: '',
    deadUntil: 0,
    respawnMessage: '',
  };
}

export async function adminEndSession(): Promise<MatchSessionInfo> {
  const now = Date.now();
  const latest = await getOrInitLatestSession();

  if (isSqlConfigured()) {
    try {
      await ensureSchema();
      const pool = createPool();
      if (pool) {
        await pool.query(`UPDATE game_sessions SET active = 0, ended_at = $1 WHERE active = 1`, [now]);
        await pool.query(`DELETE FROM session_participants WHERE session_id = $1`, [latest.id]);
        return {
          sessionId: latest.id,
          active: false,
          createdAt: latest.createdAt,
          endedAt: now,
          lockedCountry: null,
          registeredName: null,
          banned: false,
          banReason: '',
          deadUntil: 0,
          respawnMessage: '',
        };
      }
    } catch (err) {
      console.warn('adminEndSession SQL fallback:', err instanceof Error ? err.message : String(err));
    }
  }

  for (const s of memSessions) {
    if (s.active) {
      s.active = false;
      s.endedAt = now;
    }
  }
  for (let i = memParticipants.length - 1; i >= 0; i--) {
    if (memParticipants[i].sessionId === latest.id) {
      memParticipants.splice(i, 1);
    }
  }
  return {
    sessionId: latest.id,
    active: false,
    createdAt: latest.createdAt,
    endedAt: now,
    lockedCountry: null,
    registeredName: null,
    banned: false,
    banReason: '',
    deadUntil: 0,
    respawnMessage: '',
  };
}

export function __resetMemorySessionsForTests(): void {
  memSessions.length = 0;
  memParticipants.length = 0;
}
