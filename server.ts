import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { ensureSchema, isSqlConfigured } from './src/db/index.ts';
import {
  clearHighScores,
  getOrCreateUser,
  getTopHighScores,
  recordMatchScore,
} from './src/db/users.ts';
import { verifyAdminCode } from './src/server/adminAuth.ts';
import { resetArenaStoreSession, syncArenaState } from './src/server/arenaStore.ts';
import { verifyBlackboxSecretKey } from './src/server/cipherSecrets.ts';
import {
  adminCreateSession,
  adminEndSession,
  extractSignalsFromRequest,
  getSessionStatus,
  markParticipantDead,
  registerForSession,
  type ClientSignalInput,
} from './src/server/sessionStore.ts';
import {
  applyArmorDamageSplit,
  applyPotatoHeal,
  applyWwiiiNuclearHit,
  ARMOR_MAX,
  canEatPotatoHeal,
  canUnlockWhitebox,
  canVehicleAerialRoll,
  canVehicleDeployFlares,
  CHINA_ROBOT_DOG_DAMAGE,
  CHINA_ROBOT_DOG_DURATION_MS,
  CHINA_ROBOT_DOG_MAX_HP,
  computeBlastFalloff,
  computeVehicleCrushDamage,
  computeVehicleWeaponDamage,
  computeWeaponDamage,
  COUNTRY_SPECIAL_COOLDOWN_MS,
  doesEntityTriggerMine,
  EVIL_EYES_COOLDOWN_MS,
  EVIL_EYES_FREEZE_MS,
  EVIL_EYES_RANGE,
  FLARE_COOLDOWN_MS,
  FLARE_DURATION_MS,
  getCountryRespawnSpec,
  getDefaultWeaponForCountry,
  isBomberVehicle,
  isHomingAaWeapon,
  isLethalHeadshotSniper,
  isPickupAllowedInWwiii,
  isWeaponAllowedForCountry,
  MINE_BLAST_RADIUS,
  normalizePeekStance,
  normalizeVehicleId,
  POTATO_EAT_COOLDOWN_MS,
  POTATO_HEAL_HP,
  RUSSIA_CRUISE_DAMAGE,
  RUSSIA_CRUISE_RADIUS,
  sanitizePeekStanceForWeapon,
  stepWwiiiRadiationTick,
  UK_FPV_BLAST_DAMAGE,
  UK_FPV_BLAST_RADIUS,
  UK_FPV_MAX_DURATION_MS,
  USA_F35_STRIKE_DAMAGE,
  USA_F35_STRIKE_RADIUS,
  USA_UAV_RADIUS,
  VEHICLES,
  WEAPONS,
  WWIII_NUKE_FLIGHT_MS,
  WWIII_NUKE_KILL_RADIUS,
  WWIII_RADIATION_INTERVAL_MS,
} from './src/game/rules.ts';
import { BLACKBOX_CHALLENGES } from './src/game/cipherChallenges.ts';
import {
  clampGroundToIslandShore,
  groundHeightAt,
  pickRandomSupplyNode,
  SPAWN_POINTS,
  SUPPLY_DROP_NODES,
  SUPPLY_STATIONS,
  WHITEBOX_POS,
  WORLD_AIRSPACE_RADIUS,
  WORLD_MAX_LAND_RADIUS,
} from './src/game/worldLayout.ts';
import type {
  CountryCode,
  ExplosionStyle,
  Gender,
  KillFeedItem,
  NetworkCompanion,
  NetworkFpvDrone,
  NetworkMine,
  NetworkPickup,
  NetworkPlayer,
  VehicleId,
  WeaponId,
  WwiiiState,
} from './src/game/types.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

// --- Authoritative Multiplayer Arena State (NO NPCs, Real Players Only) ---
const clients = new Map<string, { ws: WebSocket; player: NetworkPlayer; signals: ClientSignalInput }>();
const respawnTimers = new Map<string, ReturnType<typeof setTimeout>>();
const playerMinesLeft = new Map<string, number>();
const mines = new Map<string, NetworkMine>();
const pickups = new Map<string, NetworkPickup>();
const evilEyeCasts = new Map<string, { at: number; used: boolean }>();
const companions = new Map<string, NetworkCompanion>();
const fpvDrones = new Map<string, NetworkFpvDrone>();
const killFeed: KillFeedItem[] = [];

const vehicleRamCooldowns = new Map<string, number>();
const playerFlareCooldowns = new Map<string, number>();
const playerPotatoEatCooldowns = new Map<string, number>();

let matchWinner: {
  winnerId: string;
  winnerName: string;
  country: CountryCode;
  score: number;
  kills: number;
  timestamp: number;
} | null = null;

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

let wwiiiState: WwiiiState = createDefaultWwiiiState();
let wwiiiLaunchTimer: ReturnType<typeof setTimeout> | null = null;
let wwiiiGameoverTimer: ReturnType<typeof setTimeout> | null = null;

function resetWwiiiState() {
  if (wwiiiLaunchTimer) {
    clearTimeout(wwiiiLaunchTimer);
    wwiiiLaunchTimer = null;
  }
  if (wwiiiGameoverTimer) {
    clearTimeout(wwiiiGameoverTimer);
    wwiiiGameoverTimer = null;
  }
  wwiiiState = createDefaultWwiiiState();
}

function resetArenaMatchState(resetPlayers: boolean, emitMatchReset = true) {
  matchWinner = null;
  resetWwiiiState();
  for (const t of respawnTimers.values()) clearTimeout(t);
  respawnTimers.clear();
  mines.clear();
  evilEyeCasts.clear();
  companions.clear();
  fpvDrones.clear();
  vehicleRamCooldowns.clear();
  playerFlareCooldowns.clear();
  playerPotatoEatCooldowns.clear();
  resetPickups();

  if (resetPlayers) {
    for (const { ws: cws, player: cp } of clients.values()) {
      const spawn = getSpawnPosition(cp.vehicleId);
      cp.x = spawn.x;
      cp.y = spawn.y;
      cp.z = spawn.z;
      cp.yaw = spawn.yaw;
      cp.vx = 0;
      cp.vy = 0;
      cp.vz = 0;
      cp.turretYaw = 0;
      cp.hp = cp.maxHp;
      cp.armor = 0;
      cp.alive = true;
      cp.respawnAt = 0;
      cp.cardsCollected = [];
      cp.score = 0;
      cp.kills = 0;
      cp.frozenUntil = 0;
      cp.flaresUntil = 0;
      cp.evilEyeReadyAt = 0;
      cp.specialReadyAt = 0;
      cp.inFpvDrone = false;
      cp.inRobotDog = false;
      playerMinesLeft.set(cp.id, 1);
      if (emitMatchReset) {
        sendTo(cws, {
          type: 'match_reset',
          x: spawn.x,
          y: spawn.y,
          z: spawn.z,
          yaw: spawn.yaw,
          hp: cp.hp,
          armor: 0,
          wwiiiState,
        });
      }
    }
  }
}

function getOccupiedSupplyNodes(excludeId?: string): Array<{ x: number; z: number }> {
  const occupied: Array<{ x: number; z: number }> = [];
  for (const p of pickups.values()) {
    if (p.id !== excludeId && p.type !== 'campfire' && p.active) {
      occupied.push({ x: p.x, z: p.z });
    }
  }
  return occupied;
}

function resetPickups() {
  pickups.clear();
  for (const s of SUPPLY_STATIONS) {
    pickups.set(s.id, {
      id: s.id,
      type: s.type,
      x: s.x,
      y: groundHeightAt(s.x, s.z),
      z: s.z,
      active: true,
      respawnAt: 0,
    });
  }
  // Shuffle drop nodes and scatter 16 Ammo (Bullets+Mines), Armor, and Medkit packages across the map
  const shuffled = [...SUPPLY_DROP_NODES].sort(() => Math.random() - 0.5);
  const packageTypes: Array<NetworkPickup['type']> = [
    'ammo',
    'ammo',
    'ammo',
    'ammo',
    'ammo',
    'ammo',
    'ammo',
    'armor',
    'armor',
    'armor',
    'armor',
    'armor',
    'armor',
    'medkit',
    'medkit',
    'medkit',
  ];
  packageTypes.forEach((pType, idx) => {
    const node = shuffled[idx % shuffled.length];
    const pid = `pkg_${idx + 1}`;
    pickups.set(pid, {
      id: pid,
      type: pType,
      x: node.x,
      y: groundHeightAt(node.x, node.z),
      z: node.z,
      active: true,
      respawnAt: 0,
    });
  });
}
resetPickups();

function grantPickupToPlayer(
  ws: WebSocket,
  player: NetworkPlayer,
  pickup: NetworkPickup
): boolean {
  if (!pickup.active || player.vehicleId !== 'none') return false;
  if (wwiiiState.active && !isPickupAllowedInWwiii(pickup.type)) return false;
  const maxArmor = player.maxArmor || ARMOR_MAX;
  let refillAll = false;
  if (pickup.type === 'armor') {
    player.armor = maxArmor;
  } else if (pickup.type === 'ammo') {
    refillAll = true;
  } else if (pickup.type === 'medkit') {
    player.hp = Math.min(player.maxHp, player.hp + 50);
  } else {
    return false;
  }

  pickup.active = false;
  pickup.respawnAt = Date.now() + 12000 + Math.floor(Math.random() * 8000);

  sendTo(ws, {
    type: 'supply_collected',
    supplyType: pickup.type,
    hp: player.hp,
    armor: player.armor,
    refillAll,
  });
  return true;
}

function pushFeed(text: string, accent: KillFeedItem['accent']) {
  killFeed.unshift({
    id: crypto.randomUUID(),
    text,
    timestamp: Date.now(),
    accent,
  });
  if (killFeed.length > 8) killFeed.length = 8;
}

function getSpawnPosition(vehicleId: VehicleId) {
  const sp = SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)];
  const jitterX = (Math.random() - 0.5) * 6;
  const jitterZ = (Math.random() - 0.5) * 6;
  const x = sp.x + jitterX;
  const z = sp.z + jitterZ;
  const v = VEHICLES[vehicleId] || VEHICLES.none;
  const y =
    v.minAltitude > 0
      ? groundHeightAt(x, z) + Math.max(v.minAltitude + 8, 16)
      : groundHeightAt(x, z);
  return { x, y, z, yaw: sp.yaw };
}

function broadcast(payload: unknown) {
  const raw = JSON.stringify(payload);
  for (const { ws } of clients.values()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(raw);
    }
  }
}

function sendTo(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function buildStateSnapshot() {
  const playerList: NetworkPlayer[] = [];
  for (const { player } of clients.values()) {
    playerList.push(player);
  }
  return {
    type: 'state',
    players: playerList,
    mines: Array.from(mines.values()),
    pickups: Array.from(pickups.values()),
    companions: Array.from(companions.values()),
    fpvDrones: Array.from(fpvDrones.values()),
    killFeed,
    matchWinner,
    wwiiiState,
  };
}

function finalizeWwiiiGameover() {
  if (!wwiiiState.active || wwiiiState.gameoverReason === 'wwiii') return;
  wwiiiState.gameoverReason = 'wwiii';
  const playerList: NetworkPlayer[] = [];
  for (const { player } of clients.values()) {
    playerList.push(player);
  }
  pushFeed('WWIII NUCLEAR ANNIHILATION — All operatives perished. Session ended.', 'victory');
  broadcast({
    type: 'wwiii_gameover',
    players: playerList,
    wwiiiState,
  });
  broadcast(buildStateSnapshot());
}

function checkWwiiiMatchEnd(delayIfImmediateMs = 0) {
  if (!wwiiiState.active || wwiiiState.gameoverReason === 'wwiii' || clients.size === 0) return;
  let aliveCount = 0;
  for (const { player } of clients.values()) {
    if (player.alive) aliveCount += 1;
  }
  if (aliveCount === 0) {
    if (delayIfImmediateMs > 0) {
      if (!wwiiiGameoverTimer) {
        wwiiiGameoverTimer = setTimeout(() => {
          wwiiiGameoverTimer = null;
          finalizeWwiiiGameover();
        }, delayIfImmediateMs);
      }
    } else {
      finalizeWwiiiGameover();
    }
  }
}

function detonateWwiiiNuke(launcher: NetworkPlayer | null, tx: number, ty: number, tz: number) {
  wwiiiLaunchTimer = null;
  const now = Date.now();
  wwiiiState = {
    ...wwiiiState,
    active: true,
    launching: false,
    impactX: tx,
    impactY: ty,
    impactZ: tz,
    detonatedAt: now,
  };

  // Clear all active respawn timers (no respawn allowed once WWIII hits)
  for (const t of respawnTimers.values()) clearTimeout(t);
  respawnTimers.clear();

  // Dismiss all healing / armor / campfire pickups; only ammo remains
  for (const pickup of pickups.values()) {
    if (!isPickupAllowedInWwiii(pickup.type)) {
      pickup.active = false;
      pickup.respawnAt = 0;
    }
  }

  for (const { ws: cws, player: p } of clients.values()) {
    p.respawnAt = 0;
    if (!p.alive) continue;
    const dist = Math.hypot(p.x - tx, p.z - tz);
    const outcome = applyWwiiiNuclearHit(p.hp, p.armor || 0, dist, WWIII_NUKE_KILL_RADIUS);
    p.hp = outcome.nextHp;
    p.armor = outcome.nextArmor;

    if (outcome.killedImmediately) {
      p.alive = false;
      if (p.inFpvDrone) {
        p.inFpvDrone = false;
        fpvDrones.delete(p.id);
        sendTo(cws, { type: 'fpv_ended', reason: 'eliminated' });
      }
      if (p.inRobotDog) {
        p.inRobotDog = false;
        for (const [cid, comp] of companions.entries()) {
          if (comp.ownerId === p.id) companions.delete(cid);
        }
        sendTo(cws, { type: 'dog_ended', reason: 'eliminated' });
      }
      if (launcher && launcher.id !== p.id) {
        launcher.kills += 1;
        launcher.score += p.vehicleId !== 'none' ? 350 : 100;
      }
      pushFeed(`${p.name || 'Operative'} was vaporized by Nuclear ICBM`, 'victory');
      sendTo(cws, {
        type: 'damaged',
        amount: p.maxHp,
        armorAbsorbed: 0,
        hp: 0,
        armor: 0,
        fromId: launcher?.id || null,
      });
      broadcast({
        type: 'player_eliminated',
        targetId: p.id,
        attackerId: launcher?.id || null,
        x: p.x,
        y: p.y,
        z: p.z,
        wasVehicle: p.vehicleId !== 'none',
        respawnAt: 0,
        respawnSec: 0,
        respawnMessage: 'WWIII Nuclear Fallout — No Respawn',
      });
    } else {
      sendTo(cws, {
        type: 'damaged',
        amount: Math.max(1, Math.round(p.maxHp * 0.5)),
        armorAbsorbed: 0,
        hp: p.hp,
        armor: p.armor,
        fromId: launcher?.id || null,
      });
    }
  }

  for (const [cid, comp] of companions.entries()) {
    const dist = Math.hypot(comp.x - tx, comp.z - tz);
    if (dist <= WWIII_NUKE_KILL_RADIUS) {
      companions.delete(cid);
      const ownerEntry = clients.get(comp.ownerId);
      if (ownerEntry) {
        ownerEntry.player.inRobotDog = false;
        sendTo(ownerEntry.ws, { type: 'dog_ended', reason: 'destroyed' });
      }
    }
  }
  detonateMinesInBlast(launcher, tx, ty, tz, WWIII_NUKE_KILL_RADIUS, 1);

  pushFeed('WWIII DECLARED — Blackbox Mission Dismissed · Radiation Active!', 'victory');
  broadcast({
    type: 'nuclear_detonated',
    x: tx,
    y: ty,
    z: tz,
    killRadius: WWIII_NUKE_KILL_RADIUS,
    detonatedAt: now,
    wwiiiState,
  });
  broadcast(buildStateSnapshot());
  checkWwiiiMatchEnd(4600);
}

function applyAreaBlast(
  attacker: NetworkPlayer | null,
  ex: number,
  ey: number,
  ez: number,
  radius: number,
  baseDamage: number,
  reasonLabel: string,
  allowSelfDamage = false,
  explosionStyle: ExplosionStyle = 'standard'
) {
  broadcast({ type: 'explosion', x: ex, y: ey, z: ez, radius, style: explosionStyle });
  for (const { player: other } of clients.values()) {
    if (!other.alive) continue;
    if (!allowSelfDamage && attacker && other.id === attacker.id) continue;
    const dist = Math.hypot(other.x - ex, other.y - ey, other.z - ez);
    if (dist <= radius) {
      const falloff = computeBlastFalloff(dist, radius);
      const dmg = Math.round(baseDamage * falloff);
      applyDamageToPlayer(attacker, other, dmg, reasonLabel);
    }
  }
  for (const [cid, comp] of companions.entries()) {
    if (attacker && comp.ownerId === attacker.id) continue;
    const dist = Math.hypot(comp.x - ex, comp.y - ey, comp.z - ez);
    if (dist <= radius) {
      const falloff = computeBlastFalloff(dist, radius);
      comp.hp = Math.max(0, comp.hp - Math.round(baseDamage * falloff));
      if (comp.hp <= 0) {
        companions.delete(cid);
        const ownerEntry = clients.get(comp.ownerId);
        if (ownerEntry) {
          ownerEntry.player.inRobotDog = false;
          sendTo(ownerEntry.ws, { type: 'dog_ended', reason: 'destroyed' });
        }
        broadcast({ type: 'explosion', x: comp.x, y: comp.y + 0.6, z: comp.z, radius: 3.5, style: 'standard' });
      }
    }
  }
  for (const [ownerId, dr] of fpvDrones.entries()) {
    if (attacker && ownerId === attacker.id) continue;
    const dist = Math.hypot(dr.x - ex, dr.y - ey, dr.z - ez);
    if (dist <= Math.max(radius, 5.5)) {
      fpvDrones.delete(ownerId);
      const ownerEntry = clients.get(ownerId);
      if (ownerEntry) {
        ownerEntry.player.inFpvDrone = false;
        sendTo(ownerEntry.ws, { type: 'fpv_ended', reason: 'destroyed' });
      }
      broadcast({ type: 'explosion', x: dr.x, y: dr.y, z: dr.z, radius: 4.5, style: 'standard' });
    }
  }
  detonateMinesInBlast(attacker, ex, ey, ez, radius, 1);
}

function detonateMinesInBlast(
  attacker: NetworkPlayer | null,
  ex: number,
  ey: number,
  ez: number,
  radius: number,
  depth: number
) {
  if (depth > 3) return;
  const triggered: NetworkMine[] = [];
  for (const [mineId, mine] of mines.entries()) {
    if (Math.hypot(mine.x - ex, mine.y - ey, mine.z - ez) <= radius) {
      mines.delete(mineId);
      triggered.push(mine);
    }
  }
  for (const mine of triggered) {
    const owner = attacker || clients.get(mine.ownerId)?.player || null;
    broadcast({ type: 'explosion', x: mine.x, y: mine.y + 0.35, z: mine.z, radius: MINE_BLAST_RADIUS, style: 'standard' });
    for (const { player: other } of clients.values()) {
      if (!other.alive) continue;
      const dist = Math.hypot(other.x - mine.x, other.y - mine.y, other.z - mine.z);
      if (dist <= MINE_BLAST_RADIUS) {
        const falloff = computeBlastFalloff(dist, MINE_BLAST_RADIUS);
        const dmg = Math.round(computeWeaponDamage('mine', other.vehicleId, 0) * falloff);
        applyDamageToPlayer(owner, other, dmg, 'Proximity Mine');
      }
    }
    detonateMinesInBlast(owner, mine.x, mine.y, mine.z, MINE_BLAST_RADIUS, depth + 1);
  }
}

function applyDamageToPlayer(
  attacker: NetworkPlayer | null,
  target: NetworkPlayer,
  amount: number,
  reasonLabel: string,
  bypassArmor = false
) {
  if (!target.alive || amount <= 0) return;
  const split = applyArmorDamageSplit(
    target.hp,
    target.armor || 0,
    amount,
    target.vehicleId !== 'none',
    bypassArmor
  );
  target.hp = split.nextHp;
  target.armor = split.nextArmor;

  const targetEntry = clients.get(target.id);
  if (targetEntry) {
    sendTo(targetEntry.ws, {
      type: 'damaged',
      amount: split.hpDamage,
      armorAbsorbed: split.armorAbsorbed,
      hp: target.hp,
      armor: target.armor,
      fromId: attacker?.id || null,
    });
  }

  if (target.hp <= 0) {
    target.alive = false;
    if (target.inFpvDrone) {
      target.inFpvDrone = false;
      fpvDrones.delete(target.id);
      if (targetEntry) {
        sendTo(targetEntry.ws, { type: 'fpv_ended', reason: 'eliminated' });
      }
    }
    if (target.inRobotDog) {
      target.inRobotDog = false;
      for (const [cid, comp] of companions.entries()) {
        if (comp.ownerId === target.id) companions.delete(cid);
      }
      if (targetEntry) {
        sendTo(targetEntry.ws, { type: 'dog_ended', reason: 'eliminated' });
      }
    }

    const isVehicle = target.vehicleId !== 'none';
    const targetName = target.name || (isVehicle ? VEHICLES[target.vehicleId].name : 'Unknown');
    if (attacker && attacker.id !== target.id) {
      attacker.kills += 1;
      attacker.score += isVehicle ? 350 : 100;
      pushFeed(
        `${attacker.name || 'Operative'} ${isVehicle ? 'destroyed' : 'eliminated'} ${targetName} (${reasonLabel})`,
        isVehicle ? 'vehicle' : 'kill'
      );
    } else {
      pushFeed(`${targetName} was eliminated (${reasonLabel})`, 'kill');
    }

    const respawnSpec = getCountryRespawnSpec(target.country);
    const blockRespawn = wwiiiState.active;
    const respawnAt = blockRespawn ? 0 : Date.now() + respawnSpec.ms;
    target.respawnAt = respawnAt;

    if (targetEntry && !target.isAdmin && !blockRespawn) {
      markParticipantDead(
        targetEntry.signals,
        respawnSpec.ms,
        respawnSpec.message,
        target.name,
        target.country
      ).catch(() => {});
    }

    broadcast({
      type: 'player_eliminated',
      targetId: target.id,
      attackerId: attacker?.id || null,
      x: target.x,
      y: target.y,
      z: target.z,
      wasVehicle: isVehicle,
      respawnAt,
      respawnSec: blockRespawn ? 0 : respawnSpec.seconds,
      respawnMessage: blockRespawn
        ? 'WWIII Nuclear Fallout — No Respawn Allowed'
        : respawnSpec.message,
    });
    broadcast(buildStateSnapshot());

    const existingTimer = respawnTimers.get(target.id);
    if (existingTimer) clearTimeout(existingTimer);
    if (blockRespawn) {
      respawnTimers.delete(target.id);
      checkWwiiiMatchEnd(1200);
      return;
    }

    const timer = setTimeout(() => {
      respawnTimers.delete(target.id);
      if (wwiiiState.active) return;
      const entry = clients.get(target.id);
      if (!entry) return;
      const spawn = getSpawnPosition(entry.player.vehicleId);
      entry.player.x = spawn.x;
      entry.player.y = spawn.y;
      entry.player.z = spawn.z;
      entry.player.vx = 0;
      entry.player.vy = 0;
      entry.player.vz = 0;
      entry.player.bankRoll = 0;
      entry.player.turretYaw = 0;
      entry.player.yaw = spawn.yaw;
      entry.player.pitch = 0;
      entry.player.hp = entry.player.maxHp;
      entry.player.armor = 0;
      entry.player.alive = true;
      entry.player.frozenUntil = 0;
      entry.player.respawnAt = 0;
      playerMinesLeft.set(target.id, 1);
      sendTo(entry.ws, {
        type: 'respawn',
        x: spawn.x,
        y: spawn.y,
        z: spawn.z,
        yaw: spawn.yaw,
        hp: entry.player.hp,
        armor: 0,
      });
      broadcast(buildStateSnapshot());
    }, respawnSpec.ms);
    respawnTimers.set(target.id, timer);
  }
}

async function startServer() {
  ensureSchema().catch((err) => {
    console.warn('Supabase schema initialization deferred:', err);
  });
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  app.set('trust proxy', true);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, database: isSqlConfigured() ? 'supabase' : 'memory-fallback' });
  });

  // --- REST API Endpoints ---
  app.post('/api/admin/verify', (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    if (verifyAdminCode(code)) {
      return res.json({ valid: true });
    }
    return res.status(403).json({ valid: false, error: 'Invalid Admin access code.' });
  });

  app.post('/api/session/status', async (req, res) => {
    try {
      const signals = extractSignalsFromRequest(req, {
        deviceId: typeof req.body?.deviceId === 'string' ? req.body.deviceId : '',
        hwSig: typeof req.body?.hwSig === 'string' ? req.body.hwSig : '',
      });
      const session = await getSessionStatus(signals);
      res.json({ ok: true, session });
    } catch (error) {
      console.error('Session status error:', error);
      res.status(500).json({ ok: false, error: 'Unable to check match session.' });
    }
  });

  app.get('/api/session/status', async (req, res) => {
    try {
      const signals = extractSignalsFromRequest(req, {
        deviceId: typeof req.query?.deviceId === 'string' ? req.query.deviceId : '',
        hwSig: typeof req.query?.hwSig === 'string' ? req.query.hwSig : '',
      });
      const session = await getSessionStatus(signals);
      res.json({ ok: true, session });
    } catch (error) {
      console.error('Session status error:', error);
      res.status(500).json({ ok: false, error: 'Unable to check match session.' });
    }
  });

  app.post('/api/session/register', async (req, res) => {
    try {
      const signals = extractSignalsFromRequest(req, {
        deviceId: typeof req.body?.deviceId === 'string' ? req.body.deviceId : '',
        hwSig: typeof req.body?.hwSig === 'string' ? req.body.hwSig : '',
      });
      const result = await registerForSession({
        name: typeof req.body?.name === 'string' ? req.body.name : '',
        country: (typeof req.body?.country === 'string' ? req.body.country : 'usa') as CountryCode,
        isAdmin: Boolean(req.body?.isAdmin),
        adminCode: typeof req.body?.adminCode === 'string' ? req.body.adminCode : '',
        acceptedRules: Boolean(req.body?.acceptedRules),
        signals,
      });
      res.status(result.statusCode).json({
        ok: result.ok,
        error: result.error,
        isAdminVerified: result.isAdminVerified,
        resolvedName: result.resolvedName,
        session: result.session,
      });
    } catch (error) {
      console.error('Session register error:', error);
      res.status(500).json({ ok: false, error: 'Unable to register operative session.' });
    }
  });

  app.post('/api/admin/session', async (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    if (!verifyAdminCode(code)) {
      return res.status(403).json({ ok: false, error: 'Invalid Admin access code.' });
    }
    try {
      const action = req.body?.action === 'end' ? 'end' : 'start';
      const session = action === 'end' ? await adminEndSession() : await adminCreateSession();
      killFeed.length = 0;
      resetArenaMatchState(true, action === 'start');
      await resetArenaStoreSession(true);
      if (action === 'end') {
        pushFeed('Admin ended the current game session!', 'victory');
      } else {
        pushFeed('Admin started a fresh match session!', 'card');
      }
      broadcast({ type: 'session_updated', action, session, wwiiiState });
      broadcast(buildStateSnapshot());
      await syncArenaState({
        events: [
          {
            id: `admin_sess_${action}_${Date.now()}`,
            kind: 'admin_session',
            senderId: 'admin',
            payload: { action, sessionId: session.sessionId },
          },
        ],
      });
      res.json({ ok: true, session, wwiiiState });
    } catch (error) {
      console.error('Admin session control error:', error);
      res.status(500).json({ ok: false, error: 'Unable to update match session.' });
    }
  });

  app.post('/api/blackbox/verify', (req, res) => {
    const boxId = Number(req.body?.boxId);
    const key = typeof req.body?.key === 'string' ? req.body.key : '';
    if (!Number.isInteger(boxId) || boxId < 1 || boxId > 20) {
      return res.status(400).json({ valid: false, error: 'Invalid Blackbox ID.' });
    }
    const valid = verifyBlackboxSecretKey(boxId, key);
    return res.json({ valid, boxId });
  });

  app.post('/api/admin/reset-highscores', async (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    if (!verifyAdminCode(code)) {
      return res.status(403).json({ ok: false, error: 'Invalid Admin access code.' });
    }
    try {
      await clearHighScores();
      pushFeed('Admin reset the Hall of Operatives records', 'card');
      broadcast({ type: 'highscores_reset' });
      return res.json({ ok: true });
    } catch (error) {
      console.error('Error resetting Hall of Operatives:', error);
      return res.status(500).json({ ok: false, error: 'Unable to reset database.' });
    }
  });

  app.get('/api/highscores', async (_req, res) => {
    try {
      const scores = await getTopHighScores(15);
      res.json({ scores });
    } catch (error) {
      console.error('Error loading high scores:', error);
      res.status(500).json({ error: 'Unable to load high scores.' });
    }
  });

  app.get('/api/user/profile', async (req, res) => {
    try {
      const rawDeviceId = typeof req.query?.deviceId === 'string' ? req.query.deviceId.trim() : '';
      if (!rawDeviceId) {
        return res.status(400).json({ error: 'Missing operative deviceId.' });
      }
      const user = await getOrCreateUser(`op_${rawDeviceId.slice(0, 64)}`, '');
      res.json({ profile: user });
    } catch (error) {
      console.error('Failed to fetch user profile:', error);
      res.status(500).json({ error: 'Failed to load operative profile.' });
    }
  });

  app.post('/api/user/profile', async (req, res) => {
    try {
      const rawDeviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : '';
      if (!rawDeviceId) {
        return res.status(400).json({ error: 'Missing operative deviceId.' });
      }
      const rawName = typeof req.body?.displayName === 'string' ? req.body.displayName : 'Operative';
      const gender = req.body?.gender === 'female' ? 'female' : 'male';
      const country = typeof req.body?.country === 'string' ? req.body.country : 'usa';
      const user = await getOrCreateUser(`op_${rawDeviceId.slice(0, 64)}`, '', rawName, gender, country);
      res.json({ profile: user });
    } catch (error) {
      console.error('Failed to update user profile:', error);
      res.status(500).json({ error: 'Failed to save operative profile.' });
    }
  });

  app.post('/api/scores', async (req, res) => {
    try {
      const rawDeviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : '';
      const uid = rawDeviceId ? `op_${rawDeviceId.slice(0, 64)}` : null;
      const playerName = typeof req.body?.playerName === 'string' ? req.body.playerName : 'Operative';
      const country = typeof req.body?.country === 'string' ? req.body.country : 'usa';
      const score = Number(req.body?.score) || 0;
      const kills = Number(req.body?.kills) || 0;
      const cardsCollected = Number(req.body?.cardsCollected) || 0;
      const isWinner = Boolean(req.body?.isWinner);

      const saved = await recordMatchScore({
        uid,
        email: '',
        playerName,
        country,
        score,
        kills,
        cardsCollected,
        isWinner,
      });
      res.json({ saved });
    } catch (error) {
      console.error('Failed to save match score:', error);
      res.status(500).json({ error: 'Failed to save score.' });
    }
  });

  app.post('/api/arena', async (req, res) => {
    try {
      const signals = extractSignalsFromRequest(req, {
        deviceId: typeof req.body?.deviceId === 'string' ? req.body.deviceId : '',
        hwSig: typeof req.body?.hwSig === 'string' ? req.body.hwSig : '',
      });
      if (req.body?.deadReport && typeof req.body.deadReport === 'object') {
        const dr = req.body.deadReport as Record<string, unknown>;
        if (!req.body?.player?.isAdmin) {
          await markParticipantDead(
            signals,
            Math.max(1000, Number(dr.respawnMs) || 60000),
            typeof dr.respawnMessage === 'string' ? dr.respawnMessage : '',
            typeof dr.playerName === 'string' ? dr.playerName : req.body?.player?.name,
            req.body?.player?.country
          );
        }
      }
      const [result, session] = await Promise.all([
        syncArenaState({
          player: req.body?.player ?? null,
          companion: req.body?.companion ?? null,
          since: typeof req.body?.since === 'number' ? req.body.since : undefined,
          events: Array.isArray(req.body?.events) ? req.body.events : undefined,
        }),
        getSessionStatus(signals),
      ]);
      res.json({ ok: true, ...result, session });
    } catch (error) {
      console.warn('Arena sync error:', error);
      res.json({ ok: true, serverTime: Date.now(), players: [], companions: [], events: [] });
    }
  });

  const server = http.createServer(app);

  // --- WebSocket Server for Real-Time Multiplayer ---
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const id = crypto.randomUUID();
    const baseSignals = extractSignalsFromRequest(req);
    let registered = false;

    ws.on('message', async (data) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        sendTo(ws, { type: 'pong', t: msg.t });
        return;
      }

      if (msg.type === 'join') {
        const requestedAdmin = Boolean(msg.isAdmin);
        const adminCode = typeof msg.adminCode === 'string' ? msg.adminCode : '';
        const gender: Gender = msg.gender === 'female' ? 'female' : 'male';
        const validCountries: CountryCode[] = ['usa', 'russia', 'china', 'algeria', 'uk'];
        const country: CountryCode = validCountries.includes(msg.country as CountryCode)
          ? (msg.country as CountryCode)
          : 'usa';

        const joinSignals: ClientSignalInput = {
          ip: baseSignals.ip,
          userAgent: baseSignals.userAgent,
          deviceId: typeof msg.deviceId === 'string' ? msg.deviceId : '',
          hwSig: typeof msg.hwSig === 'string' ? msg.hwSig : '',
        };

        const rawName = typeof msg.name === 'string' ? msg.name : '';
        const reg = await registerForSession({
          name: rawName,
          country,
          isAdmin: requestedAdmin,
          adminCode,
          acceptedRules: Boolean(msg.acceptedRules),
          signals: joinSignals,
        });

        if (!reg.ok) {
          sendTo(ws, {
            type: 'join_rejected',
            error: reg.error || 'Deployment rejected by session security.',
            session: reg.session,
          });
          return;
        }

        const isAdmin = reg.isAdminVerified;
        let vehicleId: VehicleId = 'none';
        if (isAdmin && typeof msg.vehicleId === 'string') {
          vehicleId = normalizeVehicleId(msg.vehicleId);
        }

        const name = reg.resolvedName;
        const spawn = getSpawnPosition(vehicleId);
        const vSpec = VEHICLES[vehicleId];

        const player: NetworkPlayer = {
          id,
          name,
          gender,
          country,
          isAdmin,
          vehicleId,
          x: spawn.x,
          y: spawn.y,
          z: spawn.z,
          vx: 0,
          vy: 0,
          vz: 0,
          yaw: spawn.yaw,
          pitch: 0,
          bankRoll: 0,
          turretYaw: 0,
          hp: vSpec.maxHp,
          maxHp: vSpec.maxHp,
          armor: 0,
          maxArmor: ARMOR_MAX,
          alive: true,
          weaponId: getDefaultWeaponForCountry(country),
          score: 0,
          kills: 0,
          cardsCollected: [],
          frozenUntil: 0,
          evilEyeReadyAt: 0,
          specialReadyAt: 0,
          respawnAt: 0,
          inFpvDrone: false,
          inRobotDog: false,
        };

        clients.set(id, { ws, player, signals: joinSignals });
        playerMinesLeft.set(id, 1);
        registered = true;

        sendTo(ws, {
          type: 'joined',
          id,
          player,
          session: reg.session,
          state: buildStateSnapshot(),
        });
        pushFeed(
          `${name || (isAdmin ? 'Classified Unit' : 'Operative')} deployed to forest`,
          'card'
        );
        broadcast(buildStateSnapshot());
        return;
      }

      const entry = clients.get(id);
      if (!registered || !entry) return;
      const player = entry.player;

      if (msg.type === 'admin_reconfigure' && player.isAdmin) {
        const rawName = typeof msg.name === 'string' ? msg.name : '';
        player.name = rawName.trim().slice(0, 20);
        if (typeof msg.vehicleId === 'string') {
          player.vehicleId = normalizeVehicleId(msg.vehicleId);
          const vSpec = VEHICLES[player.vehicleId];
          player.maxHp = vSpec.maxHp;
          player.hp = vSpec.maxHp;
          const spawn = getSpawnPosition(player.vehicleId);
          player.x = spawn.x;
          player.y = spawn.y;
          player.z = spawn.z;
          player.vx = 0;
          player.vy = 0;
          player.vz = 0;
          player.bankRoll = 0;
          player.turretYaw = 0;
          sendTo(ws, {
            type: 'respawn',
            x: spawn.x,
            y: spawn.y,
            z: spawn.z,
            yaw: spawn.yaw,
            hp: player.hp,
          });
        }
        return;
      }

      const isFrozen = Date.now() < (player.frozenUntil || 0);

      if (msg.type === 'move' && player.alive) {
        if (isFrozen) return;
        const rawX = typeof msg.x === 'number' && Number.isFinite(msg.x) ? msg.x : player.x;
        const rawZ = typeof msg.z === 'number' && Number.isFinite(msg.z) ? msg.z : player.z;
        const isGroundEntity =
          player.vehicleId === 'none' ||
          player.vehicleId === 't90' ||
          player.vehicleId === 'nuclear_truck' ||
          player.vehicleId === 'gendarmerie_4x4' ||
          player.vehicleId === 'kamikaze_car';
        if (isGroundEntity) {
          const shoreSafe = clampGroundToIslandShore(rawX, rawZ, 0.55);
          player.x = shoreSafe.x;
          player.z = shoreSafe.z;
        } else {
          player.x = Math.max(-WORLD_AIRSPACE_RADIUS, Math.min(WORLD_AIRSPACE_RADIUS, rawX));
          player.z = Math.max(-WORLD_AIRSPACE_RADIUS, Math.min(WORLD_AIRSPACE_RADIUS, rawZ));
        }
        if (typeof msg.y === 'number' && Number.isFinite(msg.y)) {
          player.y = Math.max(-5, Math.min(125, msg.y));
        }
        if (typeof msg.vx === 'number' && Number.isFinite(msg.vx)) player.vx = msg.vx;
        if (typeof msg.vy === 'number' && Number.isFinite(msg.vy)) player.vy = msg.vy;
        if (typeof msg.vz === 'number' && Number.isFinite(msg.vz)) player.vz = msg.vz;
        if (typeof msg.bankRoll === 'number' && Number.isFinite(msg.bankRoll)) player.bankRoll = msg.bankRoll;
        if (typeof msg.turretYaw === 'number' && Number.isFinite(msg.turretYaw)) {
          player.turretYaw = msg.turretYaw;
        } else if (player.vehicleId !== 't90') {
          player.turretYaw = 0;
        }
        if (typeof msg.yaw === 'number' && Number.isFinite(msg.yaw)) player.yaw = msg.yaw;
        if (typeof msg.pitch === 'number' && Number.isFinite(msg.pitch)) player.pitch = msg.pitch;
        if (typeof msg.weaponId === 'string' && msg.weaponId in WEAPONS) {
          const requestedWeapon = msg.weaponId as WeaponId;
          player.weaponId = isWeaponAllowedForCountry(player.country, requestedWeapon)
            ? requestedWeapon
            : getDefaultWeaponForCountry(player.country);
        }
        player.crouched = Boolean(msg.crouched);
        player.peekMode =
          player.vehicleId === 'none' && !player.inRobotDog && !player.inFpvDrone
            ? sanitizePeekStanceForWeapon(normalizePeekStance(msg.peekMode), player.weaponId)
            : canVehicleAerialRoll(player.vehicleId)
              ? normalizePeekStance(msg.peekMode)
              : 'none';
        player.isLoud = Boolean(msg.isLoud);

        // Check armed proximity mines indiscriminately — ANY player (including placer) triggers and dies
        const nowMineCheck = Date.now();
        for (const [mineId, mine] of mines.entries()) {
          if (
            doesEntityTriggerMine(
              mine,
              { x: player.x, y: player.y, z: player.z, alive: player.alive, isVehicle: player.vehicleId !== 'none' },
              nowMineCheck
            )
          ) {
            mines.delete(mineId);
            const owner = clients.get(mine.ownerId)?.player || null;
            applyAreaBlast(
              owner,
              mine.x,
              mine.y + 0.35,
              mine.z,
              MINE_BLAST_RADIUS,
              WEAPONS.mine.damage,
              'Proximity Mine',
              true,
              'standard'
            );
            broadcast(buildStateSnapshot());
            break;
          }
        }

        // Check supply station pickups & campfire resting
        for (const pickup of pickups.values()) {
          if (!pickup.active) continue;
          if (wwiiiState.active && !isPickupAllowedInWwiii(pickup.type)) continue;
          const d = Math.hypot(player.x - pickup.x, player.z - pickup.z);
          if (pickup.type === 'campfire' && d < 3.5 && player.hp < player.maxHp) {
            player.hp = Math.min(player.maxHp, player.hp + 0.6);
          } else if (
            pickup.type !== 'campfire' &&
            d < 2.5 &&
            player.vehicleId === 'none' &&
            ((pickup.type === 'armor' && (player.armor || 0) < (player.maxArmor || ARMOR_MAX)) ||
              (pickup.type === 'medkit' && player.hp < player.maxHp))
          ) {
            grantPickupToPlayer(ws, player, pickup);
          }
        }
        return;
      }

      if (msg.type === 'collect_supply' && player.alive && !isFrozen && player.vehicleId === 'none') {
        const pid = typeof msg.pickupId === 'string' ? msg.pickupId : '';
        const pickup = pickups.get(pid);
        if (!pickup || !pickup.active || pickup.type === 'campfire') return;
        if (wwiiiState.active && !isPickupAllowedInWwiii(pickup.type)) return;
        const d = Math.hypot(player.x - pickup.x, player.z - pickup.z);
        if (d < 3.5) {
          grantPickupToPlayer(ws, player, pickup);
        }
        return;
      }

      if (msg.type === 'fire' && player.alive && !isFrozen) {
        const reqWeapon = (typeof msg.weaponId === 'string' && msg.weaponId in WEAPONS
          ? msg.weaponId
          : player.weaponId) as WeaponId;
        const weaponId =
          player.vehicleId !== 'none' || isWeaponAllowedForCountry(player.country, reqWeapon)
            ? reqWeapon
            : getDefaultWeaponForCountry(player.country);
        const isSecondary = Boolean(msg.isSecondary);
        const vSpec = VEHICLES[player.vehicleId];
        broadcast({
          type: 'player_fired',
          playerId: player.id,
          weaponId,
          vehicleId: player.vehicleId,
          ammoVisualStyle: player.vehicleId !== 'none' ? vSpec.ammoVisualStyle : 'rifle',
          isSecondary,
          isBomb: Boolean(msg.isBomb) || (isBomberVehicle(player.vehicleId) && isSecondary),
          projectileSpeed:
            typeof msg.projectileSpeed === 'number' && Number.isFinite(msg.projectileSpeed)
              ? msg.projectileSpeed
              : undefined,
          homingTargetId: typeof msg.homingTargetId === 'string' ? msg.homingTargetId : undefined,
          ox: msg.ox,
          oy: msg.oy,
          oz: msg.oz,
          dx: msg.dx,
          dy: msg.dy,
          dz: msg.dz,
        });

        if (typeof msg.hitPlayerId === 'string') {
          const target = clients.get(msg.hitPlayerId)?.player;
          if (target && target.id !== player.id && target.alive) {
            const dist = Math.hypot(target.x - player.x, target.y - player.y, target.z - player.z);
            const dmg =
              player.vehicleId !== 'none'
                ? computeVehicleWeaponDamage(player.vehicleId, isSecondary, target.vehicleId)
                : computeWeaponDamage(weaponId, target.vehicleId, dist);
            const label =
              player.vehicleId !== 'none'
                ? isSecondary
                  ? isBomberVehicle(player.vehicleId)
                    ? `${vSpec.name} Gravity Bomb`
                    : `${vSpec.name} Missile`
                  : vSpec.name
                : WEAPONS[weaponId].name;
            applyDamageToPlayer(player, target, dmg, label);
          }
        }
        return;
      }

      if (msg.type === 'fire_hit' && player.alive && !isFrozen) {
        const reqWeapon = (typeof msg.weaponId === 'string' && msg.weaponId in WEAPONS
          ? msg.weaponId
          : player.weaponId) as WeaponId;
        const weaponId =
          player.vehicleId !== 'none' || isWeaponAllowedForCountry(player.country, reqWeapon)
            ? reqWeapon
            : getDefaultWeaponForCountry(player.country);
        const isSecondary = Boolean(msg.isSecondary);
        const fromDog = Boolean(msg.fromDog);
        const isHeadshot = Boolean(msg.isHeadshot);
        if (typeof msg.hitPlayerId === 'string') {
          const target = clients.get(msg.hitPlayerId)?.player;
          if (target && target.id !== player.id && target.alive) {
            const dist = Math.hypot(target.x - player.x, target.y - player.y, target.z - player.z);
            const maxRange = player.vehicleId !== 'none' ? 540 : WEAPONS[weaponId].range + 60;
            if (dist <= maxRange || fromDog) {
              const vSpec = VEHICLES[player.vehicleId];
              const dmg = fromDog
                ? (target.vehicleId !== 'none' ? Math.round(CHINA_ROBOT_DOG_DAMAGE * 0.45) : CHINA_ROBOT_DOG_DAMAGE)
                : player.vehicleId !== 'none'
                  ? computeVehicleWeaponDamage(player.vehicleId, isSecondary, target.vehicleId)
                  : computeWeaponDamage(weaponId, target.vehicleId, dist, isHeadshot);
              const bypassHeadArmor =
                target.vehicleId === 'none' && isHeadshot && isLethalHeadshotSniper(weaponId);
              const label = fromDog
                ? 'PLA Robot Dog Turret'
                : player.vehicleId !== 'none'
                  ? isSecondary
                    ? `${vSpec.name} Missile`
                    : vSpec.name
                  : `${WEAPONS[weaponId].name}${
                      isHeadshot && target.vehicleId === 'none'
                        ? bypassHeadArmor
                          ? ' Direct Headshot Kill'
                          : ' Headshot'
                        : ''
                    }`;
              applyDamageToPlayer(player, target, dmg, label, bypassHeadArmor);
            }
          }
        }
        if (typeof msg.hitCompanionId === 'string') {
          const comp = companions.get(msg.hitCompanionId);
          if (comp && comp.ownerId !== player.id) {
            const dist = Math.hypot(comp.x - player.x, comp.y - player.y, comp.z - player.z);
            const dmg =
              player.vehicleId !== 'none'
                ? computeVehicleWeaponDamage(player.vehicleId, isSecondary, 'none')
                : computeWeaponDamage(weaponId, 'none', dist);
            comp.hp = Math.max(0, comp.hp - dmg);
            if (comp.hp <= 0) {
              companions.delete(comp.id);
              const ownerEntry = clients.get(comp.ownerId);
              if (ownerEntry) {
                ownerEntry.player.inRobotDog = false;
                sendTo(ownerEntry.ws, { type: 'dog_ended', reason: 'destroyed' });
              }
              broadcast({ type: 'explosion', x: comp.x, y: comp.y + 0.7, z: comp.z, radius: 3.5, style: 'standard' });
              player.score += 75;
              pushFeed(`${player.name || 'Operative'} destroyed ${comp.ownerName}'s PLA Robot Dog`, 'kill');
            }
          }
        }
        return;
      }

      if (msg.type === 'explosion_hit' && player.alive && !isFrozen) {
        const ex = Number(msg.x) || 0;
        const ey = Number(msg.y) || 0;
        const ez = Number(msg.z) || 0;
        const isSecondary = Boolean(msg.isSecondary);
        const vSpec = VEHICLES[player.vehicleId];
        const reqWeapon = (typeof msg.weaponId === 'string' && msg.weaponId in WEAPONS
          ? msg.weaponId
          : 'rpg') as WeaponId;
        const weaponId =
          player.vehicleId !== 'none' || isWeaponAllowedForCountry(player.country, reqWeapon)
            ? reqWeapon
            : getDefaultWeaponForCountry(player.country);

        const isVehicleMissile = player.vehicleId !== 'none' && (isSecondary || vSpec.isKamikaze);
        const effectiveRadius =
          player.vehicleId !== 'none'
            ? isSecondary
              ? vSpec.missileSplashRadius
              : vSpec.splashRadius
            : Math.min(34, Math.max(2, Number(msg.radius) || WEAPONS[weaponId].splashRadius || 6));

        // Guard: non-kamikaze vehicle primary cannons do NOT explode
        if (player.vehicleId !== 'none' && !isSecondary && !vSpec.isKamikaze) {
          return;
        }
        const isSmoke = weaponId === 'smoke' || msg.style === 'smoke';
        const radius = Math.min(36, Math.max(2, effectiveRadius || Number(msg.radius) || 6));
        const explosionStyle: ExplosionStyle = isSmoke
          ? 'smoke'
          : msg.style === 'electric_blue' || (player.vehicleId === 'su57' && isVehicleMissile)
            ? 'electric_blue'
            : 'standard';

        broadcast({ type: 'explosion', x: ex, y: ey, z: ez, radius, style: explosionStyle });

        // Tactical smoke screens conceal operatives without dealing explosion damage
        if (isSmoke) {
          return;
        }

        for (const { player: other } of clients.values()) {
          if (!other.alive) continue;
          const dist = Math.hypot(other.x - ex, other.y - ey, other.z - ez);
          if (dist <= radius) {
            // F-35 & Su-57 active thermal flares successfully decoy/avoid homing AA warheads
            if (
              player.vehicleId === 'none' &&
              isHomingAaWeapon(weaponId) &&
              canVehicleDeployFlares(other.vehicleId) &&
              Date.now() < (other.flaresUntil || 0)
            ) {
              continue;
            }
            const falloff = computeBlastFalloff(dist, radius);
            const base =
              player.vehicleId !== 'none'
                ? computeVehicleWeaponDamage(player.vehicleId, isSecondary, other.vehicleId)
                : computeWeaponDamage(weaponId, other.vehicleId, 0);
            const dmg = Math.round(base * falloff);
            if (other.id !== player.id || vSpec.isKamikaze) {
              applyDamageToPlayer(
                player,
                other,
                dmg,
                player.vehicleId !== 'none'
                  ? isSecondary
                    ? isBomberVehicle(player.vehicleId)
                      ? `${vSpec.name} Gravity Bomb`
                      : `${vSpec.name} Missile`
                    : vSpec.name
                  : WEAPONS[weaponId].name
              );
            }
          }
        }
        for (const [cid, comp] of companions.entries()) {
          if (comp.ownerId === player.id) continue;
          const dist = Math.hypot(comp.x - ex, comp.y - ey, comp.z - ez);
          if (dist <= radius) {
            const falloff = computeBlastFalloff(dist, radius);
            const base =
              player.vehicleId !== 'none'
                ? computeVehicleWeaponDamage(player.vehicleId, isSecondary, 'none')
                : computeWeaponDamage(weaponId, 'none', 0);
            comp.hp = Math.max(0, comp.hp - Math.round(base * falloff));
            if (comp.hp <= 0) {
              companions.delete(cid);
              const ownerEntry = clients.get(comp.ownerId);
              if (ownerEntry) {
                ownerEntry.player.inRobotDog = false;
                sendTo(ownerEntry.ws, { type: 'dog_ended', reason: 'destroyed' });
              }
            }
          }
        }
        for (const [ownerId, dr] of fpvDrones.entries()) {
          if (ownerId === player.id) continue;
          const dist = Math.hypot(dr.x - ex, dr.y - ey, dr.z - ez);
          if (dist <= Math.max(radius, 5.5)) {
            fpvDrones.delete(ownerId);
            const ownerEntry = clients.get(ownerId);
            if (ownerEntry) {
              ownerEntry.player.inFpvDrone = false;
              sendTo(ownerEntry.ws, { type: 'fpv_ended', reason: 'destroyed' });
            }
            broadcast({ type: 'explosion', x: dr.x, y: dr.y, z: dr.z, radius: 4.5, style: 'standard' });
            player.score += 65;
            pushFeed(
              `${player.name || 'Operative'} shot down ${ownerEntry?.player.name || 'UK'} FPV Drone`,
              'kill'
            );
          }
        }
        detonateMinesInBlast(player, ex, ey, ez, radius, 1);
        return;
      }

      if (msg.type === 'deploy_flares' && player.alive && !isFrozen) {
        if (!canVehicleDeployFlares(player.vehicleId)) return;
        const nowFlare = Date.now();
        const readyAt = playerFlareCooldowns.get(player.id) || 0;
        if (nowFlare < readyAt) return;
        playerFlareCooldowns.set(player.id, nowFlare + FLARE_COOLDOWN_MS);
        player.flaresUntil = nowFlare + FLARE_DURATION_MS;
        broadcast({
          type: 'flares_deployed',
          playerId: player.id,
          x: player.x,
          y: player.y,
          z: player.z,
          yaw: player.yaw,
          pitch: player.pitch,
          flaresUntil: player.flaresUntil,
        });
        return;
      }

      if (msg.type === 'eat_potato' && player.alive && !isFrozen) {
        if (
          !canEatPotatoHeal({
            country: player.country,
            vehicleId: player.vehicleId,
            weaponId: 'potato',
            alive: player.alive,
            frozen: isFrozen,
          })
        ) {
          return;
        }
        const nowEat = Date.now();
        const readyAt = playerPotatoEatCooldowns.get(player.id) || 0;
        if (nowEat < readyAt) return;
        playerPotatoEatCooldowns.set(player.id, nowEat + Math.max(250, POTATO_EAT_COOLDOWN_MS - 70));
        const healRes = applyPotatoHeal(player.hp, player.maxHp, POTATO_HEAL_HP);
        if (healRes.healed > 0) {
          player.hp = healRes.nextHp;
          sendTo(ws, { type: 'healed', source: 'potato', hp: player.hp, amount: healRes.healed });
        }
        return;
      }

      if (msg.type === 'vehicle_ram' && player.alive && !isFrozen) {
        if (!player.isAdmin) return;
        if (
          player.vehicleId !== 't90' &&
          player.vehicleId !== 'nuclear_truck' &&
          player.vehicleId !== 'gendarmerie_4x4'
        ) {
          return;
        }
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = clients.get(targetId)?.player;
        if (!target || !target.alive || target.id === player.id) return;
        const dist = Math.hypot(target.x - player.x, target.z - player.z);
        if (dist > 7.5 || Math.abs(target.y - player.y) > 4.2) return;
        const nowRam = Date.now();
        const ramKey = `${player.id}:${target.id}`;
        if (nowRam - (vehicleRamCooldowns.get(ramKey) || 0) < 650) return;
        vehicleRamCooldowns.set(ramKey, nowRam);
        const speed = Number.isFinite(Number(msg.speed)) ? Number(msg.speed) : Math.hypot(player.vx || 0, player.vz || 0);
        const alignment = Number.isFinite(Number(msg.alignment)) ? Number(msg.alignment) : 1;
        const dmg = computeVehicleCrushDamage(player.vehicleId, speed, alignment);
        if (dmg > 0) {
          applyDamageToPlayer(
            player,
            target,
            dmg,
            player.vehicleId === 't90'
              ? 'T-90 Panzer Crush'
              : player.vehicleId === 'nuclear_truck'
                ? 'ICBM Handler Crush'
                : 'Gendarmerie 4x4 Impact'
          );
        }
        return;
      }

      if (msg.type === 'admin_launch_nuke' && player.alive && !isFrozen) {
        if (!player.isAdmin || player.vehicleId !== 'nuclear_truck') return;
        if (wwiiiState.active || wwiiiState.launching) return;
        const rawTx = Number(msg.tx);
        const rawTz = Number(msg.tz);
        if (!Number.isFinite(rawTx) || !Number.isFinite(rawTz)) return;
        const tx = Math.max(-WORLD_MAX_LAND_RADIUS, Math.min(WORLD_MAX_LAND_RADIUS, rawTx));
        const tz = Math.max(-WORLD_MAX_LAND_RADIUS, Math.min(WORLD_MAX_LAND_RADIUS, rawTz));
        const ty = groundHeightAt(tx, tz);
        const ox = player.x;
        const oy = player.y + 3.4;
        const oz = player.z;
        const launchAt = Date.now();
        const impactAt = launchAt + WWIII_NUKE_FLIGHT_MS;
        wwiiiState = {
          active: false,
          launching: true,
          launchAt,
          impactAt,
          originX: ox,
          originY: oy,
          originZ: oz,
          impactX: tx,
          impactY: ty,
          impactZ: tz,
          detonatedAt: 0,
          launcherId: player.id,
          gameoverReason: null,
        };
        pushFeed(`${player.name || 'Command'} launched an RS-24 Strategic Nuclear ICBM!`, 'vehicle');
        broadcast({
          type: 'nuclear_launched',
          launcherId: player.id,
          ox,
          oy,
          oz,
          tx,
          ty,
          tz,
          launchAt,
          impactAt,
          wwiiiState,
        });
        broadcast(buildStateSnapshot());
        wwiiiLaunchTimer = setTimeout(() => {
          detonateWwiiiNuke(player, tx, ty, tz);
        }, WWIII_NUKE_FLIGHT_MS);
        return;
      }

      if (msg.type === 'cast_evil_eyes' && player.alive && !isFrozen) {
        if (player.country !== 'algeria' || player.vehicleId !== 'none') return;
        const now = Date.now();
        if (now < (player.evilEyeReadyAt || 0)) return;
        player.evilEyeReadyAt = now + EVIL_EYES_COOLDOWN_MS;
        evilEyeCasts.set(player.id, { at: now, used: false });
        broadcast({
          type: 'evil_eyes_cast',
          casterId: player.id,
          casterGender: player.gender,
          ox: Number(msg.ox) || player.x,
          oy: Number(msg.oy) || player.y + 1.5,
          oz: Number(msg.oz) || player.z,
          dx: Number(msg.dx) || 0,
          dy: Number(msg.dy) || 0,
          dz: Number(msg.dz) || -1,
        });
        broadcast(buildStateSnapshot());
        return;
      }

      if (msg.type === 'evil_eyes_hit' && player.alive && !isFrozen) {
        if (player.country !== 'algeria') return;
        const now = Date.now();
        const castRecord = evilEyeCasts.get(player.id);
        if (!castRecord || castRecord.used || now - castRecord.at > 4000) return;
        if (typeof msg.targetId !== 'string') return;
        const target = clients.get(msg.targetId)?.player;
        if (!target || target.id === player.id || !target.alive) return;
        const dist = Math.hypot(target.x - player.x, target.y - player.y, target.z - player.z);
        if (dist > EVIL_EYES_RANGE + 12) return;

        castRecord.used = true;
        target.frozenUntil = now + EVIL_EYES_FREEZE_MS;
        pushFeed(
          `${player.name || 'Operative'} froze ${target.name || 'Operative'} with Evil Eyes (10s)!`,
          'card'
        );
        broadcast({
          type: 'player_frozen',
          targetId: target.id,
          casterId: player.id,
          frozenUntil: target.frozenUntil,
        });
        broadcast(buildStateSnapshot());
        return;
      }

      if (msg.type === 'usa_airstrike' && player.alive && !isFrozen) {
        if (player.country !== 'usa' || player.vehicleId !== 'none') return;
        const now = Date.now();
        if (now < (player.specialReadyAt || 0)) return;
        const rawTx = Number(msg.tx);
        const rawTz = Number(msg.tz);
        if (!Number.isFinite(rawTx) || !Number.isFinite(rawTz)) return;
        // Clamp strike within local UAV scout snapshot radius around player
        const dx = rawTx - player.x;
        const dz = rawTz - player.z;
        const dist = Math.hypot(dx, dz);
        const maxR = USA_UAV_RADIUS + 14;
        const candX = dist > maxR ? player.x + (dx / dist) * maxR : rawTx;
        const candZ = dist > maxR ? player.z + (dz / dist) * maxR : rawTz;
        const tx = Math.max(-WORLD_MAX_LAND_RADIUS, Math.min(WORLD_MAX_LAND_RADIUS, candX));
        const tz = Math.max(-WORLD_MAX_LAND_RADIUS, Math.min(WORLD_MAX_LAND_RADIUS, candZ));
        const ty = groundHeightAt(tx, tz);
        const approachYaw = Math.atan2(tx - player.x, tz - player.z);

        player.specialReadyAt = now + COUNTRY_SPECIAL_COOLDOWN_MS;
        pushFeed(`${player.name || 'Operative'} called an F-35 UAV Precision Strike!`, 'vehicle');
        broadcast({
          type: 'f35_airstrike',
          callerId: player.id,
          tx,
          ty,
          tz,
          approachYaw,
        });
        broadcast(buildStateSnapshot());

        setTimeout(() => {
          applyAreaBlast(
            player,
            tx,
            ty + 0.4,
            tz,
            USA_F35_STRIKE_RADIUS,
            USA_F35_STRIKE_DAMAGE,
            'F-35 UAV Airstrike'
          );
          broadcast(buildStateSnapshot());
        }, 1150);
        return;
      }

      if (msg.type === 'russia_cruise_missile' && player.alive && !isFrozen) {
        if (player.country !== 'russia' || player.vehicleId !== 'none') return;
        const now = Date.now();
        if (now < (player.specialReadyAt || 0)) return;
        const rawTx = Number(msg.tx);
        const rawTz = Number(msg.tz);
        if (!Number.isFinite(rawTx) || !Number.isFinite(rawTz)) return;
        const tx = Math.max(-WORLD_MAX_LAND_RADIUS, Math.min(WORLD_MAX_LAND_RADIUS, rawTx));
        const tz = Math.max(-WORLD_MAX_LAND_RADIUS, Math.min(WORLD_MAX_LAND_RADIUS, rawTz));
        const ty = groundHeightAt(tx, tz);

        player.specialReadyAt = now + COUNTRY_SPECIAL_COOLDOWN_MS;
        pushFeed(`${player.name || 'Operative'} launched a Kalibr Satellite Cruise Missile!`, 'vehicle');
        broadcast({
          type: 'cruise_missile_strike',
          callerId: player.id,
          tx,
          ty,
          tz,
        });
        broadcast(buildStateSnapshot());

        setTimeout(() => {
          applyAreaBlast(
            player,
            tx,
            ty + 0.5,
            tz,
            RUSSIA_CRUISE_RADIUS,
            RUSSIA_CRUISE_DAMAGE,
            'Kalibr Cruise Missile'
          );
          broadcast(buildStateSnapshot());
        }, 1450);
        return;
      }

      if (msg.type === 'china_summon_dog' && player.alive && !isFrozen) {
        if (player.country !== 'china' || player.vehicleId !== 'none') return;
        const now = Date.now();
        if (now < (player.specialReadyAt || 0) || player.inRobotDog) return;
        player.specialReadyAt = now + COUNTRY_SPECIAL_COOLDOWN_MS;
        player.crouched = true;
        player.inRobotDog = true;

        for (const [cid, c] of companions.entries()) {
          if (c.ownerId === player.id) companions.delete(cid);
        }

        const compId = `dog_${player.id}`;
        const fwdX = -Math.sin(player.yaw);
        const fwdZ = -Math.cos(player.yaw);
        const clampedDogSpawn = clampGroundToIslandShore(player.x + fwdX * 2.4, player.z + fwdZ * 2.4, 0.52);
        const sx = clampedDogSpawn.x;
        const sz = clampedDogSpawn.z;
        const dog: NetworkCompanion = {
          id: compId,
          ownerId: player.id,
          ownerName: player.name || 'Operative',
          country: 'china',
          x: sx,
          y: groundHeightAt(sx, sz),
          z: sz,
          yaw: player.yaw,
          pitch: 0,
          moving: false,
          hp: CHINA_ROBOT_DOG_MAX_HP,
          maxHp: CHINA_ROBOT_DOG_MAX_HP,
          expiresAt: now + CHINA_ROBOT_DOG_DURATION_MS,
        };
        companions.set(compId, dog);
        pushFeed(`${player.name || 'Operative'} deployed a PLA 3D B1 Robot Dog!`, 'card');
        sendTo(ws, { type: 'dog_started', dog });
        broadcast(buildStateSnapshot());
        return;
      }

      if (msg.type === 'dog_move' && player.alive && player.inRobotDog) {
        const dog = companions.get(`dog_${player.id}`);
        if (!dog) return;
        const rawDogX = typeof msg.x === 'number' && Number.isFinite(msg.x) ? msg.x : dog.x;
        const rawDogZ = typeof msg.z === 'number' && Number.isFinite(msg.z) ? msg.z : dog.z;
        const safeDog = clampGroundToIslandShore(rawDogX, rawDogZ, 0.56);
        dog.x = safeDog.x;
        dog.z = safeDog.z;
        if (typeof msg.y === 'number' && Number.isFinite(msg.y)) {
          dog.y = Math.max(-4, Math.min(45, msg.y));
        }
        if (typeof msg.yaw === 'number' && Number.isFinite(msg.yaw)) dog.yaw = msg.yaw;
        if (typeof msg.pitch === 'number' && Number.isFinite(msg.pitch)) dog.pitch = msg.pitch;
        dog.moving = Boolean(msg.moving);
        const nowDogMine = Date.now();
        for (const [mineId, mine] of mines.entries()) {
          if (
            doesEntityTriggerMine(
              mine,
              { x: dog.x, y: dog.y, z: dog.z, alive: dog.hp > 0, isVehicle: false },
              nowDogMine
            )
          ) {
            mines.delete(mineId);
            const owner = clients.get(mine.ownerId)?.player || null;
            applyAreaBlast(
              owner,
              mine.x,
              mine.y + 0.35,
              mine.z,
              MINE_BLAST_RADIUS,
              WEAPONS.mine.damage,
              'Proximity Mine',
              true,
              'standard'
            );
            broadcast(buildStateSnapshot());
            break;
          }
        }
        return;
      }

      if (msg.type === 'dog_fire' && player.alive && player.inRobotDog) {
        const dog = companions.get(`dog_${player.id}`);
        if (!dog) return;
        broadcast({
          type: 'player_fired',
          playerId: dog.id,
          weaponId: 'qbz191',
          vehicleId: 'none',
          ammoVisualStyle: 'rifle',
          isSecondary: false,
          ox: msg.ox ?? dog.x,
          oy: msg.oy ?? dog.y + 0.72,
          oz: msg.oz ?? dog.z,
          dx: msg.dx ?? -Math.sin(dog.yaw),
          dy: msg.dy ?? 0,
          dz: msg.dz ?? -Math.cos(dog.yaw),
        });
        if (typeof msg.hitPlayerId === 'string') {
          const target = clients.get(msg.hitPlayerId)?.player;
          if (target && target.id !== player.id && target.alive) {
            const dmg =
              target.vehicleId !== 'none'
                ? Math.round(CHINA_ROBOT_DOG_DAMAGE * 0.45)
                : CHINA_ROBOT_DOG_DAMAGE;
            applyDamageToPlayer(player, target, dmg, 'PLA Robot Dog Turret');
          }
        }
        return;
      }

      if (msg.type === 'dog_end' && player.inRobotDog) {
        companions.delete(`dog_${player.id}`);
        player.inRobotDog = false;
        sendTo(ws, { type: 'dog_ended', reason: 'recalled' });
        broadcast(buildStateSnapshot());
        return;
      }

      if (msg.type === 'uk_launch_fpv' && player.alive && !isFrozen) {
        if (player.country !== 'uk' || player.vehicleId !== 'none') return;
        const now = Date.now();
        if (now < (player.specialReadyAt || 0) || player.inFpvDrone) return;
        player.specialReadyAt = now + COUNTRY_SPECIAL_COOLDOWN_MS;
        player.crouched = true;
        player.inFpvDrone = true;

        const fx = -Math.sin(player.yaw);
        const fz = -Math.cos(player.yaw);
        const dx = Math.max(-WORLD_MAX_LAND_RADIUS, Math.min(WORLD_MAX_LAND_RADIUS, player.x + fx * 1.6));
        const dz = Math.max(-WORLD_MAX_LAND_RADIUS, Math.min(WORLD_MAX_LAND_RADIUS, player.z + fz * 1.6));
        const drone: NetworkFpvDrone = {
          id: `fpv_${player.id}`,
          ownerId: player.id,
          x: dx,
          y: groundHeightAt(dx, dz) + 6.2,
          z: dz,
          yaw: player.yaw,
          pitch: 0.05,
          expiresAt: now + UK_FPV_MAX_DURATION_MS,
        };
        fpvDrones.set(player.id, drone);
        sendTo(ws, { type: 'fpv_started', drone });
        broadcast(buildStateSnapshot());
        return;
      }

      if (msg.type === 'uk_fpv_move' && player.alive && player.inFpvDrone) {
        const drone = fpvDrones.get(player.id);
        if (!drone) return;
        if (typeof msg.x === 'number' && Number.isFinite(msg.x)) {
          drone.x = Math.max(-WORLD_AIRSPACE_RADIUS, Math.min(WORLD_AIRSPACE_RADIUS, msg.x));
        }
        if (typeof msg.y === 'number' && Number.isFinite(msg.y)) {
          drone.y = Math.max(-2, Math.min(125, msg.y));
        }
        if (typeof msg.z === 'number' && Number.isFinite(msg.z)) {
          drone.z = Math.max(-WORLD_AIRSPACE_RADIUS, Math.min(WORLD_AIRSPACE_RADIUS, msg.z));
        }
        if (typeof msg.yaw === 'number' && Number.isFinite(msg.yaw)) drone.yaw = msg.yaw;
        if (typeof msg.pitch === 'number' && Number.isFinite(msg.pitch)) drone.pitch = msg.pitch;
        return;
      }

      if (msg.type === 'uk_fpv_detonate' && player.inFpvDrone) {
        const drone = fpvDrones.get(player.id);
        fpvDrones.delete(player.id);
        player.inFpvDrone = false;
        const aborted = Boolean(msg.aborted);
        if (!aborted && player.alive) {
          const ex = Number.isFinite(Number(msg.x)) ? Number(msg.x) : (drone?.x ?? player.x);
          const ey = Number.isFinite(Number(msg.y)) ? Number(msg.y) : (drone?.y ?? player.y + 1);
          const ez = Number.isFinite(Number(msg.z)) ? Number(msg.z) : (drone?.z ?? player.z);
          applyAreaBlast(
            player,
            ex,
            ey,
            ez,
            UK_FPV_BLAST_RADIUS,
            UK_FPV_BLAST_DAMAGE,
            'UK FPV Kamikaze Drone'
          );
        }
        sendTo(ws, { type: 'fpv_ended', reason: aborted ? 'aborted' : 'detonated' });
        broadcast(buildStateSnapshot());
        return;
      }

      if (msg.type === 'place_mine' && player.alive && !isFrozen) {
        if (!isWeaponAllowedForCountry(player.country, 'mine')) return;
        const remaining = playerMinesLeft.get(player.id) ?? 0;
        if (remaining <= 0) return;
        playerMinesLeft.set(player.id, remaining - 1);
        const mineId = crypto.randomUUID();
        const rawMx = Number(msg.x);
        const rawMz = Number(msg.z);
        const safeMine = clampGroundToIslandShore(
          Number.isFinite(rawMx) ? rawMx : player.x,
          Number.isFinite(rawMz) ? rawMz : player.z,
          0.35
        );
        const mx = safeMine.x;
        const mz = safeMine.z;
        mines.set(mineId, {
          id: mineId,
          ownerId: player.id,
          x: mx,
          y: groundHeightAt(mx, mz) + 0.08,
          z: mz,
          placedAt: Date.now(),
        });
        if (mines.size > 300) {
          const oldest = mines.keys().next().value;
          if (oldest) mines.delete(oldest);
        }
        broadcast(buildStateSnapshot());
        return;
      }

      if (msg.type === 'detonate_mine' && player.alive && !isFrozen) {
        const mineId = typeof msg.mineId === 'string' ? msg.mineId : '';
        const mine = mines.get(mineId);
        if (!mine) return;
        const dog = companions.get(`dog_${player.id}`);
        const nowDet = Date.now();
        const triggeredBySelf = doesEntityTriggerMine(
          mine,
          { x: player.x, y: player.y, z: player.z, alive: player.alive, isVehicle: player.vehicleId !== 'none' },
          nowDet
        );
        const triggeredByDog =
          Boolean(player.inRobotDog && dog) &&
          doesEntityTriggerMine(
            mine,
            { x: dog!.x, y: dog!.y, z: dog!.z, alive: dog!.hp > 0, isVehicle: false },
            nowDet
          );
        if (!triggeredBySelf && !triggeredByDog) return;
        mines.delete(mineId);
        const owner = clients.get(mine.ownerId)?.player || null;
        applyAreaBlast(
          owner,
          mine.x,
          mine.y + 0.35,
          mine.z,
          MINE_BLAST_RADIUS,
          WEAPONS.mine.damage,
          'Proximity Mine',
          true,
          'standard'
        );
        broadcast(buildStateSnapshot());
        return;
      }

      if (msg.type === 'destroy_mine' && player.alive && !isFrozen) {
        const mineId = typeof msg.mineId === 'string' ? msg.mineId : '';
        const mine = mines.get(mineId);
        if (!mine) return;
        mines.delete(mineId);
        applyAreaBlast(
          player,
          mine.x,
          mine.y + 0.35,
          mine.z,
          MINE_BLAST_RADIUS,
          WEAPONS.mine.damage,
          'Proximity Mine',
          true,
          'standard'
        );
        broadcast(buildStateSnapshot());
        return;
      }

      if (msg.type === 'unlock_blackbox' && player.alive && !isFrozen) {
        if (wwiiiState.active) {
          sendTo(ws, {
            type: 'blackbox_result',
            boxId: Number(msg.boxId) || 0,
            ok: false,
            error: 'Blackbox Operation dismissed — WWIII Nuclear Fallout active.',
          });
          return;
        }
        const boxId = Number(msg.boxId);
        const key = typeof msg.key === 'string' ? msg.key : '';
        const box = BLACKBOX_CHALLENGES.find((b) => b.id === boxId);
        if (!box) {
          sendTo(ws, { type: 'blackbox_result', boxId, ok: false, error: 'Unknown blackbox.' });
          return;
        }
        const dist = Math.hypot(player.x - box.x, player.z - box.z);
        if (dist > 10 && player.vehicleId === 'none') {
          sendTo(ws, {
            type: 'blackbox_result',
            boxId,
            ok: false,
            error: 'You must return to this Blackbox location to unlock it.',
          });
          return;
        }
        if (!verifyBlackboxSecretKey(boxId, key)) {
          sendTo(ws, {
            type: 'blackbox_result',
            boxId,
            ok: false,
            error: 'Invalid secret key. Crack the cipher externally and try again.',
          });
          return;
        }
        if (!player.cardsCollected.includes(boxId)) {
          player.cardsCollected.push(boxId);
          player.score += 150;
          pushFeed(
            `${player.name || 'Operative'} unlocked ${box.codeName} (${player.cardsCollected.length}/20)`,
            'card'
          );
        }
        sendTo(ws, {
          type: 'blackbox_result',
          boxId,
          ok: true,
          cardsCollected: player.cardsCollected,
          score: player.score,
        });
        return;
      }

      if (msg.type === 'unlock_whitebox' && player.alive && !isFrozen) {
        if (wwiiiState.active) {
          sendTo(ws, {
            type: 'whitebox_result',
            ok: false,
            error: 'Blackbox Operation dismissed — WWIII Nuclear Fallout active.',
          });
          return;
        }
        const dist = Math.hypot(player.x - WHITEBOX_POS.x, player.z - WHITEBOX_POS.z);
        if (dist > 12) {
          sendTo(ws, {
            type: 'whitebox_result',
            ok: false,
            error: 'Move closer to the Whitebox Laptop inside EEDIS Lab to insert your 20 secret cards.',
          });
          return;
        }
        if (!canUnlockWhitebox(player.cardsCollected)) {
          sendTo(ws, {
            type: 'whitebox_result',
            ok: false,
            error: `Need all 20 Military Secret Cards (${player.cardsCollected.length}/20 collected).`,
          });
          return;
        }
        if (!matchWinner) {
          player.score += 2000;
          matchWinner = {
            winnerId: player.id,
            winnerName: player.name || 'The Prince of the Game',
            country: player.country,
            score: player.score,
            kills: player.kills,
            timestamp: Date.now(),
          };
          pushFeed(
            `${matchWinner.winnerName} unlocked the Whitebox Laptop in EEDIS Lab — THE PRINCE OF THE GAME!`,
            'victory'
          );
          broadcast({ type: 'whitebox_opened', matchWinner });
        }
        return;
      }

      if (msg.type === 'reset_match') {
        killFeed.length = 0;
        resetArenaMatchState(true);
        void resetArenaStoreSession(true);
        broadcast(buildStateSnapshot());
      }
    });

    ws.on('close', () => {
      const t = respawnTimers.get(id);
      if (t) {
        clearTimeout(t);
        respawnTimers.delete(id);
      }
      evilEyeCasts.delete(id);
      fpvDrones.delete(id);
      playerFlareCooldowns.delete(id);
      playerPotatoEatCooldowns.delete(id);
      for (const [cid, c] of companions.entries()) {
        if (c.ownerId === id) companions.delete(cid);
      }
      clients.delete(id);
      broadcast(buildStateSnapshot());
    });
  });

  // Periodic server tick: randomly respawn packages, tick Robot Dog & FPV timeouts, broadcast at 20Hz
  setInterval(() => {
    const now = Date.now();
    for (const pickup of pickups.values()) {
      if (wwiiiState.active && !isPickupAllowedInWwiii(pickup.type)) {
        pickup.active = false;
        pickup.respawnAt = 0;
        continue;
      }
      if (!pickup.active && pickup.respawnAt > 0 && now >= pickup.respawnAt) {
        if (pickup.type !== 'campfire') {
          const nextNode = pickRandomSupplyNode(getOccupiedSupplyNodes(pickup.id));
          pickup.x = nextNode.x;
          pickup.z = nextNode.z;
          pickup.y = groundHeightAt(nextNode.x, nextNode.z);
        }
        pickup.active = true;
        pickup.respawnAt = 0;
      }
    }

    // Expire UK FPV drones on timeout and return control cleanly to shooter
    for (const [ownerId, drone] of fpvDrones.entries()) {
      if (now >= drone.expiresAt) {
        fpvDrones.delete(ownerId);
        const ownerEntry = clients.get(ownerId);
        if (ownerEntry) {
          ownerEntry.player.inFpvDrone = false;
          sendTo(ownerEntry.ws, { type: 'fpv_ended', reason: 'timeout' });
        }
      }
    }

    // Expire remotely controlled China 3D Robot Dogs cleanly on timeout or owner loss
    for (const [cid, dog] of companions.entries()) {
      const ownerEntry = clients.get(dog.ownerId);
      if (!ownerEntry || !ownerEntry.player.alive || dog.hp <= 0 || now >= dog.expiresAt) {
        companions.delete(cid);
        if (ownerEntry && ownerEntry.player.inRobotDog) {
          ownerEntry.player.inRobotDog = false;
          sendTo(ownerEntry.ws, { type: 'dog_ended', reason: dog.hp <= 0 ? 'destroyed' : 'timeout' });
        }
      }
    }

    if (clients.size > 0) {
      broadcast(buildStateSnapshot());
    }
  }, 50);

  // WWIII Radiation tick (1s): decrements surviving players' score by -1 and drains radiation HP until all perish
  setInterval(() => {
    if (!wwiiiState.active || wwiiiState.gameoverReason === 'wwiii' || clients.size === 0) return;
    let changed = false;
    for (const { ws: cws, player: p } of clients.values()) {
      if (!p.alive) continue;
      const tick = stepWwiiiRadiationTick(p.hp, p.score, p.alive);
      p.hp = tick.nextHp;
      p.score = tick.nextScore;
      changed = true;
      sendTo(cws, {
        type: 'wwiii_radiation_tick',
        hp: p.hp,
        score: p.score,
        armor: p.armor || 0,
      });
      if (tick.diedFromRadiation) {
        p.alive = false;
        p.respawnAt = 0;
        if (p.inFpvDrone) {
          p.inFpvDrone = false;
          fpvDrones.delete(p.id);
          sendTo(cws, { type: 'fpv_ended', reason: 'eliminated' });
        }
        if (p.inRobotDog) {
          p.inRobotDog = false;
          for (const [cid, comp] of companions.entries()) {
            if (comp.ownerId === p.id) companions.delete(cid);
          }
          sendTo(cws, { type: 'dog_ended', reason: 'eliminated' });
        }
        pushFeed(`${p.name || 'Operative'} succumbed to WWIII Fallout Radiation`, 'kill');
        broadcast({
          type: 'player_eliminated',
          targetId: p.id,
          attackerId: null,
          x: p.x,
          y: p.y,
          z: p.z,
          wasVehicle: p.vehicleId !== 'none',
          respawnAt: 0,
          respawnSec: 0,
          respawnMessage: 'WWIII Radiation Fallout — No Respawn Allowed',
        });
      }
    }
    if (changed) {
      broadcast(buildStateSnapshot());
      checkWwiiiMatchEnd(600);
    }
  }, WWIII_RADIATION_INTERVAL_MS);

  // Vite middleware in dev, static dist in prod
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Blackbox Operation server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
