export type CountryCode = 'usa' | 'russia' | 'china' | 'algeria' | 'uk';
export type Gender = 'male' | 'female';

export type WeaponId =
  | 'ak47'
  | 'm4'
  | 'm16'
  | 'shotgun'
  | 'awm'
  | 'barrett'
  | 'scar'
  | 'rpg'
  | 'aa'
  | 'mine';

export type VehicleId =
  | 'none'
  | 'f35'
  | 'mig29'
  | 'su30'
  | 'su57'
  | 'blackhawk'
  | 'armed_drone'
  | 'kamikaze_drone'
  | 'kamikaze_car';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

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
}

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
}

export interface SkinSpec {
  country: CountryCode;
  label: string;
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
}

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
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  weaponId: WeaponId;
  score: number;
  kills: number;
  cardsCollected: number[];
  crouched?: boolean;
  isLoud?: boolean;
}

export interface NetworkMine {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  z: number;
}

export interface NetworkPickup {
  id: string;
  type: 'medkit' | 'ammo' | 'campfire';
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
  landmarkType: 'house' | 'cave' | 'bunker' | 'ruin' | 'rock';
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
