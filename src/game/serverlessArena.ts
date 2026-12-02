import {
  ARMOR_MAX,
  CHINA_HUMANOID_DURATION_MS,
  CHINA_HUMANOID_MAX_HP,
  CHINA_HUMANOID_RANGE,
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
    yaw: spawn.yaw,
    pitch: 0,
    crouched: false,
    isLoud: false,
    hp: vSpec.maxHp,
    maxHp: vSpec.maxHp,
    armor: 0,
    maxArmor: ARMOR_MAX,
    alive: true,
    inFpvDrone: false,
    score: 0,
    kills: 0,
    cardsCollected: [],
  };
}

export function applyLocalSupplyPickup(
  pickup: NetworkPickup,
  player: NetworkPlayer,
  now = Date.now()
): { collected: boolean; refillAll: boolean } {
  if (!pickup.active || player.vehicleId !== 'none') {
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

export function respawnDueArenaPickups(pickups: NetworkPickup[], now = Date.now()): boolean {
  let changed = false;
  for (const p of pickups) {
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
  const spawnX = owner.x + Math.cos(owner.yaw) * 2.2;
  const spawnZ = owner.z - Math.sin(owner.yaw) * 2.2;
  const resolved = resolvePlayerWorldCollision(spawnX, spawnZ, 0.55, ARENA_COLLIDERS);
  return {
    id: `comp_${owner.id}`,
    ownerId: owner.id,
    ownerName: owner.name || 'Operative',
    country: owner.country,
    x: resolved.x,
    y: groundHeightAt(resolved.x, resolved.z),
    z: resolved.z,
    yaw: owner.yaw,
    hp: CHINA_HUMANOID_MAX_HP,
    maxHp: CHINA_HUMANOID_MAX_HP,
    expiresAt: now + CHINA_HUMANOID_DURATION_MS,
  };
}

export function stepLocalCompanion(
  comp: NetworkCompanion,
  owner: NetworkPlayer,
  hostilePlayers: NetworkPlayer[],
  dt: number
): void {
  const flankX = owner.x + Math.cos(owner.yaw) * 2.5 - Math.sin(owner.yaw) * 1.4;
  const flankZ = owner.z - Math.sin(owner.yaw) * 2.5 - Math.cos(owner.yaw) * 1.4;
  const dxOwner = flankX - comp.x;
  const dzOwner = flankZ - comp.z;
  const distOwner = Math.hypot(dxOwner, dzOwner);

  if (distOwner > 2.2) {
    const step = Math.min(distOwner, (distOwner > 18 ? 10.5 : 7.4) * dt);
    const nextX = comp.x + (dxOwner / distOwner) * step;
    const nextZ = comp.z + (dzOwner / distOwner) * step;
    const resolved = resolvePlayerWorldCollision(nextX, nextZ, 0.55, ARENA_COLLIDERS);
    comp.x = resolved.x;
    comp.z = resolved.z;
  }
  comp.y = groundHeightAt(comp.x, comp.z);

  let bestTarget: NetworkPlayer | null = null;
  let bestDist = CHINA_HUMANOID_RANGE;
  for (const other of hostilePlayers) {
    if (!other.alive || other.id === owner.id) continue;
    const d = Math.hypot(other.x - comp.x, other.y - comp.y, other.z - comp.z);
    if (d < bestDist) {
      bestDist = d;
      bestTarget = other;
    }
  }

  if (bestTarget) {
    comp.yaw = Math.atan2(-(bestTarget.x - comp.x), -(bestTarget.z - comp.z));
  } else {
    comp.yaw = owner.yaw;
  }
}
