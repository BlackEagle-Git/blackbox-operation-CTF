import type { CountryCode, SkinSpec, VehicleId, VehicleSpec, WeaponId, WeaponSpec } from './types.ts';

export function abbreviatePlayerName(rawName: string, allowEmpty = false): string {
  const trimmed = rawName.trim().replace(/\s+/g, ' ');
  if (!trimmed) {
    return allowEmpty ? '' : 'Operative';
  }
  const parts = trimmed.split(' ').filter(Boolean);
  const first = parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase();
  if (parts.length === 1) {
    return first.slice(0, 18);
  }
  const lastInitial = parts[parts.length - 1].charAt(0).toUpperCase();
  return `${first.slice(0, 14)} .${lastInitial}`;
}

export const SKINS: Record<CountryCode, SkinSpec> = {
  usa: {
    country: 'usa',
    label: 'USA Tactical',
    primaryHex: '#4b5542',
    secondaryHex: '#2f362b',
    accentHex: '#b4945a',
  },
  russia: {
    country: 'russia',
    label: 'Russian EMR',
    primaryHex: '#354937',
    secondaryHex: '#222f24',
    accentHex: '#7d8a68',
  },
  china: {
    country: 'china',
    label: 'Chinese Type-21',
    primaryHex: '#3d4c3e',
    secondaryHex: '#29332b',
    accentHex: '#8d967d',
  },
  algeria: {
    country: 'algeria',
    label: 'Algerian Desert-Wood',
    primaryHex: '#5c533c',
    secondaryHex: '#383427',
    accentHex: '#c29b61',
  },
  uk: {
    country: 'uk',
    label: 'British MTP',
    primaryHex: '#585341',
    secondaryHex: '#383529',
    accentHex: '#9d916d',
  },
};

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  ak47: {
    id: 'ak47',
    name: 'AK-47',
    role: 'Heavy Assault · 7.62mm',
    slot: 1,
    damage: 28,
    vehicleMultiplier: 0.7,
    fireRateMs: 115,
    magSize: 30,
    reloadMs: 1650,
    spread: 0.018,
    pellets: 1,
    range: 140,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 56,
    color: '#c2803e',
  },
  m4: {
    id: 'm4',
    name: 'M4A1',
    role: 'Tactical Carbine · 5.56mm',
    slot: 2,
    damage: 24,
    vehicleMultiplier: 0.65,
    fireRateMs: 92,
    magSize: 30,
    reloadMs: 1450,
    spread: 0.011,
    pellets: 1,
    range: 145,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 52,
    color: '#6b7280',
  },
  m16: {
    id: 'm16',
    name: 'M16A4',
    role: 'Precision Rifle · Long Barrel',
    slot: 3,
    damage: 32,
    vehicleMultiplier: 0.75,
    fireRateMs: 140,
    magSize: 30,
    reloadMs: 1550,
    spread: 0.007,
    pellets: 1,
    range: 165,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 48,
    color: '#475569',
  },
  scar: {
    id: 'scar',
    name: 'SCAR-H',
    role: 'Battle Rifle · Armor Piercing',
    slot: 4,
    damage: 36,
    vehicleMultiplier: 1.0,
    fireRateMs: 155,
    magSize: 20,
    reloadMs: 1600,
    spread: 0.008,
    pellets: 1,
    range: 170,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 46,
    color: '#b4945a',
  },
  shotgun: {
    id: 'shotgun',
    name: 'SPAS-12',
    role: 'Breacher Shotgun · 12-Gauge',
    slot: 5,
    damage: 16,
    vehicleMultiplier: 0.6,
    fireRateMs: 650,
    magSize: 8,
    reloadMs: 1900,
    spread: 0.068,
    pellets: 8,
    range: 48,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 60,
    color: '#374151',
  },
  awm: {
    id: 'awm',
    name: 'AWM',
    role: 'Bolt Sniper · .338 Lapua',
    slot: 6,
    damage: 96,
    vehicleMultiplier: 1.35,
    fireRateMs: 1150,
    magSize: 5,
    reloadMs: 2200,
    spread: 0.001,
    pellets: 1,
    range: 260,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 22,
    color: '#4d6b45',
  },
  barrett: {
    id: 'barrett',
    name: 'Barrett M82',
    role: 'Anti-Materiel · .50 BMG',
    slot: 7,
    damage: 110,
    vehicleMultiplier: 2.2,
    fireRateMs: 950,
    magSize: 10,
    reloadMs: 2400,
    spread: 0.002,
    pellets: 1,
    range: 280,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 24,
    color: '#334155',
  },
  rpg: {
    id: 'rpg',
    name: 'RPG-7',
    role: 'Rocket Launcher · High Explosive',
    slot: 8,
    damage: 140,
    vehicleMultiplier: 2.4,
    fireRateMs: 1400,
    magSize: 3,
    reloadMs: 2500,
    spread: 0.004,
    pellets: 1,
    range: 200,
    projectileSpeed: 68,
    splashRadius: 7.5,
    zoomFov: 52,
    color: '#8a613b',
  },
  aa: {
    id: 'aa',
    name: 'Stinger AA',
    role: 'Anti-Aircraft · Air Interceptor',
    slot: 9,
    damage: 75,
    vehicleMultiplier: 3.4,
    fireRateMs: 1200,
    magSize: 4,
    reloadMs: 2300,
    spread: 0.002,
    pellets: 1,
    range: 320,
    projectileSpeed: 98,
    splashRadius: 6.5,
    zoomFov: 40,
    color: '#4f6443',
  },
  mine: {
    id: 'mine',
    name: 'Prox Mine',
    role: 'Anti-Vehicle / Trap Charge',
    slot: 0,
    damage: 185,
    vehicleMultiplier: 2.6,
    fireRateMs: 700,
    magSize: 3,
    reloadMs: 2200,
    spread: 0,
    pellets: 0,
    range: 4,
    projectileSpeed: 0,
    splashRadius: 5.5,
    zoomFov: 68,
    color: '#ef4444',
  },
};

export const WEAPON_ORDER: WeaponId[] = [
  'ak47',
  'm4',
  'm16',
  'scar',
  'shotgun',
  'awm',
  'barrett',
  'rpg',
  'aa',
  'mine',
];

export const ADMIN_VEHICLES: VehicleId[] = [
  'none',
  'f35',
  'mig29',
  'su30',
  'su57',
  'blackhawk',
  'armed_drone',
  'kamikaze_drone',
  'kamikaze_car',
];

export const VEHICLES: Record<VehicleId, VehicleSpec> = {
  none: {
    id: 'none',
    name: 'Infantry Operative',
    category: 'ground',
    maxHp: 100,
    speed: 9.2,
    minSpeed: 0,
    cruiseSpeed: 8.4,
    maxSpeed: 12.6,
    turnRate: 0,
    minAltitude: 0,
    maxAltitude: 0,
    weaponName: 'Standard Arsenal',
    secondaryWeaponName: 'Scope / Optic',
    damage: 0,
    missileDamage: 0,
    fireRateMs: 100,
    missileCooldownMs: 0,
    missileCapacity: 0,
    splashRadius: 0,
    missileSplashRadius: 0,
    isKamikaze: false,
    scale: 1,
  },
  f35: {
    id: 'f35',
    name: 'F-35 Lightning II',
    category: 'jet',
    maxHp: 490,
    speed: 50,
    minSpeed: 28,
    cruiseSpeed: 48,
    maxSpeed: 84,
    turnRate: 1.55,
    minAltitude: 12,
    maxAltitude: 105,
    weaponName: '25mm GAU-22/A Cannon',
    secondaryWeaponName: 'AIM-120 / JDAM Salvo',
    damage: 42,
    missileDamage: 160,
    fireRateMs: 85,
    missileCooldownMs: 3200,
    missileCapacity: 4,
    splashRadius: 2.8,
    missileSplashRadius: 10.0,
    isKamikaze: false,
    scale: 1.42,
  },
  mig29: {
    id: 'mig29',
    name: 'MiG-29 Fulcrum',
    category: 'jet',
    maxHp: 420,
    speed: 48,
    minSpeed: 26,
    cruiseSpeed: 45,
    maxSpeed: 78,
    turnRate: 1.72,
    minAltitude: 11,
    maxAltitude: 98,
    weaponName: '30mm GSh-30-1 Cannon',
    secondaryWeaponName: 'R-73 / S-8 Rocket',
    damage: 38,
    missileDamage: 140,
    fireRateMs: 95,
    missileCooldownMs: 3400,
    missileCapacity: 4,
    splashRadius: 2.6,
    missileSplashRadius: 9.0,
    isKamikaze: false,
    scale: 1.4,
  },
  su30: {
    id: 'su30',
    name: 'Su-30 Flanker',
    category: 'jet',
    maxHp: 480,
    speed: 47,
    minSpeed: 25,
    cruiseSpeed: 45,
    maxSpeed: 80,
    turnRate: 1.85,
    minAltitude: 11,
    maxAltitude: 102,
    weaponName: '30mm Twin Autocannon',
    secondaryWeaponName: 'Kh-29 Air-to-Ground',
    damage: 40,
    missileDamage: 165,
    fireRateMs: 100,
    missileCooldownMs: 3600,
    missileCapacity: 4,
    splashRadius: 3.0,
    missileSplashRadius: 10.5,
    isKamikaze: false,
    scale: 1.5,
  },
  su57: {
    id: 'su57',
    name: 'Su-57 Felon',
    category: 'jet',
    maxHp: 530,
    speed: 52,
    minSpeed: 28,
    cruiseSpeed: 50,
    maxSpeed: 88,
    turnRate: 1.92,
    minAltitude: 12,
    maxAltitude: 112,
    weaponName: '30mm 9A1-4071K Cannon',
    secondaryWeaponName: 'Kh-59 Stealth Missile',
    damage: 44,
    missileDamage: 175,
    fireRateMs: 88,
    missileCooldownMs: 3100,
    missileCapacity: 4,
    splashRadius: 2.8,
    missileSplashRadius: 10.5,
    isKamikaze: false,
    scale: 1.45,
  },
  blackhawk: {
    id: 'blackhawk',
    name: 'UH-60 Black Hawk',
    category: 'helicopter',
    maxHp: 390,
    speed: 24,
    minSpeed: 0,
    cruiseSpeed: 18,
    maxSpeed: 31,
    turnRate: 1.9,
    minAltitude: 4.5,
    maxAltitude: 72,
    weaponName: 'Dual M134 Minigun',
    secondaryWeaponName: 'Hydra-70 Rocket Pod',
    damage: 22,
    missileDamage: 130,
    fireRateMs: 68,
    missileCooldownMs: 2800,
    missileCapacity: 4,
    splashRadius: 1.8,
    missileSplashRadius: 8.5,
    isKamikaze: false,
    scale: 1.38,
  },
  armed_drone: {
    id: 'armed_drone',
    name: 'MQ-9 Armed Drone',
    category: 'drone',
    maxHp: 165,
    speed: 24,
    minSpeed: 0,
    cruiseSpeed: 18,
    maxSpeed: 28,
    turnRate: 2.6,
    minAltitude: 4.5,
    maxAltitude: 78,
    weaponName: '20mm Turret Cannon',
    secondaryWeaponName: 'AGM-114 Hellfire',
    damage: 32,
    missileDamage: 145,
    fireRateMs: 190,
    missileCooldownMs: 3600,
    missileCapacity: 2,
    splashRadius: 2.4,
    missileSplashRadius: 8.5,
    isKamikaze: false,
    scale: 0.96,
  },
  kamikaze_drone: {
    id: 'kamikaze_drone',
    name: 'FPV Kamikaze Drone',
    category: 'drone',
    maxHp: 75,
    speed: 30,
    minSpeed: 0,
    cruiseSpeed: 24,
    maxSpeed: 38,
    turnRate: 3.4,
    minAltitude: 1.2,
    maxAltitude: 65,
    weaponName: 'C4 Warhead Detonation',
    secondaryWeaponName: 'Impact Fuse',
    damage: 175,
    missileDamage: 175,
    fireRateMs: 500,
    missileCooldownMs: 0,
    missileCapacity: 0,
    splashRadius: 9.5,
    missileSplashRadius: 9.5,
    isKamikaze: true,
    scale: 0.68,
  },
  kamikaze_car: {
    id: 'kamikaze_car',
    name: 'Kamikaze RC Bot',
    category: 'ground',
    maxHp: 95,
    speed: 21,
    minSpeed: -11,
    cruiseSpeed: 14,
    maxSpeed: 23,
    turnRate: 2.45,
    minAltitude: 0,
    maxAltitude: 0,
    weaponName: 'Remote Satchel Detonation',
    secondaryWeaponName: 'Turbo Dash',
    damage: 180,
    missileDamage: 180,
    fireRateMs: 500,
    missileCooldownMs: 0,
    missileCapacity: 0,
    splashRadius: 9.5,
    missileSplashRadius: 9.5,
    isKamikaze: true,
    scale: 0.58,
  },
};

export function computeWeaponDamage(
  weaponId: WeaponId,
  targetVehicle: VehicleId,
  distance: number
): number {
  const spec = WEAPONS[weaponId];
  const base = spec.damage;
  const falloff =
    weaponId === 'shotgun'
      ? Math.max(0.25, 1 - distance / spec.range)
      : Math.max(0.55, 1 - (distance / spec.range) * 0.45);
  const mult = targetVehicle === 'none' ? 1 : spec.vehicleMultiplier;
  return Math.round(base * falloff * mult);
}

export function canUnlockWhitebox(collectedCardIds: number[]): boolean {
  const unique = new Set(collectedCardIds.filter((id) => id >= 1 && id <= 20));
  return unique.size >= 20;
}

export function isThirdPersonVehicle(vehicleId: VehicleId): boolean {
  return vehicleId !== 'none';
}

export function getVehicleChaseCameraOffset(vehicleId: VehicleId): {
  back: number;
  up: number;
  lookAhead: number;
} {
  if (vehicleId === 'f35' || vehicleId === 'mig29' || vehicleId === 'su30' || vehicleId === 'su57') {
    return { back: 14.2, up: 4.0, lookAhead: 34 };
  }
  if (vehicleId === 'blackhawk') {
    return { back: 12.2, up: 3.8, lookAhead: 24 };
  }
  if (vehicleId === 'armed_drone' || vehicleId === 'kamikaze_drone') {
    return { back: 4.5, up: 1.75, lookAhead: 15 };
  }
  if (vehicleId === 'kamikaze_car') {
    return { back: 3.8, up: 1.6, lookAhead: 12 };
  }
  return { back: 0, up: 1.65, lookAhead: 10 };
}

export interface BallisticProfile {
  muzzleSpeed: number;
  gravity: number;
  tracerColor: number;
  tracerLength: number;
  tracerRadius: number;
}

export function getWeaponBallistics(weaponId: WeaponId): BallisticProfile {
  switch (weaponId) {
    case 'ak47':
      return { muzzleSpeed: 168, gravity: 5.2, tracerColor: 0xfbbf24, tracerLength: 2.0, tracerRadius: 0.032 };
    case 'm4':
      return { muzzleSpeed: 178, gravity: 4.8, tracerColor: 0xfde047, tracerLength: 1.9, tracerRadius: 0.028 };
    case 'm16':
      return { muzzleSpeed: 196, gravity: 4.1, tracerColor: 0xfef08a, tracerLength: 2.1, tracerRadius: 0.028 };
    case 'scar':
      return { muzzleSpeed: 186, gravity: 4.6, tracerColor: 0xf59e0b, tracerLength: 2.2, tracerRadius: 0.034 };
    case 'shotgun':
      return { muzzleSpeed: 118, gravity: 8.2, tracerColor: 0xfb923c, tracerLength: 1.15, tracerRadius: 0.025 };
    case 'awm':
      return { muzzleSpeed: 265, gravity: 2.5, tracerColor: 0xfffbeb, tracerLength: 3.2, tracerRadius: 0.036 };
    case 'barrett':
      return { muzzleSpeed: 290, gravity: 2.1, tracerColor: 0xfef08a, tracerLength: 3.6, tracerRadius: 0.044 };
    case 'rpg':
      return { muzzleSpeed: 68, gravity: 3.6, tracerColor: 0xf97316, tracerLength: 1.1, tracerRadius: 0.08 };
    case 'aa':
      return { muzzleSpeed: 98, gravity: 0.8, tracerColor: 0x38bdf8, tracerLength: 1.4, tracerRadius: 0.075 };
    default:
      return { muzzleSpeed: 0, gravity: 0, tracerColor: 0xef4444, tracerLength: 0, tracerRadius: 0 };
  }
}

export const SNIPER_ZOOM_LEVELS = [
  { label: '6x', fov: 22 },
  { label: '12x', fov: 12 },
  { label: '18x', fov: 7.2 },
] as const;

export function getScopeZoomSpec(
  weaponId: WeaponId,
  zoomStep: number
): { isSniperOptic: boolean; fov: number; magLabel: string } {
  if (weaponId === 'awm' || weaponId === 'barrett') {
    const idx = ((zoomStep % SNIPER_ZOOM_LEVELS.length) + SNIPER_ZOOM_LEVELS.length) % SNIPER_ZOOM_LEVELS.length;
    const lvl = SNIPER_ZOOM_LEVELS[idx];
    return { isSniperOptic: true, fov: lvl.fov, magLabel: lvl.label };
  }
  return { isSniperOptic: false, fov: WEAPONS[weaponId].zoomFov, magLabel: '1.5x' };
}

export function isOperativeLoud(params: {
  vehicleId: VehicleId;
  sprinting: boolean;
  crouched: boolean;
  msSinceLastShot: number;
  movingSpeed: number;
}): boolean {
  if (params.vehicleId !== 'none') return true;
  if (params.msSinceLastShot < 3200) return true;
  if (params.sprinting && params.movingSpeed > 1.2) return true;
  if (!params.crouched && params.movingSpeed > 6.5) return true;
  return false;
}

export function getCompassHeading(yaw: number): { degrees: number; cardinal: string } {
  // In Three.js, yaw = 0 faces -Z (North = 0°); rotating yaw positive turns left toward West (-X = 270°)
  const rawDeg = ((-yaw * 180) / Math.PI) % 360;
  const degrees = Math.round((rawDeg + 360) % 360) % 360;
  const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const cardinal = cardinals[Math.round(degrees / 45) % 8];
  return { degrees, cardinal };
}

