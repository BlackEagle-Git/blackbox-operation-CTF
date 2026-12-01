import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { requireAuth } from './src/middleware/auth.ts';
import type { AuthRequest } from './src/middleware/auth.ts';
import {
  clearHighScores,
  getOrCreateUser,
  getTopHighScores,
  recordMatchScore,
} from './src/db/users.ts';
import { verifyBlackboxSecretKey } from './src/server/cipherSecrets.ts';
import {
  abbreviatePlayerName,
  canUnlockWhitebox,
  computeWeaponDamage,
  VEHICLES,
  WEAPONS,
} from './src/game/rules.ts';
import { BLACKBOX_CHALLENGES } from './src/game/cipherChallenges.ts';
import {
  groundHeightAt,
  SPAWN_POINTS,
  SUPPLY_STATIONS,
  WHITEBOX_POS,
} from './src/game/worldLayout.ts';
import type {
  CountryCode,
  Gender,
  KillFeedItem,
  NetworkMine,
  NetworkPickup,
  NetworkPlayer,
  VehicleId,
  WeaponId,
} from './src/game/types.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

// SHA-256 digest of the configured default Admin access passcode when process.env.ADMIN_ACCESS_CODE is unset
const ADMIN_PASSCODE_SHA256 = 'c37d8244dfdbb9fdf240bc29f664c26ec98c0f2d7f239f7014d1843151f78369';

function verifyAdminCode(submitted: string | undefined): boolean {
  if (!submitted || typeof submitted !== 'string') return false;
  const envCode = process.env.ADMIN_ACCESS_CODE;
  if (envCode && envCode.length > 0 && !envCode.startsWith('MY_')) {
    const a = Buffer.from(submitted, 'utf8');
    const b = Buffer.from(envCode, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }
  const hash = crypto.createHash('sha256').update(submitted).digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(hash, 'utf8'),
    Buffer.from(ADMIN_PASSCODE_SHA256, 'utf8')
  );
}

// --- Authoritative Multiplayer Arena State (NO NPCs, Real Players Only) ---
const clients = new Map<string, { ws: WebSocket; player: NetworkPlayer }>();
const mines = new Map<string, NetworkMine>();
const pickups = new Map<string, NetworkPickup>();
const killFeed: KillFeedItem[] = [];

let matchWinner: {
  winnerId: string;
  winnerName: string;
  country: CountryCode;
  score: number;
  kills: number;
  timestamp: number;
} | null = null;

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
}
resetPickups();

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
    killFeed,
    matchWinner,
  };
}

function applyDamageToPlayer(
  attacker: NetworkPlayer | null,
  target: NetworkPlayer,
  amount: number,
  reasonLabel: string
) {
  if (!target.alive || amount <= 0) return;
  target.hp = Math.max(0, target.hp - amount);

  const targetEntry = clients.get(target.id);
  if (targetEntry) {
    sendTo(targetEntry.ws, {
      type: 'damaged',
      amount,
      hp: target.hp,
      fromId: attacker?.id || null,
    });
  }

  if (target.hp <= 0) {
    target.alive = false;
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

    broadcast({
      type: 'player_eliminated',
      targetId: target.id,
      attackerId: attacker?.id || null,
      x: target.x,
      y: target.y,
      z: target.z,
      wasVehicle: isVehicle,
    });

    // Respawn automatically after 2.8 seconds (match never ends until Whitebox is opened)
    setTimeout(() => {
      const entry = clients.get(target.id);
      if (!entry) return;
      const spawn = getSpawnPosition(entry.player.vehicleId);
      entry.player.x = spawn.x;
      entry.player.y = spawn.y;
      entry.player.z = spawn.z;
      entry.player.yaw = spawn.yaw;
      entry.player.pitch = 0;
      entry.player.hp = entry.player.maxHp;
      entry.player.alive = true;
      sendTo(entry.ws, {
        type: 'respawn',
        x: spawn.x,
        y: spawn.y,
        z: spawn.z,
        yaw: spawn.yaw,
        hp: entry.player.hp,
      });
    }, 2800);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // --- REST API Endpoints ---
  app.post('/api/admin/verify', (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    if (verifyAdminCode(code)) {
      return res.json({ valid: true });
    }
    return res.status(403).json({ valid: false, error: 'Invalid Admin access code.' });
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

  app.get('/api/user/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || '';
      const user = await getOrCreateUser(uid, email);
      res.json({ profile: user });
    } catch (error) {
      console.error('Failed to fetch user profile:', error);
      res.status(500).json({ error: 'Failed to load operative profile.' });
    }
  });

  app.post('/api/user/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || '';
      const rawName = typeof req.body?.displayName === 'string' ? req.body.displayName : 'Operative';
      const gender = req.body?.gender === 'female' ? 'female' : 'male';
      const country = typeof req.body?.country === 'string' ? req.body.country : 'usa';
      const user = await getOrCreateUser(uid, email, rawName, gender, country);
      res.json({ profile: user });
    } catch (error) {
      console.error('Failed to update user profile:', error);
      res.status(500).json({ error: 'Failed to save operative profile.' });
    }
  });

  app.post('/api/scores', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || '';
      const playerName = typeof req.body?.playerName === 'string' ? req.body.playerName : 'Operative';
      const country = typeof req.body?.country === 'string' ? req.body.country : 'usa';
      const score = Number(req.body?.score) || 0;
      const kills = Number(req.body?.kills) || 0;
      const cardsCollected = Number(req.body?.cardsCollected) || 0;
      const isWinner = Boolean(req.body?.isWinner);

      const saved = await recordMatchScore({
        uid,
        email,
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

  const server = http.createServer(app);

  // --- WebSocket Server for Real-Time Multiplayer ---
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const id = crypto.randomUUID();
    let registered = false;

    ws.on('message', (data) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }

      if (msg.type === 'join') {
        const requestedAdmin = Boolean(msg.isAdmin);
        const adminCode = typeof msg.adminCode === 'string' ? msg.adminCode : '';
        const isAdmin = requestedAdmin && verifyAdminCode(adminCode);

        const gender: Gender = msg.gender === 'female' ? 'female' : 'male';
        const validCountries: CountryCode[] = ['usa', 'russia', 'china', 'algeria', 'uk'];
        const country: CountryCode = validCountries.includes(msg.country as CountryCode)
          ? (msg.country as CountryCode)
          : 'usa';

        let vehicleId: VehicleId = 'none';
        if (isAdmin && typeof msg.vehicleId === 'string' && msg.vehicleId in VEHICLES) {
          vehicleId = msg.vehicleId as VehicleId;
        }

        const rawName = typeof msg.name === 'string' ? msg.name : '';
        const name = isAdmin
          ? rawName.trim().slice(0, 20)
          : abbreviatePlayerName(rawName, false);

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
          yaw: spawn.yaw,
          pitch: 0,
          hp: vSpec.maxHp,
          maxHp: vSpec.maxHp,
          alive: true,
          weaponId: 'ak47',
          score: 0,
          kills: 0,
          cardsCollected: [],
        };

        clients.set(id, { ws, player });
        registered = true;

        sendTo(ws, {
          type: 'joined',
          id,
          player,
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
        if (typeof msg.vehicleId === 'string' && msg.vehicleId in VEHICLES) {
          player.vehicleId = msg.vehicleId as VehicleId;
          const vSpec = VEHICLES[player.vehicleId];
          player.maxHp = vSpec.maxHp;
          player.hp = vSpec.maxHp;
          const spawn = getSpawnPosition(player.vehicleId);
          player.x = spawn.x;
          player.y = spawn.y;
          player.z = spawn.z;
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

      if (msg.type === 'move' && player.alive) {
        if (typeof msg.x === 'number' && Number.isFinite(msg.x)) {
          player.x = Math.max(-145, Math.min(145, msg.x));
        }
        if (typeof msg.y === 'number' && Number.isFinite(msg.y)) {
          player.y = Math.max(-5, Math.min(110, msg.y));
        }
        if (typeof msg.z === 'number' && Number.isFinite(msg.z)) {
          player.z = Math.max(-145, Math.min(145, msg.z));
        }
        if (typeof msg.yaw === 'number' && Number.isFinite(msg.yaw)) player.yaw = msg.yaw;
        if (typeof msg.pitch === 'number' && Number.isFinite(msg.pitch)) player.pitch = msg.pitch;
        if (typeof msg.weaponId === 'string' && msg.weaponId in WEAPONS) {
          player.weaponId = msg.weaponId as WeaponId;
        }
        player.crouched = Boolean(msg.crouched);
        player.isLoud = Boolean(msg.isLoud);

        // Check proximity mines for enemy players / vehicles
        for (const [mineId, mine] of mines.entries()) {
          if (mine.ownerId === player.id) continue;
          const dist = Math.hypot(player.x - mine.x, player.y - mine.y, player.z - mine.z);
          if (dist < 2.8) {
            mines.delete(mineId);
            const owner = clients.get(mine.ownerId)?.player || null;
            const dmg = computeWeaponDamage('mine', player.vehicleId, 0);
            applyDamageToPlayer(owner, player, dmg, 'Proximity Mine');
            broadcast({ type: 'explosion', x: mine.x, y: mine.y, z: mine.z, radius: 5.5 });
          }
        }

        // Check supply station pickups & campfire resting
        for (const pickup of pickups.values()) {
          if (!pickup.active) continue;
          const d = Math.hypot(player.x - pickup.x, player.z - pickup.z);
          if (pickup.type === 'medkit' && d < 2.4 && player.hp < player.maxHp) {
            player.hp = Math.min(player.maxHp, player.hp + 45);
            pickup.active = false;
            pickup.respawnAt = Date.now() + 18000;
            sendTo(ws, { type: 'healed', hp: player.hp, source: 'Medkit' });
          } else if (pickup.type === 'campfire' && d < 3.5 && player.hp < player.maxHp) {
            player.hp = Math.min(player.maxHp, player.hp + 0.6);
          }
        }
        return;
      }

      if (msg.type === 'fire' && player.alive) {
        const weaponId = (typeof msg.weaponId === 'string' && msg.weaponId in WEAPONS
          ? msg.weaponId
          : player.weaponId) as WeaponId;
        const isSecondary = Boolean(msg.isSecondary);
        broadcast({
          type: 'player_fired',
          playerId: player.id,
          weaponId,
          vehicleId: player.vehicleId,
          isSecondary,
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
            const vSpec = VEHICLES[player.vehicleId];
            const dmg =
              player.vehicleId !== 'none'
                ? isSecondary
                  ? vSpec.missileDamage
                  : vSpec.damage
                : computeWeaponDamage(weaponId, target.vehicleId, dist);
            const label =
              player.vehicleId !== 'none'
                ? isSecondary
                  ? `${vSpec.name} Missile`
                  : vSpec.name
                : WEAPONS[weaponId].name;
            applyDamageToPlayer(player, target, dmg, label);
          }
        }
        return;
      }

      if (msg.type === 'fire_hit' && player.alive) {
        const weaponId = (typeof msg.weaponId === 'string' && msg.weaponId in WEAPONS
          ? msg.weaponId
          : player.weaponId) as WeaponId;
        const isSecondary = Boolean(msg.isSecondary);
        if (typeof msg.hitPlayerId === 'string') {
          const target = clients.get(msg.hitPlayerId)?.player;
          if (target && target.id !== player.id && target.alive) {
            const dist = Math.hypot(target.x - player.x, target.y - player.y, target.z - player.z);
            const maxRange = player.vehicleId !== 'none' ? 340 : WEAPONS[weaponId].range + 25;
            if (dist <= maxRange) {
              const vSpec = VEHICLES[player.vehicleId];
              const dmg =
                player.vehicleId !== 'none'
                  ? isSecondary
                    ? vSpec.missileDamage
                    : vSpec.damage
                  : computeWeaponDamage(weaponId, target.vehicleId, dist);
              const label =
                player.vehicleId !== 'none'
                  ? isSecondary
                    ? `${vSpec.name} Missile`
                    : vSpec.name
                  : WEAPONS[weaponId].name;
              applyDamageToPlayer(player, target, dmg, label);
            }
          }
        }
        return;
      }

      if (msg.type === 'explosion_hit' && player.alive) {
        const ex = Number(msg.x) || 0;
        const ey = Number(msg.y) || 0;
        const ez = Number(msg.z) || 0;
        const radius = Math.min(14, Math.max(2, Number(msg.radius) || 6));
        const isSecondary = Boolean(msg.isSecondary);
        const weaponId = (typeof msg.weaponId === 'string' && msg.weaponId in WEAPONS
          ? msg.weaponId
          : 'rpg') as WeaponId;

        broadcast({ type: 'explosion', x: ex, y: ey, z: ez, radius });

        for (const { player: other } of clients.values()) {
          if (!other.alive) continue;
          const dist = Math.hypot(other.x - ex, other.y - ey, other.z - ez);
          if (dist <= radius) {
            const falloff = 1 - dist / (radius + 0.5);
            const vSpec = VEHICLES[player.vehicleId];
            const base =
              player.vehicleId !== 'none'
                ? isSecondary
                  ? vSpec.missileDamage
                  : vSpec.damage
                : computeWeaponDamage(weaponId, other.vehicleId, 0);
            const dmg = Math.round(base * Math.max(0.35, falloff));
            if (other.id !== player.id || player.vehicleId === 'kamikaze_drone' || player.vehicleId === 'kamikaze_car') {
              applyDamageToPlayer(
                player,
                other,
                dmg,
                player.vehicleId !== 'none'
                  ? isSecondary
                    ? `${vSpec.name} Missile`
                    : vSpec.name
                  : WEAPONS[weaponId].name
              );
            }
          }
        }
        return;
      }

      if (msg.type === 'place_mine' && player.alive) {
        const mineId = crypto.randomUUID();
        const mx = Number(msg.x) || player.x;
        const mz = Number(msg.z) || player.z;
        mines.set(mineId, {
          id: mineId,
          ownerId: player.id,
          x: mx,
          y: groundHeightAt(mx, mz) + 0.08,
          z: mz,
        });
        if (mines.size > 40) {
          const oldest = mines.keys().next().value;
          if (oldest) mines.delete(oldest);
        }
        return;
      }

      if (msg.type === 'unlock_blackbox' && player.alive) {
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

      if (msg.type === 'unlock_whitebox' && player.alive) {
        const dist = Math.hypot(player.x - WHITEBOX_POS.x, player.z - WHITEBOX_POS.z);
        if (dist > 12) {
          sendTo(ws, {
            type: 'whitebox_result',
            ok: false,
            error: 'Move closer to the Whitebox Sanctuary to insert your 20 secret cards.',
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
            `${matchWinner.winnerName} opened the Whitebox — THE PRINCE OF THE GAME!`,
            'victory'
          );
          broadcast({ type: 'whitebox_opened', matchWinner });
        }
        return;
      }

      if (msg.type === 'reset_match') {
        matchWinner = null;
        mines.clear();
        resetPickups();
        for (const { ws: cws, player: cp } of clients.values()) {
          const spawn = getSpawnPosition(cp.vehicleId);
          cp.x = spawn.x;
          cp.y = spawn.y;
          cp.z = spawn.z;
          cp.hp = cp.maxHp;
          cp.alive = true;
          cp.cardsCollected = [];
          cp.score = 0;
          cp.kills = 0;
          sendTo(cws, {
            type: 'match_reset',
            x: spawn.x,
            y: spawn.y,
            z: spawn.z,
            yaw: spawn.yaw,
            hp: cp.hp,
          });
        }
        broadcast(buildStateSnapshot());
      }
    });

    ws.on('close', () => {
      clients.delete(id);
      broadcast(buildStateSnapshot());
    });
  });

  // Periodic server tick: respawn pickups and broadcast multiplayer state at 20Hz
  setInterval(() => {
    const now = Date.now();
    for (const pickup of pickups.values()) {
      if (!pickup.active && pickup.respawnAt > 0 && now >= pickup.respawnAt) {
        pickup.active = true;
        pickup.respawnAt = 0;
      }
    }
    if (clients.size > 0) {
      broadcast(buildStateSnapshot());
    }
  }, 50);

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
