import type { CountryCode, PeekStance, SkinSpec, VehicleId, VehicleSpec, WeaponId, WeaponSpec } from './types.ts';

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
  const lastToken = parts[parts.length - 1].replace(/^\.+/, '');
  const lastInitial = (lastToken || parts[parts.length - 1]).charAt(0).toUpperCase();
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

export const SESSION_RULE_AGREEMENT =
  "you can't quit the game session until it ends, choosing your military force is only once per session game";

export const EVIL_EYES_COOLDOWN_MS = 10 * 1000; // 10 seconds for Algeria
export const EVIL_EYES_FREEZE_MS = 10 * 1000; // 10 seconds petrification freeze
export const EVIL_EYES_RANGE = 62;
export const EVIL_EYES_SPEED = 32;
export const COUNTRY_SPECIAL_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes for USA, Russia, China, UK
export const USA_UAV_RADIUS = 58;
export const USA_F35_STRIKE_RADIUS = 20;
export const USA_F35_STRIKE_DAMAGE = 240;
export const RUSSIA_CRUISE_RADIUS = 25;
export const RUSSIA_CRUISE_DAMAGE = 260;
export const CHINA_ROBOT_DOG_DURATION_MS = 75 * 1000;
export const CHINA_ROBOT_DOG_MAX_HP = 240;
export const CHINA_ROBOT_DOG_SPEED = 11.8;
export const CHINA_ROBOT_DOG_DAMAGE = 30;
export const CHINA_ROBOT_DOG_FIRE_RATE_MS = 155;
export const UK_FPV_MAX_DURATION_MS = 45 * 1000;
export const UK_FPV_BLAST_RADIUS = 13;
export const UK_FPV_BLAST_DAMAGE = 240;
export const UK_FPV_SPEED = 42;
export const ARMOR_MAX = 100;

export interface RespawnSpec {
  seconds: number;
  ms: number;
  message: string;
}

export function getCountryRespawnSpec(country: CountryCode): RespawnSpec {
  if (country === 'china') {
    return {
      seconds: 30,
      ms: 30 * 1000,
      message: "they are 2 billion that's why you can respawn so fast",
    };
  }
  if (country === 'algeria') {
    return {
      seconds: 10,
      ms: 10 * 1000,
      message: 'because you love to make family and we raise kids a lot',
    };
  }
  return {
    seconds: 60,
    ms: 60 * 1000,
    message: '',
  };
}

export interface CountrySpecialSpec {
  id: 'uav_f35' | 'sat_cruise' | 'robot_dog' | 'fpv_kamikaze' | 'evil_eyes';
  label: string;
  shortTag: string;
  cooldownMs: number;
  description: string;
}

export function getCountrySpecialSpec(country: CountryCode): CountrySpecialSpec {
  switch (country) {
    case 'usa':
      return {
        id: 'uav_f35',
        label: 'UAV F-35 Strike',
        shortTag: 'UAV',
        cooldownMs: COUNTRY_SPECIAL_COOLDOWN_MS,
        description: 'Scout local arena around you from UAV sky view and click to summon an F-35 strike',
      };
    case 'russia':
      return {
        id: 'sat_cruise',
        label: 'Satellite Cruise Missile',
        shortTag: 'SAT',
        cooldownMs: COUNTRY_SPECIAL_COOLDOWN_MS,
        description: 'Watch entire map from orbital satellite camera and launch a Cruise Missile strike',
      };
    case 'china':
      return {
        id: 'robot_dog',
        label: 'Remote Robot Dog',
        shortTag: 'DOG',
        cooldownMs: COUNTRY_SPECIAL_COOLDOWN_MS,
        description: 'Control an armed 3D PLA Unitree B1 Robot Dog remotely in 3rd-person view',
      };
    case 'uk':
      return {
        id: 'fpv_kamikaze',
        label: 'FPV Kamikaze',
        shortTag: 'FPV',
        cooldownMs: COUNTRY_SPECIAL_COOLDOWN_MS,
        description: 'Hide and pilot a remote FPV Kamikaze drone; returns control to shooter on impact',
      };
    case 'algeria':
    default:
      return {
        id: 'evil_eyes',
        label: 'Evil Eyes',
        shortTag: 'EYE',
        cooldownMs: EVIL_EYES_COOLDOWN_MS,
        description: '10s petrification freeze projectile (dodgeable)',
      };
  }
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  // === RUSSIAN & ALGERIAN ARSENAL ===
  ak47: {
    id: 'ak47',
    name: 'AK-47',
    role: 'Russian Assault · 7.62×39mm',
    slot: 1,
    damage: 33,
    vehicleMultiplier: 0.78,
    fireRateMs: 112,
    magSize: 30,
    reloadMs: 1650,
    spread: 0.017,
    pellets: 1,
    range: 145,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 56,
    color: '#c2803e',
  },
  ak74m: {
    id: 'ak74m',
    name: 'AK-74M',
    role: 'Russian Service Rifle · 5.45mm',
    slot: 2,
    damage: 27,
    vehicleMultiplier: 0.68,
    fireRateMs: 94,
    magSize: 30,
    reloadMs: 1500,
    spread: 0.011,
    pellets: 1,
    range: 155,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 52,
    color: '#374151',
  },
  saiga12: {
    id: 'saiga12',
    name: 'Saiga-12K',
    role: 'Russian Semi-Auto 12-Gauge',
    slot: 3,
    damage: 19,
    vehicleMultiplier: 0.62,
    fireRateMs: 420,
    magSize: 8,
    reloadMs: 1850,
    spread: 0.064,
    pellets: 8,
    range: 46,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 60,
    color: '#1f2937',
  },
  svd: {
    id: 'svd',
    name: 'SVD Dragunov',
    role: 'Russian Sniper · 7.62×54mmR',
    slot: 4,
    damage: 75,
    vehicleMultiplier: 1.9,
    fireRateMs: 680,
    magSize: 10,
    reloadMs: 2100,
    spread: 0.0014,
    pellets: 1,
    range: 265,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 22,
    color: '#855836',
    isSniper: true,
  },
  rpg: {
    id: 'rpg',
    name: 'RPG-7',
    role: 'Russian Anti-Armor Rocket',
    slot: 5,
    damage: 215,
    vehicleMultiplier: 2.6,
    fireRateMs: 1400,
    magSize: 3,
    reloadMs: 2450,
    spread: 0.004,
    pellets: 1,
    range: 205,
    projectileSpeed: 72,
    splashRadius: 8.5,
    zoomFov: 52,
    color: '#8a613b',
  },
  igla: {
    id: 'igla',
    name: '9K38 Igla',
    role: 'Russian Anti-Aircraft SAM',
    slot: 6,
    damage: 105,
    vehicleMultiplier: 3.6,
    fireRateMs: 1200,
    magSize: 4,
    reloadMs: 2250,
    spread: 0.002,
    pellets: 1,
    range: 325,
    projectileSpeed: 102,
    splashRadius: 7.5,
    zoomFov: 40,
    color: '#3f523a',
  },

  // === AMERICAN (USA) ARSENAL ===
  m4: {
    id: 'm4',
    name: 'M4A1',
    role: 'US SOCOM Carbine · 5.56mm',
    slot: 1,
    damage: 27,
    vehicleMultiplier: 0.68,
    fireRateMs: 90,
    magSize: 30,
    reloadMs: 1450,
    spread: 0.011,
    pellets: 1,
    range: 150,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 52,
    color: '#6b7280',
  },
  m16: {
    id: 'm16',
    name: 'M16A4',
    role: 'USMC Precision Rifle · 5.56mm',
    slot: 2,
    damage: 31,
    vehicleMultiplier: 0.74,
    fireRateMs: 135,
    magSize: 30,
    reloadMs: 1550,
    spread: 0.007,
    pellets: 1,
    range: 168,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 48,
    color: '#475569',
  },
  scar: {
    id: 'scar',
    name: 'SCAR-H Mk17',
    role: 'US Heavy Battle Rifle · 7.62mm',
    slot: 3,
    damage: 38,
    vehicleMultiplier: 1.05,
    fireRateMs: 152,
    magSize: 20,
    reloadMs: 1600,
    spread: 0.008,
    pellets: 1,
    range: 175,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 46,
    color: '#b4945a',
  },
  m1014: {
    id: 'm1014',
    name: 'M1014',
    role: 'USMC Tactical Shotgun · 12G',
    slot: 4,
    damage: 19,
    vehicleMultiplier: 0.62,
    fireRateMs: 430,
    magSize: 8,
    reloadMs: 1850,
    spread: 0.064,
    pellets: 8,
    range: 48,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 60,
    color: '#374151',
  },
  barrett: {
    id: 'barrett',
    name: 'Barrett M82A1',
    role: 'US Anti-Materiel · .50 BMG',
    slot: 5,
    damage: 95,
    vehicleMultiplier: 2.85,
    fireRateMs: 940,
    magSize: 10,
    reloadMs: 2400,
    spread: 0.0006,
    pellets: 1,
    range: 285,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 22,
    color: '#334155',
    isSniper: true,
  },
  aa: {
    id: 'aa',
    name: 'FIM-92 Stinger',
    role: 'US Anti-Aircraft Interceptor',
    slot: 6,
    damage: 105,
    vehicleMultiplier: 3.6,
    fireRateMs: 1200,
    magSize: 4,
    reloadMs: 2300,
    spread: 0.002,
    pellets: 1,
    range: 325,
    projectileSpeed: 104,
    splashRadius: 8.0,
    zoomFov: 40,
    color: '#4f6443',
  },

  // === CHINESE (PLA) ARSENAL ===
  qbz95: {
    id: 'qbz95',
    name: 'QBZ-95-1',
    role: 'PLA Bullpup Rifle · 5.8×42mm',
    slot: 1,
    damage: 27,
    vehicleMultiplier: 0.72,
    fireRateMs: 100,
    magSize: 30,
    reloadMs: 1500,
    spread: 0.011,
    pellets: 1,
    range: 155,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 52,
    color: '#334155',
  },
  qbz191: {
    id: 'qbz191',
    name: 'QBZ-191',
    role: 'Modern PLA Assault · 5.8mm',
    slot: 2,
    damage: 31,
    vehicleMultiplier: 0.8,
    fireRateMs: 112,
    magSize: 30,
    reloadMs: 1480,
    spread: 0.0085,
    pellets: 1,
    range: 168,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 48,
    color: '#475569',
  },
  qbs09: {
    id: 'qbs09',
    name: 'QBS-09',
    role: 'PLA Semi-Auto 12-Gauge',
    slot: 3,
    damage: 19,
    vehicleMultiplier: 0.62,
    fireRateMs: 440,
    magSize: 6,
    reloadMs: 1800,
    spread: 0.062,
    pellets: 8,
    range: 48,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 60,
    color: '#3f3f46',
  },
  qbu88: {
    id: 'qbu88',
    name: 'QBU-88',
    role: 'PLA Bullpup Sniper · 5.8mm Heavy',
    slot: 4,
    damage: 75,
    vehicleMultiplier: 1.9,
    fireRateMs: 690,
    magSize: 10,
    reloadMs: 2050,
    spread: 0.0014,
    pellets: 1,
    range: 265,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 22,
    color: '#3f4e3c',
    isSniper: true,
  },
  pf89: {
    id: 'pf89',
    name: 'PF-89',
    role: 'Chinese Anti-Armor Rocket',
    slot: 5,
    damage: 215,
    vehicleMultiplier: 2.6,
    fireRateMs: 1380,
    magSize: 3,
    reloadMs: 2400,
    spread: 0.004,
    pellets: 1,
    range: 205,
    projectileSpeed: 74,
    splashRadius: 8.5,
    zoomFov: 52,
    color: '#4b5b3e',
  },
  qw2: {
    id: 'qw2',
    name: 'QW-2 Vanguard',
    role: 'Chinese Anti-Aircraft SAM',
    slot: 6,
    damage: 105,
    vehicleMultiplier: 3.6,
    fireRateMs: 1200,
    magSize: 4,
    reloadMs: 2250,
    spread: 0.002,
    pellets: 1,
    range: 325,
    projectileSpeed: 102,
    splashRadius: 7.5,
    zoomFov: 40,
    color: '#3e523a',
  },

  // === UNITED KINGDOM (UK) ARSENAL ===
  l85a3: {
    id: 'l85a3',
    name: 'L85A3 (SA80)',
    role: 'British Bullpup · 5.56mm',
    slot: 1,
    damage: 27,
    vehicleMultiplier: 0.72,
    fireRateMs: 102,
    magSize: 30,
    reloadMs: 1520,
    spread: 0.0095,
    pellets: 1,
    range: 162,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 50,
    color: '#6e644b',
  },
  l119a2: {
    id: 'l119a2',
    name: 'L119A2',
    role: 'UK Special Forces Carbine',
    slot: 2,
    damage: 27,
    vehicleMultiplier: 0.7,
    fireRateMs: 88,
    magSize: 30,
    reloadMs: 1420,
    spread: 0.01,
    pellets: 1,
    range: 154,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 52,
    color: '#57534e',
  },
  l128a1: {
    id: 'l128a1',
    name: 'L128A1',
    role: 'British Forces Combat Shotgun',
    slot: 3,
    damage: 19,
    vehicleMultiplier: 0.62,
    fireRateMs: 430,
    magSize: 8,
    reloadMs: 1820,
    spread: 0.062,
    pellets: 8,
    range: 48,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 60,
    color: '#3f3f46',
  },
  awm: {
    id: 'awm',
    name: 'AWM (L115A3)',
    role: 'British Bolt Sniper · .338 Lapua',
    slot: 4,
    damage: 88,
    vehicleMultiplier: 1.95,
    fireRateMs: 1080,
    magSize: 5,
    reloadMs: 2150,
    spread: 0.0004,
    pellets: 1,
    range: 275,
    projectileSpeed: 0,
    splashRadius: 0,
    zoomFov: 22,
    color: '#4d6b45',
    isSniper: true,
  },
  nlaw: {
    id: 'nlaw',
    name: 'NLAW',
    role: 'British Anti-Tank Launcher',
    slot: 5,
    damage: 225,
    vehicleMultiplier: 2.75,
    fireRateMs: 1420,
    magSize: 3,
    reloadMs: 2450,
    spread: 0.003,
    pellets: 1,
    range: 215,
    projectileSpeed: 76,
    splashRadius: 9.0,
    zoomFov: 50,
    color: '#4e5d42',
  },
  starstreak: {
    id: 'starstreak',
    name: 'Starstreak HVM',
    role: 'British High-Velocity AA',
    slot: 6,
    damage: 110,
    vehicleMultiplier: 3.75,
    fireRateMs: 1180,
    magSize: 4,
    reloadMs: 2250,
    spread: 0.0015,
    pellets: 1,
    range: 340,
    projectileSpeed: 118,
    splashRadius: 7.5,
    zoomFov: 38,
    color: '#4b5542',
  },

  // === SHARED / SPECIAL ===
  shotgun: {
    id: 'shotgun',
    name: 'SPAS-12',
    role: 'Breacher Shotgun · 12-Gauge',
    slot: 4,
    damage: 19,
    vehicleMultiplier: 0.62,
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
  mine: {
    id: 'mine',
    name: 'Prox Mine',
    role: 'Anti-Personnel / Trap Charge',
    slot: 7,
    damage: 240,
    vehicleMultiplier: 2.8,
    fireRateMs: 700,
    magSize: 1,
    reloadMs: 2200,
    spread: 0,
    pellets: 0,
    range: 4,
    projectileSpeed: 0,
    splashRadius: 6.5,
    zoomFov: 68,
    color: '#ef4444',
  },
  potato: {
    id: 'potato',
    name: 'Batata (∞)',
    role: 'Algerian Heavy Impact Throwable',
    slot: 8,
    damage: 58,
    vehicleMultiplier: 0.55,
    fireRateMs: 460,
    magSize: 999,
    reloadMs: 400,
    spread: 0.014,
    pellets: 1,
    range: 82,
    projectileSpeed: 40,
    splashRadius: 0,
    zoomFov: 66,
    color: '#b48342',
    infiniteAmmo: true,
    isThrowable: true,
  },
  smoke: {
    id: 'smoke',
    name: 'Smoke',
    role: 'M18 Tactical Smoke Screen (2)',
    slot: 9,
    damage: 0,
    vehicleMultiplier: 0,
    fireRateMs: 650,
    magSize: 2,
    reloadMs: 400,
    spread: 0.008,
    pellets: 1,
    range: 70,
    projectileSpeed: 28,
    splashRadius: 9.0,
    zoomFov: 66,
    color: '#94a3b8',
    isThrowable: true,
  },
  grenade: {
    id: 'grenade',
    name: 'Grenade',
    role: 'M67 Frag Grenade (2)',
    slot: 10,
    damage: 185,
    vehicleMultiplier: 1.75,
    fireRateMs: 700,
    magSize: 2,
    reloadMs: 400,
    spread: 0.008,
    pellets: 1,
    range: 70,
    projectileSpeed: 30,
    splashRadius: 9.5,
    zoomFov: 66,
    color: '#4d6b3c',
    isThrowable: true,
  },
};

export const COUNTRY_ARSENALS: Record<CountryCode, WeaponId[]> = {
  usa: ['m4', 'm16', 'scar', 'm1014', 'barrett', 'aa', 'mine', 'smoke', 'grenade'],
  china: ['qbz95', 'qbz191', 'qbs09', 'qbu88', 'pf89', 'qw2', 'mine', 'smoke', 'grenade'],
  russia: ['ak47', 'ak74m', 'saiga12', 'svd', 'rpg', 'igla', 'mine', 'smoke', 'grenade'],
  algeria: ['ak47', 'ak74m', 'saiga12', 'svd', 'rpg', 'igla', 'mine', 'potato', 'smoke', 'grenade'],
  uk: ['l85a3', 'l119a2', 'l128a1', 'awm', 'nlaw', 'starstreak', 'mine', 'smoke', 'grenade'],
};

export const WEAPON_ORDER: WeaponId[] = Object.keys(WEAPONS) as WeaponId[];

export function getCountryWeapons(country: CountryCode): WeaponId[] {
  return COUNTRY_ARSENALS[country] || COUNTRY_ARSENALS.usa;
}

export function getDefaultWeaponForCountry(country: CountryCode): WeaponId {
  return getCountryWeapons(country)[0];
}

export function isWeaponAllowedForCountry(country: CountryCode, weaponId: WeaponId): boolean {
  return getCountryWeapons(country).includes(weaponId);
}

export function isSniperWeapon(weaponId: WeaponId): boolean {
  return Boolean(WEAPONS[weaponId]?.isSniper);
}

export function isGrenadeThrowable(weaponId: WeaponId): boolean {
  return weaponId === 'smoke' || weaponId === 'grenade';
}

export function getWeaponInitialAmmo(weaponId: WeaponId): number {
  const spec = WEAPONS[weaponId];
  if (spec.infiniteAmmo) return 999;
  if (weaponId === 'mine') return 1; // Strictly 1 mine per life; not included in ammo crates
  if (weaponId === 'smoke' || weaponId === 'grenade') return 2; // Strictly 2 smoke & 2 frag grenades held
  if (spec.splashRadius > 0) return 1; // 1 starter warhead
  if (spec.isSniper) return Math.min(spec.magSize, 3);
  if (spec.pellets > 1) return Math.min(spec.magSize, 4);
  return Math.min(spec.magSize, 15); // Half starter mag (15 / 0) so players must loot bullets
}

export function getWeaponInitialReserve(weaponId: WeaponId): number {
  const spec = WEAPONS[weaponId];
  if (spec.infiniteAmmo) return 999; // Only Algerian Batata (∞) is unlimited
  return 0; // Players must find bullet packages on the map (mines & grenades stay 0 reserve)
}

export function getWeaponMaxReserve(weaponId: WeaponId): number {
  const spec = WEAPONS[weaponId];
  if (spec.infiniteAmmo) return 999;
  if (weaponId === 'mine' || weaponId === 'smoke' || weaponId === 'grenade') return 0; // Max 1 mine / 2 smoke / 2 frag held
  if (spec.splashRadius > 0) return 6;
  if (spec.isSniper) return spec.magSize * 4;
  if (spec.pellets > 1) return 32;
  return spec.magSize * 5;
}

export function applyArmorDamageSplit(
  hp: number,
  armor: number,
  rawDamage: number,
  inVehicle: boolean,
  bypassArmor = false
): { nextHp: number; nextArmor: number; hpDamage: number; armorAbsorbed: number } {
  if (rawDamage <= 0) {
    return { nextHp: hp, nextArmor: armor, hpDamage: 0, armorAbsorbed: 0 };
  }
  if (inVehicle || armor <= 0 || bypassArmor || rawDamage >= SNIPER_LETHAL_HEADSHOT_DAMAGE) {
    return {
      nextHp: Math.max(0, hp - rawDamage),
      nextArmor: armor,
      hpDamage: rawDamage,
      armorAbsorbed: 0,
    };
  }
  const desiredAbsorb = Math.round(rawDamage * 0.65);
  const armorAbsorbed = Math.min(armor, desiredAbsorb);
  const hpDamage = rawDamage - armorAbsorbed;
  return {
    nextHp: Math.max(0, hp - hpDamage),
    nextArmor: Math.max(0, armor - armorAbsorbed),
    hpDamage,
    armorAbsorbed,
  };
}

export const ADMIN_VEHICLES: VehicleId[] = [
  'none',
  'f35',
  'mig29',
  'su30',
  'su57',
  'hunter',
  'armed_drone',
  'kamikaze_drone',
  'kamikaze_car',
  't90',
  'nuclear_truck',
  'gendarmerie_4x4',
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
    weaponName: 'National Arsenal',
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
    damage: 58,
    missileDamage: 240,
    fireRateMs: 92,
    missileCooldownMs: 3200,
    missileCapacity: 4,
    splashRadius: 0,
    missileSplashRadius: 24.0,
    isKamikaze: false,
    scale: 1.42,
    explosionStyle: 'standard',
    ammoVisualStyle: 'nato',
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
    damage: 58,
    missileDamage: 240,
    fireRateMs: 95,
    missileCooldownMs: 3400,
    missileCapacity: 4,
    splashRadius: 0,
    missileSplashRadius: 24.0,
    isKamikaze: false,
    scale: 1.4,
    explosionStyle: 'standard',
    ammoVisualStyle: 'russian',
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
    secondaryWeaponName: 'FAB-500 Gravity Bomb Bay',
    damage: 58,
    missileDamage: 240,
    fireRateMs: 95,
    missileCooldownMs: 3400,
    missileCapacity: 4,
    splashRadius: 0,
    missileSplashRadius: 24.0,
    isKamikaze: false,
    scale: 1.5,
    explosionStyle: 'standard',
    ammoVisualStyle: 'russian',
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
    secondaryWeaponName: 'Kh-59 Electric-Blue Stealth Missile',
    damage: 58,
    missileDamage: 480,
    fireRateMs: 90,
    missileCooldownMs: 3100,
    missileCapacity: 4,
    splashRadius: 0,
    missileSplashRadius: 32.0,
    isKamikaze: false,
    scale: 1.45,
    explosionStyle: 'electric_blue',
    ammoVisualStyle: 'su57',
  },
  hunter: {
    id: 'hunter',
    name: 'Hunter Attack Helicopter',
    category: 'helicopter',
    maxHp: 420,
    speed: 26,
    minSpeed: 0,
    cruiseSpeed: 19,
    maxSpeed: 33,
    turnRate: 2.05,
    minAltitude: 4.5,
    maxAltitude: 75,
    weaponName: '30mm M230 Chain Gun',
    secondaryWeaponName: 'AGM-114 Hellfire & Hydra-70',
    damage: 62,
    missileDamage: 255,
    fireRateMs: 90,
    missileCooldownMs: 2800,
    missileCapacity: 4,
    splashRadius: 0,
    missileSplashRadius: 24.0,
    isKamikaze: false,
    scale: 1.38,
    explosionStyle: 'standard',
    ammoVisualStyle: 'nato',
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
    weaponName: '5.56mm Light Pod Rifle',
    secondaryWeaponName: 'AGM-114 Light Warhead',
    damage: 28,
    missileDamage: 52,
    fireRateMs: 115,
    missileCooldownMs: 3600,
    missileCapacity: 2,
    splashRadius: 0,
    missileSplashRadius: 12.0,
    isKamikaze: false,
    scale: 0.96,
    explosionStyle: 'standard',
    ammoVisualStyle: 'rifle',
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
    damage: 240,
    missileDamage: 240,
    fireRateMs: 500,
    missileCooldownMs: 0,
    missileCapacity: 0,
    splashRadius: 12.0,
    missileSplashRadius: 12.0,
    isKamikaze: true,
    scale: 0.68,
    explosionStyle: 'standard',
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
    damage: 240,
    missileDamage: 240,
    fireRateMs: 500,
    missileCooldownMs: 0,
    missileCapacity: 0,
    splashRadius: 12.0,
    missileSplashRadius: 12.0,
    isKamikaze: true,
    scale: 0.58,
    explosionStyle: 'standard',
  },
  t90: {
    id: 't90',
    name: 'T-90 Panzer',
    category: 'ground',
    maxHp: 880,
    speed: 14,
    minSpeed: -7.5,
    cruiseSpeed: 13.5,
    maxSpeed: 19.5,
    turnRate: 1.55,
    minAltitude: 0,
    maxAltitude: 0,
    weaponName: '12.7mm Kord Coax MG',
    secondaryWeaponName: '125mm 3OF26 HE-Frag Shell',
    damage: 58,
    missileDamage: 280,
    fireRateMs: 110,
    missileCooldownMs: 2600,
    missileCapacity: 1,
    splashRadius: 0,
    missileSplashRadius: 14.0,
    isKamikaze: false,
    scale: 1.0,
    explosionStyle: 'standard',
    ammoVisualStyle: 'russian',
  },
  nuclear_truck: {
    id: 'nuclear_truck',
    name: 'Russian Nuclear Handler',
    category: 'ground',
    maxHp: 1150,
    speed: 11.5,
    minSpeed: -6.5,
    cruiseSpeed: 11.5,
    maxSpeed: 17.5,
    turnRate: 1.05,
    minAltitude: 0,
    maxAltitude: 0,
    weaponName: '12.7mm Cab Defense MG',
    secondaryWeaponName: 'RS-24 ICBM Nuclear Launch [SAT]',
    damage: 42,
    missileDamage: 1000,
    fireRateMs: 140,
    missileCooldownMs: 999999,
    missileCapacity: 1,
    splashRadius: 0,
    missileSplashRadius: 82.0,
    isKamikaze: false,
    scale: 1.0,
    explosionStyle: 'standard',
    ammoVisualStyle: 'russian',
  },
  gendarmerie_4x4: {
    id: 'gendarmerie_4x4',
    name: 'Algerian Gendarmerie 4x4 (G-Class)',
    category: 'ground',
    maxHp: 580,
    speed: 24,
    minSpeed: -11,
    cruiseSpeed: 22,
    maxSpeed: 31,
    turnRate: 2.15,
    minAltitude: 0,
    maxAltitude: 0,
    weaponName: '7.62mm Gendarmerie Roof MG',
    secondaryWeaponName: '40mm Riot HE Grenade',
    damage: 48,
    missileDamage: 165,
    fireRateMs: 95,
    missileCooldownMs: 2500,
    missileCapacity: 2,
    splashRadius: 0,
    missileSplashRadius: 8.5,
    isKamikaze: false,
    scale: 1.0,
    explosionStyle: 'standard',
    ammoVisualStyle: 'nato',
  },
};

export function computeBlastFalloff(dist: number, radius: number): number {
  const safeR = Math.max(1, radius);
  const coreRadius = safeR * 0.22;
  if (dist <= coreRadius) return 1.0;
  if (dist >= safeR) return 0;
  const t = (dist - coreRadius) / (safeR - coreRadius);
  return Math.max(0.15, 1.0 - t * 0.85);
}

export const SNIPER_LETHAL_HEADSHOT_DAMAGE = 300;
export const OTHER_SNIPER_DAMAGE = 75;

export function isLethalHeadshotSniper(weaponId: WeaponId): boolean {
  return weaponId === 'awm' || weaponId === 'barrett';
}

export function computeWeaponDamage(
  weaponId: WeaponId,
  targetVehicle: VehicleId,
  distance: number,
  isHeadshot = false
): number {
  const spec = WEAPONS[weaponId];
  if (weaponId === 'smoke' || spec.damage <= 0) {
    return 0;
  }
  // AWM and Barrett (.50) headshots cause immediate death (even through full 100 armor)
  if (targetVehicle === 'none' && isHeadshot && isLethalHeadshotSniper(weaponId)) {
    return SNIPER_LETHAL_HEADSHOT_DAMAGE;
  }
  // Other snipers (SVD Dragunov, QBU-88) deal 75% player health damage, never instant 1-shot death
  if (targetVehicle === 'none' && spec.isSniper && !isLethalHeadshotSniper(weaponId)) {
    return OTHER_SNIPER_DAMAGE;
  }

  const base = spec.damage;
  const isShotgun =
    weaponId === 'shotgun' ||
    weaponId === 'saiga12' ||
    weaponId === 'm1014' ||
    weaponId === 'qbs09' ||
    weaponId === 'l128a1';
  const falloff = isShotgun
    ? Math.max(0.25, 1 - distance / spec.range)
    : spec.isSniper
    ? Math.max(0.84, 1 - (distance / spec.range) * 0.16)
    : Math.max(0.55, 1 - (distance / spec.range) * 0.45);
  const headshotMult = targetVehicle === 'none' && isHeadshot && !spec.isSniper && spec.splashRadius === 0 ? 1.5 : 1;
  const mult = targetVehicle === 'none' ? 1 : spec.vehicleMultiplier;
  return Math.round(base * falloff * mult * headshotMult);
}

export function computeVehicleWeaponDamage(
  attackerVehicleId: VehicleId,
  isSecondary: boolean,
  targetVehicle: VehicleId
): number {
  const vSpec = VEHICLES[attackerVehicleId];
  if (!vSpec || attackerVehicleId === 'none') return 0;
  const base = isSecondary ? vSpec.missileDamage : vSpec.damage;
  if (targetVehicle === 'none' || isSecondary || vSpec.isKamikaze) {
    return base;
  }
  // Vehicle cannon bullets vs enemy airframes scale cleanly against hull armor
  return Math.round(base * (targetVehicle === 'kamikaze_drone' || targetVehicle === 'kamikaze_car' ? 1.25 : 0.9));
}

export const WWIII_VERSION_LABEL = '1.2.0';
export const WWIII_RELEASE_TAG = 'WWIII';
export const WWIII_NUKE_KILL_RADIUS = 82;
export const WWIII_NUKE_FLIGHT_MS = 3400;
export const WWIII_RADIATION_INTERVAL_MS = 1000;
export const WWIII_RADIATION_HP_DRAIN = 6;
export const WWIII_RADIATION_SCORE_DELTA = -1;
export const WWIII_CORNER_HP_RATIO = 0.5;

export function computeVehicleCrushDamage(
  vehicleId: VehicleId,
  speed: number,
  alignmentNorm = 1
): number {
  const absSpeed = Math.abs(speed);
  const normAlign = Math.max(0.2, Math.min(1, alignmentNorm));
  if (vehicleId === 't90') {
    // T-90 Panzer direct hull contact deals full 100% lethal crush regardless of armor
    return absSpeed >= 0.4 ? 260 : 0;
  }
  if (vehicleId === 'nuclear_truck') {
    if (absSpeed < 0.8) return 0;
    const speedFactor = Math.min(1, absSpeed / 7.5);
    const crushIntensity = Math.min(1, 0.3 + speedFactor * 0.45 + normAlign * 0.35);
    if (crushIntensity >= 0.82) {
      return 250; // Direct full crush = 100% lethal even through full armor
    }
    return Math.max(30, Math.round(crushIntensity * 145));
  }
  if (vehicleId === 'gendarmerie_4x4') {
    if (absSpeed < 6.0) return 0;
    return Math.round(Math.min(110, 35 + absSpeed * 2.4 * normAlign));
  }
  return 0;
}

export function applyWwiiiNuclearHit(
  hp: number,
  armor: number,
  distFromBlast: number,
  killRadius = WWIII_NUKE_KILL_RADIUS
): { killedImmediately: boolean; nextHp: number; nextArmor: number } {
  if (distFromBlast <= killRadius) {
    return { killedImmediately: true, nextHp: 0, nextArmor: 0 };
  }
  // Far-corner survivors watch the nuclear blast and suffer an immediate 50% hit
  const nextHp = hp > 0 ? Math.max(1, Math.round(hp * WWIII_CORNER_HP_RATIO)) : 0;
  const nextArmor = armor > 0 ? Math.round(armor * WWIII_CORNER_HP_RATIO) : 0;
  return { killedImmediately: nextHp <= 0, nextHp, nextArmor };
}

export function stepWwiiiRadiationTick(
  hp: number,
  score: number,
  alive: boolean
): { nextHp: number; nextScore: number; diedFromRadiation: boolean } {
  if (!alive || hp <= 0) {
    return { nextHp: 0, nextScore: score, diedFromRadiation: false };
  }
  const nextHp = Math.max(0, hp - WWIII_RADIATION_HP_DRAIN);
  const nextScore = score + WWIII_RADIATION_SCORE_DELTA;
  return {
    nextHp,
    nextScore,
    diedFromRadiation: nextHp <= 0,
  };
}

export function isPickupAllowedInWwiii(type: 'medkit' | 'ammo' | 'armor' | 'campfire'): boolean {
  return type === 'ammo';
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
  if (vehicleId === 'hunter') {
    return { back: 12.2, up: 3.8, lookAhead: 24 };
  }
  if (vehicleId === 't90') {
    return { back: 10.6, up: 4.4, lookAhead: 24 };
  }
  if (vehicleId === 'nuclear_truck') {
    return { back: 14.8, up: 5.8, lookAhead: 26 };
  }
  if (vehicleId === 'gendarmerie_4x4') {
    return { back: 8.8, up: 3.45, lookAhead: 22 };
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
      return { muzzleSpeed: 168, gravity: 5.2, tracerColor: 0xfbbf24, tracerLength: 2.1, tracerRadius: 0.032 };
    case 'ak74m':
    case 'qbz95':
    case 'l85a3':
      return { muzzleSpeed: 184, gravity: 4.5, tracerColor: 0xfde047, tracerLength: 2.0, tracerRadius: 0.03 };
    case 'm4':
    case 'l119a2':
      return { muzzleSpeed: 180, gravity: 4.7, tracerColor: 0xfde047, tracerLength: 1.95, tracerRadius: 0.028 };
    case 'm16':
    case 'qbz191':
      return { muzzleSpeed: 196, gravity: 4.0, tracerColor: 0xfef08a, tracerLength: 2.15, tracerRadius: 0.029 };
    case 'scar':
      return { muzzleSpeed: 188, gravity: 4.5, tracerColor: 0xf59e0b, tracerLength: 2.25, tracerRadius: 0.034 };
    case 'shotgun':
    case 'saiga12':
    case 'm1014':
    case 'qbs09':
    case 'l128a1':
      return { muzzleSpeed: 122, gravity: 8.0, tracerColor: 0xfb923c, tracerLength: 1.2, tracerRadius: 0.026 };
    case 'awm':
    case 'svd':
    case 'qbu88':
      return { muzzleSpeed: 265, gravity: 2.4, tracerColor: 0xfffbeb, tracerLength: 3.3, tracerRadius: 0.036 };
    case 'barrett':
      return { muzzleSpeed: 295, gravity: 2.0, tracerColor: 0xfef08a, tracerLength: 3.8, tracerRadius: 0.045 };
    case 'rpg':
    case 'pf89':
    case 'nlaw':
      return { muzzleSpeed: 74, gravity: 3.2, tracerColor: 0xf97316, tracerLength: 1.2, tracerRadius: 0.08 };
    case 'aa':
    case 'igla':
    case 'qw2':
    case 'starstreak':
      return { muzzleSpeed: 104, gravity: 0.7, tracerColor: 0x38bdf8, tracerLength: 1.5, tracerRadius: 0.075 };
    case 'potato':
      return { muzzleSpeed: 40, gravity: 15.0, tracerColor: 0xd9a05b, tracerLength: 0.34, tracerRadius: 0.13 };
    case 'smoke':
      return { muzzleSpeed: 28, gravity: 18.0, tracerColor: 0xcbd5e1, tracerLength: 0.25, tracerRadius: 0.08 };
    case 'grenade':
      return { muzzleSpeed: 30, gravity: 18.0, tracerColor: 0x4d6b3c, tracerLength: 0.22, tracerRadius: 0.08 };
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
  if (isSniperWeapon(weaponId)) {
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

export const MINE_ARMING_DELAY_MS = 2000;
export const MINE_TRIGGER_RADIUS_HUMAN = 1.95;
export const MINE_TRIGGER_RADIUS_VEHICLE = 3.2;
export const MINE_BLAST_RADIUS = 6.5;

export function isMineArmed(placedAt: number | undefined, now: number): boolean {
  return now - (placedAt || 0) >= MINE_ARMING_DELAY_MS;
}

export function doesEntityTriggerMine(
  mine: { x: number; y: number; z: number; placedAt?: number },
  entity: { x: number; y: number; z: number; alive: boolean; isVehicle: boolean },
  now: number
): boolean {
  if (!entity.alive) return false;
  if (!isMineArmed(mine.placedAt, now)) return false;
  const triggerDist = entity.isVehicle ? MINE_TRIGGER_RADIUS_VEHICLE : MINE_TRIGGER_RADIUS_HUMAN;
  const horiz = Math.hypot(entity.x - mine.x, entity.z - mine.z);
  const vert = Math.abs(entity.y - mine.y);
  return horiz < triggerDist && vert < 3.4;
}

export function getCompassHeading(yaw: number): { degrees: number; cardinal: string } {
  // In Three.js, yaw = 0 faces -Z (North = 0°); rotating yaw positive turns left toward West (-X = 270°)
  const rawDeg = ((-yaw * 180) / Math.PI) % 360;
  const degrees = Math.round((rawDeg + 360) % 360) % 360;
  const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const cardinal = cardinals[Math.round(degrees / 45) % 8];
  return { degrees, cardinal };
}

export type TelemetryTone = 'good' | 'warn' | 'bad' | 'neutral';

export function formatFpsRate(fps: number | null | undefined): string {
  if (typeof fps !== 'number' || !Number.isFinite(fps) || fps <= 0) {
    return '--';
  }
  return `${Math.round(fps)}`;
}

export function formatPingRate(pingMs: number | null | undefined): string {
  if (typeof pingMs !== 'number' || !Number.isFinite(pingMs) || pingMs < 0) {
    return '--';
  }
  return `${Math.max(1, Math.round(pingMs))}ms`;
}

export function getFpsStatusTone(fps: number | null | undefined): TelemetryTone {
  if (typeof fps !== 'number' || !Number.isFinite(fps) || fps <= 0) {
    return 'neutral';
  }
  if (fps >= 50) return 'good';
  if (fps >= 30) return 'warn';
  return 'bad';
}

export function getPingStatusTone(pingMs: number | null | undefined): TelemetryTone {
  if (typeof pingMs !== 'number' || !Number.isFinite(pingMs) || pingMs < 0) {
    return 'neutral';
  }
  if (pingMs < 70) return 'good';
  if (pingMs <= 150) return 'warn';
  return 'bad';
}

export const PEEK_DOUBLE_TAP_WINDOW_MS = 340;

export interface PeekInputState {
  stance: PeekStance;
  lastTapSide: 'left' | 'right' | null;
  lastTapAt: number;
}

export function createInitialPeekState(): PeekInputState {
  return {
    stance: 'none',
    lastTapSide: null,
    lastTapAt: 0,
  };
}

export function resolvePeekSideFromCode(code: string): 'left' | 'right' | null {
  // KeyQ is physical Q on QWERTY and A on AZERTY; KeyE is physical E on both layouts
  if (code === 'KeyQ') return 'left';
  if (code === 'KeyE') return 'right';
  return null;
}

export function normalizePeekStance(raw: unknown): PeekStance {
  if (
    raw === 'peek_left' ||
    raw === 'peek_right' ||
    raw === 'blind_left' ||
    raw === 'blind_right'
  ) {
    return raw;
  }
  return 'none';
}

export function isBlindFireStance(stance: PeekStance): boolean {
  return stance === 'blind_left' || stance === 'blind_right';
}

export function getPeekStanceSide(stance: PeekStance): -1 | 0 | 1 {
  if (stance === 'peek_left' || stance === 'blind_left') return -1;
  if (stance === 'peek_right' || stance === 'blind_right') return 1;
  return 0;
}

const BLIND_FIRE_ALLOWED_WEAPONS = new Set<WeaponId>([
  'ak47',
  'ak74m',
  'saiga12',
  'm4',
  'm16',
  'scar',
  'm1014',
  'qbz95',
  'qbz191',
  'qbs09',
  'l85a3',
  'l119a2',
  'l128a1',
  'shotgun',
]);

export function canWeaponBlindFirePeek(weaponId: WeaponId): boolean {
  return BLIND_FIRE_ALLOWED_WEAPONS.has(weaponId);
}

export function sanitizePeekStanceForWeapon(stance: PeekStance, weaponId: WeaponId): PeekStance {
  if (isBlindFireStance(stance) && !canWeaponBlindFirePeek(weaponId)) {
    return 'none';
  }
  return stance;
}

export function canUseBlindFireCornerCamera(country: CountryCode, stance: PeekStance): boolean {
  return (country === 'usa' || country === 'russia') && isBlindFireStance(stance);
}

export function stepPeekStateOnTap(
  state: PeekInputState,
  side: 'left' | 'right',
  nowMs: number,
  doubleTapWindowMs = PEEK_DOUBLE_TAP_WINDOW_MS,
  allowBlindFire = true
): PeekInputState {
  const isDoubleTap =
    allowBlindFire &&
    state.lastTapSide === side &&
    state.lastTapAt > 0 &&
    nowMs - state.lastTapAt <= doubleTapWindowMs;
  const sameSidePeek: PeekStance = side === 'left' ? 'peek_left' : 'peek_right';
  const sameSideBlind: PeekStance = side === 'left' ? 'blind_left' : 'blind_right';
  const oppositeBlind: PeekStance = side === 'left' ? 'blind_right' : 'blind_left';

  if (state.stance === sameSideBlind) {
    if (!allowBlindFire || isDoubleTap) {
      return { stance: 'none', lastTapSide: null, lastTapAt: 0 };
    }
    return { stance: sameSideBlind, lastTapSide: side, lastTapAt: nowMs };
  }

  if (state.stance === oppositeBlind) {
    return { stance: sameSidePeek, lastTapSide: side, lastTapAt: nowMs };
  }

  if (isDoubleTap) {
    return { stance: sameSideBlind, lastTapSide: null, lastTapAt: 0 };
  }

  if (state.stance === sameSidePeek) {
    return { stance: 'none', lastTapSide: side, lastTapAt: nowMs };
  }

  return { stance: sameSidePeek, lastTapSide: side, lastTapAt: nowMs };
}

export const HOMING_AA_WEAPONS: readonly WeaponId[] = ['igla', 'aa', 'qw2', 'starstreak'];
const HOMING_AA_WEAPON_SET = new Set<WeaponId>(HOMING_AA_WEAPONS);

export function isHomingAaWeapon(weaponId: WeaponId): boolean {
  return HOMING_AA_WEAPON_SET.has(weaponId);
}

export function isAerialVehicle(vehicleId: VehicleId): boolean {
  const spec = VEHICLES[vehicleId];
  return Boolean(spec && (spec.category === 'jet' || spec.category === 'helicopter' || spec.category === 'drone'));
}

export function canVehicleDeployFlares(vehicleId: VehicleId): boolean {
  return vehicleId === 'f35' || vehicleId === 'su57';
}

export function canVehicleAerialRoll(vehicleId: VehicleId): boolean {
  return vehicleId === 'f35' || vehicleId === 'su57';
}

export function canVehicleIndependentTurret(vehicleId: VehicleId): boolean {
  return vehicleId === 't90';
}

export function normalizeVehicleId(raw: unknown): VehicleId {
  if (raw === 'blackhawk') return 'hunter';
  if (typeof raw === 'string' && raw in VEHICLES) {
    return raw as VehicleId;
  }
  return 'none';
}

export function isBomberVehicle(vehicleId: VehicleId): boolean {
  return vehicleId === 'su30';
}

export const FLARE_DURATION_MS = 3200;
export const FLARE_COOLDOWN_MS = 5000;
export const AA_HOMING_SPEED = 118;
export const AA_HOMING_TURN_RATE_RAD = 7.8;
export const AA_PROXIMITY_FUZE_RADIUS = 4.6;
export const SU30_BOMB_GRAVITY = 24;

export interface AaCandidateTarget {
  id: string;
  vehicleId: VehicleId;
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  alive: boolean;
}

export function acquireAaTarget(
  origin: { x: number; y: number; z: number },
  aimDir: { dx: number; dy: number; dz: number },
  candidates: AaCandidateTarget[],
  maxRange = 360,
  minCosAngle = 0.55
): AaCandidateTarget | null {
  const aimLen = Math.hypot(aimDir.dx, aimDir.dy, aimDir.dz) || 1;
  const ax = aimDir.dx / aimLen;
  const ay = aimDir.dy / aimLen;
  const az = aimDir.dz / aimLen;

  let best: AaCandidateTarget | null = null;
  let bestScore = -Infinity;

  for (const cand of candidates) {
    if (!cand.alive || !isAerialVehicle(cand.vehicleId)) continue;
    const rx = cand.x - origin.x;
    const ry = cand.y - origin.y;
    const rz = cand.z - origin.z;
    const dist = Math.hypot(rx, ry, rz);
    if (dist < 1.5 || dist > maxRange) continue;

    const invD = 1 / dist;
    const dot = (rx * ax + ry * ay + rz * az) * invD;
    if (dot < minCosAngle) continue;

    const score = dot - dist * 0.00075;
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

export function stepAaHomingVelocity(params: {
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  tx: number;
  ty: number;
  tz: number;
  tvx?: number;
  tvy?: number;
  tvz?: number;
  targetHasFlares: boolean;
  dt: number;
  speed?: number;
  turnRateRad?: number;
  proximityRadius?: number;
}): {
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  distToTarget: number;
  decoyed: boolean;
  proximityDetonate: boolean;
} {
  const speed = params.speed ?? AA_HOMING_SPEED;
  const turnRate = params.turnRateRad ?? AA_HOMING_TURN_RATE_RAD;
  const proxRadius = params.proximityRadius ?? AA_PROXIMITY_FUZE_RADIUS;

  const rx = params.tx - params.px;
  const ry = params.ty - params.py;
  const rz = params.tz - params.pz;
  const distToTarget = Math.hypot(rx, ry, rz);

  const curLen = Math.hypot(params.vx, params.vy, params.vz) || 1;
  const curX = params.vx / curLen;
  const curY = params.vy / curLen;
  const curZ = params.vz / curLen;

  if (params.targetHasFlares) {
    // Decoy flare pulls missile sharply sideways & downward off the aircraft's heat signature
    let sideX = -curZ;
    let sideZ = curX;
    const sideLen = Math.hypot(sideX, sideZ);
    if (sideLen < 0.01) {
      sideX = 1;
      sideZ = 0;
    } else {
      sideX /= sideLen;
      sideZ /= sideLen;
    }
    const decX = curX * 0.35 + sideX * 0.78;
    const decY = curY * 0.2 - 0.52;
    const decZ = curZ * 0.35 + sideZ * 0.78;
    const decLen = Math.hypot(decX, decY, decZ) || 1;
    return {
      vx: (decX / decLen) * speed,
      vy: (decY / decLen) * speed,
      vz: (decZ / decLen) * speed,
      speed,
      distToTarget,
      decoyed: true,
      proximityDetonate: false,
    };
  }

  if (distToTarget <= proxRadius) {
    return {
      vx: curX * speed,
      vy: curY * speed,
      vz: curZ * speed,
      speed,
      distToTarget,
      decoyed: false,
      proximityDetonate: true,
    };
  }

  const leadSec = Math.min(0.6, distToTarget / Math.max(1, speed));
  const aimX = params.tx + (params.tvx || 0) * leadSec - params.px;
  const aimY = params.ty + (params.tvy || 0) * leadSec - params.py;
  const aimZ = params.tz + (params.tvz || 0) * leadSec - params.pz;
  const aimLen = Math.hypot(aimX, aimY, aimZ) || 1;
  const desX = aimX / aimLen;
  const desY = aimY / aimLen;
  const desZ = aimZ / aimLen;

  const dot = Math.max(-1, Math.min(1, curX * desX + curY * desY + curZ * desZ));
  const angle = Math.acos(dot);
  const maxStep = Math.max(0.01, turnRate * Math.max(0, params.dt));
  const blend = angle > 0.0001 ? Math.min(1, maxStep / angle) : 1;

  const nx = curX + (desX - curX) * blend;
  const ny = curY + (desY - curY) * blend;
  const nz = curZ + (desZ - curZ) * blend;
  const nLen = Math.hypot(nx, ny, nz) || 1;

  return {
    vx: (nx / nLen) * speed,
    vy: (ny / nLen) * speed,
    vz: (nz / nLen) * speed,
    speed,
    distToTarget,
    decoyed: false,
    proximityDetonate: false,
  };
}

export function computeSu30BombReleaseVelocity(
  aircraftVx: number,
  aircraftVy: number,
  aircraftVz: number,
  forwardDx: number,
  forwardDz: number
): { vx: number; vy: number; vz: number } {
  const hSpeed = Math.hypot(aircraftVx, aircraftVz);
  const fLen = Math.hypot(forwardDx, forwardDz) || 1;
  const fx = forwardDx / fLen;
  const fz = forwardDz / fLen;
  const releaseHorizSpeed = Math.max(22, Math.min(52, hSpeed > 4 ? hSpeed * 0.72 : 24));
  const vx = hSpeed > 4 ? (aircraftVx / hSpeed) * releaseHorizSpeed : fx * releaseHorizSpeed;
  const vz = hSpeed > 4 ? (aircraftVz / hSpeed) * releaseHorizSpeed : fz * releaseHorizSpeed;
  const vy = Math.min(-3.2, aircraftVy - 4.0);
  return { vx, vy, vz };
}

export const POTATO_HEAL_HP = 2;
export const POTATO_EAT_COOLDOWN_MS = 450;

export function canEatPotatoHeal(params: {
  country: CountryCode;
  vehicleId: VehicleId;
  weaponId: WeaponId;
  alive: boolean;
  frozen?: boolean;
}): boolean {
  return (
    params.alive &&
    !params.frozen &&
    params.country === 'algeria' &&
    params.vehicleId === 'none' &&
    params.weaponId === 'potato'
  );
}

export function applyPotatoHeal(
  hp: number,
  maxHp: number,
  amount = POTATO_HEAL_HP
): { nextHp: number; healed: number } {
  const clampedHp = Math.max(0, Math.min(maxHp, hp));
  const nextHp = Math.min(maxHp, clampedHp + Math.max(0, amount));
  return {
    nextHp,
    healed: Math.max(0, nextHp - clampedHp),
  };
}




