export type CountryCode = 'usa' | 'russia' | 'china' | 'algeria' | 'uk';
export type Gender = 'male' | 'female';

export type WeaponId =
  | 'ak47'
  | 'ak74m'
  | 'saiga12'
  | 'svd'
  | 'igla'
  | 'm4'
  | 'm16'
  | 'scar'
  | 'm1014'
  | 'shotgun'
  | 'awm'
  | 'barrett'
  | 'qbz95'
  | 'qbz191'
  | 'qbs09'
  | 'qbu88'
  | 'pf89'
  | 'qw2'
  | 'l85a3'
  | 'l119a2'
  | 'l128a1'
  | 'nlaw'
  | 'starstreak'
  | 'rpg'
  | 'aa'
  | 'mine'
  | 'potato'
  | 'smoke'
  | 'grenade';

export type VehicleId =
  | 'none'
  | 'f35'
  | 'mig29'
  | 'su30'
  | 'su57'
  | 'hunter'
  | 'armed_drone'
  | 'kamikaze_drone'
  | 'kamikaze_car'
  | 't90'
  | 'nuclear_truck'
  | 'gendarmerie_4x4';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export interface WwiiiState {
  active: boolean;
  launching: boolean;
  launchAt: number;
  impactAt: number;
  originX: number;
  originY: number;
  originZ: number;
  impactX: number;
  impactY: number;
  impactZ: number;
  detonatedAt: number;
  launcherId: string;
  gameoverReason: 'wwiii' | null;
}

export interface PlayerProfile {
  fullName: string;
  displayName: string;
  gender: Gender;
  country: CountryCode;
  isAdmin: boolean;
  adminCode?: string;
  vehicleId: VehicleId;
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  role: string;
  slot: number;
  damage: number;
  vehicleMultiplier: number;
  fireRateMs: number;
  magSize: number;
  reloadMs: number;
  spread: number;
  pellets: number;
  range: number;
  projectileSpeed: number; // 0 = hitscan
  splashRadius: number;
  zoomFov: number;
  color: string;
  isSniper?: boolean;
  infiniteAmmo?: boolean;
  isThrowable?: boolean;
}

export type ExplosionStyle = 'standard' | 'electric_blue' | 'smoke';
export type VehicleAmmoVisualStyle = 'nato' | 'russian' | 'su57' | 'rifle';

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  category: 'jet' | 'helicopter' | 'drone' | 'ground';
  maxHp: number;
  speed: number;
  minSpeed: number;
  cruiseSpeed: number;
  maxSpeed: number;
  turnRate: number;
  minAltitude: number;
  maxAltitude: number;
  weaponName: string;
  secondaryWeaponName: string;
  damage: number;
  missileDamage: number;
  fireRateMs: number;
  missileCooldownMs: number;
  missileCapacity: number;
  splashRadius: number;
  missileSplashRadius: number;
  isKamikaze: boolean;
  scale: number;
  explosionStyle?: ExplosionStyle;
  ammoVisualStyle?: VehicleAmmoVisualStyle;
}

export interface SkinSpec {
  country: CountryCode;
  label: string;
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
}

export type PeekStance = 'none' | 'peek_left' | 'peek_right' | 'blind_left' | 'blind_right';

export interface NetworkPlayer {
  id: string;
  name: string;
  gender: Gender;
  country: CountryCode;
  isAdmin: boolean;
  vehicleId: VehicleId;
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  yaw: number;
  pitch: number;
  bankRoll?: number;
  turretYaw?: number;
  hp: number;
  maxHp: number;
  armor?: number;
  maxArmor?: number;
  alive: boolean;
  respawnAt?: number;
  weaponId: WeaponId;
  score: number;
  kills: number;
  cardsCollected: number[];
  crouched?: boolean;
  peekMode?: PeekStance;
  isLoud?: boolean;
  frozenUntil?: number;
  flaresUntil?: number;
  evilEyeReadyAt?: number;
  specialReadyAt?: number;
  inFpvDrone?: boolean;
  inRobotDog?: boolean;
}

export interface NetworkCompanion {
  id: string;
  ownerId: string;
  ownerName: string;
  country: CountryCode;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch?: number;
  hp: number;
  maxHp: number;
  expiresAt: number;
  moving?: boolean;
}

export interface NetworkFpvDrone {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  expiresAt: number;
}

export interface NetworkMine {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  placedAt?: number;
}

export interface MatchSessionInfo {
  sessionId: string;
  active: boolean;
  createdAt: number;
  endedAt: number | null;
  lockedCountry: CountryCode | null;
  registeredName: string | null;
  banned: boolean;
  banReason: string | null;
  deadUntil: number;
  respawnMessage: string | null;
}

export interface NetworkPickup {
  id: string;
  type: 'medkit' | 'ammo' | 'armor' | 'campfire';
  x: number;
  y: number;
  z: number;
  active: boolean;
  respawnAt: number;
}

export interface BlackboxChallengePublic {
  id: number;
  codeName: string;
  sectorHint: string;
  cipherType: string;
  prompt: string;
  payload: string;
  x: number;
  y: number;
  z: number;
  landmarkType: 'house' | 'cave' | 'bunker' | 'ruin' | 'rock' | 'university' | 'dugout' | 'forest' | 'beach';
}

export interface HighScoreEntry {
  id?: number;
  playerName: string;
  country: string;
  score: number;
  kills: number;
  cardsCollected: number;
  isWinner: number;
  createdAt?: string;
}

export interface KillFeedItem {
  id: string;
  text: string;
  timestamp: number;
  accent: 'kill' | 'card' | 'vehicle' | 'victory';
}
