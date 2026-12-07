import {
  ARMOR_MAX,
  CHINA_ROBOT_DOG_DURATION_MS,
  CHINA_ROBOT_DOG_MAX_HP,
  CHINA_ROBOT_DOG_SPEED,
  getDefaultWeaponForCountry,
  VEHICLES,
} from './rules.ts';
import {
  getStructureColliders,
  groundHeightAt,
  pickRandomSupplyNode,
  resolvePlayerWorldCollision,
  SPAWN_POINTS,
  SUPPLY_DROP_NODES,
  SUPPLY_STATIONS,
} from './worldLayout.ts';
import type {
  CountryCode,
  Gender,
  NetworkCompanion,
  NetworkPickup,
  NetworkPlayer,
  VehicleId,
  WeaponId,
} from './types.ts';

const ARENA_COLLIDERS = getStructureColliders();

export function createInitialArenaPickups(): NetworkPickup[] {
  const result: NetworkPickup[] = [];
  SUPPLY_STATIONS.forEach((st) => {
    result.push({
      id: st.id,
      type: st.type,
      x: st.x,
      y: groundHeightAt(st.x, st.z),
      z: st.z,
      active: true,
      respawnAt: 0,
    });
  });

  const shuffled = [...SUPPLY_DROP_NODES].sort(() => Math.random() - 0.5);
  const packageTypes: Array<'armor' | 'ammo' | 'medkit'> = [
    'armor',
    'armor',
    'armor',
    'armor',
    'armor',
    'armor',
    'ammo',
    'ammo',
    'ammo',
    'ammo',
    'ammo',
    'ammo',
    'ammo',
    'ammo',
    'medkit',
    'medkit',
    'medkit',
    'medkit',
  ];

  packageTypes.forEach((pType, idx) => {
    const node = shuffled[idx % shuffled.length];
    result.push({
      id: `pkg_${idx + 1}`,
      type: pType,
      x: node.x,
      y: groundHeightAt(node.x, node.z),
      z: node.z,
      active: true,
      respawnAt: 0,
    });
  });

  return result;
}

export function pickInitialSpawn(vehicleId: VehicleId) {
  const sp = SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)];
  const x = sp.x + (Math.random() - 0.5) * 6;
  const z = sp.z + (Math.random() - 0.5) * 6;
  const v = VEHICLES[vehicleId] || VEHICLES.none;
  const y =
    v.minAltitude > 0
      ? groundHeightAt(x, z) + Math.max(v.minAltitude + 8, 16)
      : groundHeightAt(x, z);
  return { x, y, z, yaw: sp.yaw };
}

export function createLocalOperativePlayer(params: {
  id: string;
  name: string;
  gender: Gender;
  country: CountryCode;
  isAdmin: boolean;
  vehicleId: VehicleId;
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
}): NetworkPlayer {
  const spawn =
    params.x !== undefined && params.y !== undefined && params.z !== undefined
      ? { x: params.x, y: params.y, z: params.z, yaw: params.yaw ?? 0 }
      : pickInitialSpawn(params.vehicleId);
  const effectiveVehicle: VehicleId = params.isAdmin ? params.vehicleId : 'none';
  const vSpec = VEHICLES[effectiveVehicle] || VEHICLES.none;
  const weaponId: WeaponId = getDefaultWeaponForCountry(params.country);

  return {
    id: params.id,
    name: params.name || (params.isAdmin ? '' : 'Operative'),
    gender: params.gender,
    country: params.country,
    isAdmin: params.isAdmin,
    vehicleId: effectiveVehicle,
    weaponId,
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: spawn.yaw,
    pitch: 0,
    bankRoll: 0,
    crouched: false,
    isLoud: false,
    hp: vSpec.maxHp,
    maxHp: vSpec.maxHp,
    armor: 0,
    maxArmor: ARMOR_MAX,
    alive: true,
    inFpvDrone: false,
    inRobotDog: false,
    score: 0,
    kills: 0,
    cardsCollected: [],
  };
}

export function applyLocalSupplyPickup(
  pickup: NetworkPickup,
  player: NetworkPlayer,
  now = Date.now(),
  wwiiiActive = false
): { collected: boolean; refillAll: boolean } {
  if (!pickup.active || player.vehicleId !== 'none') {
    return { collected: false, refillAll: false };
  }
  if (wwiiiActive && pickup.type !== 'ammo') {
    return { collected: false, refillAll: false };
  }

  let refillAll = false;
  if (pickup.type === 'armor') {
    player.armor = player.maxArmor || ARMOR_MAX;
  } else if (pickup.type === 'ammo') {
    refillAll = true;
  } else if (pickup.type === 'medkit') {
    player.hp = Math.min(player.maxHp, player.hp + 50);
  } else {
    return { collected: false, refillAll: false };
  }

  pickup.active = false;
  pickup.respawnAt = now + 12000 + Math.floor(Math.random() * 8000);
  return { collected: true, refillAll };
}

export function respawnDueArenaPickups(
  pickups: NetworkPickup[],
  now = Date.now(),
  wwiiiActive = false
): boolean {
  let changed = false;
  for (const p of pickups) {
    if (wwiiiActive && p.type !== 'ammo') {
      if (p.active) {
        p.active = false;
        p.respawnAt = 0;
        changed = true;
      }
      continue;
    }
    if (p.type !== 'campfire' && !p.active && p.respawnAt > 0 && now >= p.respawnAt) {
      const occupied = pickups
        .filter((other) => other.id !== p.id && other.type !== 'campfire' && other.active)
        .map((other) => ({ x: other.x, z: other.z }));
      const nextNode = pickRandomSupplyNode(occupied);
      p.x = nextNode.x;
      p.z = nextNode.z;
      p.y = groundHeightAt(nextNode.x, nextNode.z);
      p.active = true;
      p.respawnAt = 0;
      changed = true;
    }
  }
  return changed;
}

export function createLocalCompanion(owner: NetworkPlayer, now = Date.now()): NetworkCompanion {
  const fwdX = -Math.sin(owner.yaw);
  const fwdZ = -Math.cos(owner.yaw);
  const spawnX = owner.x + fwdX * 2.2;
  const spawnZ = owner.z + fwdZ * 2.2;
  const resolved = resolvePlayerWorldCollision(spawnX, spawnZ, 0.52, ARENA_COLLIDERS, owner.y);
  return {
    id: `dog_${owner.id}`,
    ownerId: owner.id,
    ownerName: owner.name || 'Operative',
    country: owner.country,
    x: resolved.x,
    y: groundHeightAt(resolved.x, resolved.z),
    z: resolved.z,
    yaw: owner.yaw,
    pitch: 0,
    hp: CHINA_ROBOT_DOG_MAX_HP,
    maxHp: CHINA_ROBOT_DOG_MAX_HP,
    expiresAt: now + CHINA_ROBOT_DOG_DURATION_MS,
    moving: false,
  };
}

export function stepRemoteRobotDog(
  dog: { x: number; y: number; z: number; vy: number; yaw: number; moving: boolean },
  input: { forward: number; strafe: number; boost: boolean; jumpPressed: boolean },
  dt: number
): void {
  const fwdX = -Math.sin(dog.yaw);
  const fwdZ = -Math.cos(dog.yaw);
  const rightX = Math.cos(dog.yaw);
  const rightZ = -Math.sin(dog.yaw);

  const moveX = fwdX * input.forward + rightX * input.strafe;
  const moveZ = fwdZ * input.forward + rightZ * input.strafe;
  const mag = Math.hypot(moveX, moveZ);
  const speed = input.boost ? CHINA_ROBOT_DOG_SPEED * 1.38 : CHINA_ROBOT_DOG_SPEED;

  if (mag > 0.01) {
    const step = Math.min(1, mag) * speed * dt;
    const nextX = dog.x + (moveX / mag) * step;
    const nextZ = dog.z + (moveZ / mag) * step;
    const resolved = resolvePlayerWorldCollision(nextX, nextZ, 0.56, ARENA_COLLIDERS, dog.y);
    dog.x = resolved.x;
    dog.z = resolved.z;
    dog.moving = true;
  } else {
    dog.moving = false;
  }

  const gh = groundHeightAt(dog.x, dog.z);
  if (input.jumpPressed && dog.y <= gh + 0.08) {
    dog.vy = 7.4;
  }
  dog.vy -= 21 * dt;
  dog.y += dog.vy * dt;
  if (dog.y <= gh) {
    dog.y = gh;
    dog.vy = 0;
  }
}
