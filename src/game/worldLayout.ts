export interface StructureSpec {
  id: string;
  kind: 'house' | 'cave' | 'bunker' | 'ruin' | 'whitebox' | 'university';
  name: string;
  x: number;
  z: number;
  yaw: number;
  width: number;
  depth: number;
  height: number;
}

export interface WarDugoutSpec {
  id: string;
  name: string;
  x: number;
  z: number;
  yaw: number;
}

export interface MilitaryTrenchSegmentSpec {
  id: string;
  zone: string;
  x: number;
  z: number;
  yaw: number;
  length: number;
  hasCanopy: boolean;
}

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY: number;
  cx?: number;
  cz?: number;
  halfW?: number;
  halfD?: number;
  yaw?: number;
}

export interface CoverPropSpec {
  kind: 'boulder' | 'log';
  x: number;
  z: number;
  rotY: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  collisionRadius: number;
}

export interface ForestTreeSpec {
  x: number;
  z: number;
  rotY: number;
  scale: number;
  scaleY: number;
  greenTone: number;
  isOuterHeavy: boolean;
}

export interface OutpostPropSpec {
  kind: 'container' | 'barrier' | 'crate' | 'sandbag';
  x: number;
  z: number;
  rotY: number;
  halfW: number;
  halfD: number;
  height: number;
  tintAlt?: boolean;
}

export const SEA_LEVEL_Y = -2.4;
export const WORLD_PLAY_RADIUS = 225;
export const WORLD_MAX_LAND_RADIUS = 232;
export const WORLD_AIRSPACE_RADIUS = 285;
export const TERRAIN_EXTENT = 420; // 840m x 840m island + surrounding ocean seabed

// Djillali Liabès University — Full Satellite Campus Layout (Sidi Bel Abbès) in NE sector
export const UNIVERSITY_POS = { x: 48, z: -35 };
export const UNIVERSITY_BOUNDS = { minX: 7, maxX: 90, minZ: -60, maxZ: -10 };
export const UNIVERSITY_BASE_Y = 0.85;

// Whitebox Laptop Workstation inside Laboratoire de Recherche EEDIS
export const WHITEBOX_POS = { x: 70.2, z: -38.0 };

export function isInsideUniversityClearZone(x: number, z: number, margin = 2): boolean {
  return (
    x >= UNIVERSITY_BOUNDS.minX - margin &&
    x <= UNIVERSITY_BOUNDS.maxX + margin &&
    z >= UNIVERSITY_BOUNDS.minZ - margin &&
    z <= UNIVERSITY_BOUNDS.maxZ + margin
  );
}

/**
 * Natural island shoreline radius by polar angle.
 * Stretches outward into the 4 corners (~224m) for deep corner forests & corner beaches,
 * curving smoothly inward (~192m) along cardinal edges.
 */
export function islandShoreRadiusAt(x: number, z: number): number {
  const ang = Math.atan2(z, x);
  return (
    206 -
    16 * Math.cos(4 * ang) +
    7 * Math.sin(3 * ang + 0.7) +
    4 * Math.cos(7 * ang - 0.4)
  );
}

export function getIslandZoneInfo(x: number, z: number): {
  dist: number;
  shoreR: number;
  dToShore: number;
  isWater: boolean;
  isBeach: boolean;
  isHeavyForest: boolean;
} {
  const dist = Math.hypot(x, z);
  const shoreR = islandShoreRadiusAt(x, z);
  const dToShore = shoreR - dist;
  return {
    dist,
    shoreR,
    dToShore,
    isWater: dToShore <= 0.4,
    isBeach: dToShore > 0.4 && dToShore <= 30,
    isHeavyForest: dist >= 126 && dToShore > 26,
  };
}

export const WAR_DUGOUTS: WarDugoutSpec[] = [
  { id: 'dugout_nw', name: 'NW Heavy Forest War Dugout', x: -136, z: -128, yaw: 0.75 },
  { id: 'dugout_ne', name: 'NE Coastal Ridge Trench', x: 134, z: -122, yaw: -0.65 },
  { id: 'dugout_sw', name: 'SW Pine Frontline Dugout', x: -134, z: 126, yaw: 2.35 },
  { id: 'dugout_se', name: 'SE Timber Trench Bunker', x: 136, z: 124, yaw: -2.25 },
  { id: 'dugout_north', name: 'Northern Sector Command Dugout', x: -16, z: -146, yaw: 0.08 },
  { id: 'dugout_south', name: 'Southern Beachhead Trench', x: 16, z: 146, yaw: 3.06 },
];

/**
 * Fortified Military Trench Lines built across every former lake/river basin on the island.
 * Zig-zag sandbag parapets, timber revetments, duckboard floors, and armored splinter canopies.
 */
export const MILITARY_TRENCH_LINES: MilitaryTrenchSegmentSpec[] = [
  // Northern Valley Trench Network (replaces northern lake/river corridor)
  { id: 'trench_n1', zone: 'North Frontline', x: -58, z: -148, yaw: 0.42, length: 13, hasCanopy: true },
  { id: 'trench_n2', zone: 'North Frontline', x: -42, z: -138, yaw: -0.45, length: 13, hasCanopy: false },
  { id: 'trench_n3', zone: 'North Frontline', x: 4, z: -124, yaw: 0.45, length: 13, hasCanopy: true },
  { id: 'trench_n4', zone: 'North Frontline', x: 12, z: -108, yaw: -0.52, length: 13, hasCanopy: false },
  { id: 'trench_n5', zone: 'North Frontline', x: 0, z: -92, yaw: 0.40, length: 12, hasCanopy: true },
  // Western-Southwest Trench Network (replaces western basin)
  { id: 'trench_w1', zone: 'Western Flank', x: -116, z: 30, yaw: 1.22, length: 13, hasCanopy: true },
  { id: 'trench_w2', zone: 'Western Flank', x: -124, z: 46, yaw: 1.95, length: 13, hasCanopy: false },
  { id: 'trench_w3', zone: 'Western Flank', x: -118, z: 64, yaw: 1.18, length: 13, hasCanopy: true },
  { id: 'trench_w4', zone: 'Western Flank', x: -126, z: 82, yaw: 1.92, length: 13, hasCanopy: false },
  // Eastern Coastal Flank Trench Network (replaces eastern basin)
  { id: 'trench_e1', zone: 'Eastern Flank', x: 126, z: -14, yaw: 1.25, length: 13, hasCanopy: false },
  { id: 'trench_e2', zone: 'Eastern Flank', x: 134, z: 4, yaw: 1.92, length: 13, hasCanopy: true },
  { id: 'trench_e3', zone: 'Eastern Flank', x: 126, z: 22, yaw: 1.22, length: 13, hasCanopy: false },
  // Southern Sector Trench Network (replaces southern basin)
  { id: 'trench_s1', zone: 'Southern Line', x: -10, z: 102, yaw: 0.38, length: 13, hasCanopy: false },
  { id: 'trench_s2', zone: 'Southern Line', x: 6, z: 110, yaw: -0.48, length: 13, hasCanopy: true },
  { id: 'trench_s3', zone: 'Southern Line', x: 22, z: 118, yaw: 0.42, length: 13, hasCanopy: false },
  { id: 'trench_s4', zone: 'Southern Line', x: 4, z: 126, yaw: -0.35, length: 13, hasCanopy: true },
  // Central Forward Trench Line (replaces central creek valley)
  { id: 'trench_c1', zone: 'Central Sector', x: -54, z: -16, yaw: 1.25, length: 12, hasCanopy: false },
  { id: 'trench_c2', zone: 'Central Sector', x: -48, z: 0, yaw: 1.92, length: 12, hasCanopy: true },
  { id: 'trench_c3', zone: 'Central Sector', x: -54, z: 16, yaw: 1.28, length: 12, hasCanopy: false },
];

// Keep trees & loose boulders clear of redistributed Blackbox spots so all 20 remain approachable
const BLACKBOX_CLEARANCE_SPOTS: Array<{ x: number; z: number }> = [
  { x: -61.2, z: -58.8 },
  { x: 105.4, z: -37.0 },
  { x: -100.5, z: -84.5 },
  { x: 99.0, z: -80.4 },
  { x: -71.4, z: 43.0 },
  { x: 59.4, z: 59.5 },
  { x: 40.5, z: -36.5 },
  { x: -96.8, z: 90.6 },
  { x: 100.2, z: 85.4 },
  { x: -136.0, z: -128.0 },
  { x: 7.0, z: 75.2 },
  { x: -29.5, z: -77.2 },
  { x: 134.0, z: -122.0 },
  { x: -89.5, z: 5.4 },
  { x: -134.0, z: 126.0 },
  { x: 136.0, z: 124.0 },
  { x: -154.0, z: -148.0 },
  { x: 152.0, z: 146.0 },
  { x: -126.0, z: 144.0 },
  { x: 150.0, z: -146.0 },
];

const FLATTENED_POCKETS: Array<{ x: number; z: number; innerR: number; outerR: number }> = [
  { x: -112 + 3, z: -28 + 2, innerR: 11, outerR: 22 },
  { x: 0, z: 16, innerR: 6, outerR: 15 },
  { x: -58, z: -56, innerR: 7.5, outerR: 16 },
  { x: 102, z: -34, innerR: 8, outerR: 16.5 },
  { x: -68, z: 46, innerR: 8, outerR: 16.5 },
  { x: 56, z: 62, innerR: 7.5, outerR: 16 },
  { x: -34, z: -12, innerR: 7, outerR: 15 },
  { x: -98, z: -82, innerR: 8, outerR: 17 },
  { x: 96, z: -78, innerR: 8, outerR: 17 },
  { x: -94, z: 88, innerR: 8, outerR: 17 },
  { x: 98, z: 84, innerR: 8, outerR: 17 },
  { x: 38, z: 12, innerR: 7, outerR: 15 },
  { x: 4, z: 78, innerR: 7, outerR: 15 },
  { x: -30, z: -78, innerR: 6, outerR: 14 },
  { x: 86, z: 8, innerR: 6.5, outerR: 14.5 },
  { x: -88, z: 4, innerR: 7, outerR: 15 },
  // Flattened pockets for the 6 outer War Dugout & Trench complexes
  { x: -136, z: -128, innerR: 10, outerR: 18 },
  { x: 134, z: -122, innerR: 10, outerR: 18 },
  { x: -134, z: 126, innerR: 10, outerR: 18 },
  { x: 136, z: 124, innerR: 10, outerR: 18 },
  { x: -16, z: -146, innerR: 10, outerR: 18 },
  { x: 16, z: 146, innerR: 10, outerR: 18 },
  // Flattened pockets for the Military Trench Networks across former lake/river basins
  ...MILITARY_TRENCH_LINES.map((t) => ({
    x: t.x,
    z: t.z,
    innerR: 6.5,
    outerR: 12.5,
  })),
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function groundHeightAt(x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z);

  // Multi-layered folded ridge & dry valley topography (no inland river/lake water cuts)
  const broadWaves =
    Math.sin(x * 0.031 + 0.4) * Math.cos(z * 0.027 - 0.3) * 3.4 +
    Math.cos((x * 0.65 - z * 0.75) * 0.024) * 2.2;

  // Sharp rocky ridges via folded abs-sine
  const ridgeA = (1 - Math.abs(Math.sin(x * 0.026 + z * 0.019))) * 3.6 - 1.2;
  const ridgeB = (1 - Math.abs(Math.cos(x * 0.018 - z * 0.029))) * 2.5 - 0.9;
  const microUndulation =
    Math.sin(x * 0.095 + z * 0.05) * 0.65 + Math.cos(z * 0.11 - x * 0.04) * 0.45;

  // Elevated mountain massif around the Western Gorge Cavern
  const dxWb = x - (-112 - 4);
  const dzWb = z - (-28 - 2);
  const distWbCore = Math.hypot(dxWb, dzWb);
  const canyonOpening = Math.exp(-Math.pow((x - (-112 + 7)) / 7, 2) - Math.pow((z - (-28 + 11)) / 7, 2));
  const mountainRing =
    Math.max(0, 1 - Math.abs(distWbCore - 22) / 14) * 6.4 * (1 - canyonOpening * 0.95);

  let rawH = broadWaves + ridgeA + ridgeB + microUndulation + mountainRing;

  // Smoothly flatten local building/cave/spawn/dugout/trench pockets so entrances stay flush
  let flattenWeight = 1;
  for (const p of FLATTENED_POCKETS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.outerR) {
      flattenWeight = Math.min(flattenWeight, smoothstep(p.innerR, p.outerR, d));
    }
  }

  // Keep floor baseline smooth around structures
  const anchorHeight = broadWaves * 0.45;
  let h = anchorHeight + (rawH - anchorHeight) * flattenWeight;

  // Keep ALL inland valleys strictly dry above SEA_LEVEL_Y (-2.4) so zero lakes or rivers ever form inside the island
  const dryValleyFloor = -0.35;
  if (h < dryValleyFloor) {
    h = dryValleyFloor - (dryValleyFloor - h) * 0.14;
  }

  // Flat landscaped campus plateau for Djillali Liabès University (with 14m transition skirt)
  const dxUdl = Math.max(0, UNIVERSITY_BOUNDS.minX - x, x - UNIVERSITY_BOUNDS.maxX);
  const dzUdl = Math.max(0, UNIVERSITY_BOUNDS.minZ - z, z - UNIVERSITY_BOUNDS.maxZ);
  const dUdl = Math.hypot(dxUdl, dzUdl);
  if (dUdl < 14) {
    const udlBlend = 1 - smoothstep(0, 14, dUdl);
    h = h * (1 - udlBlend) + UNIVERSITY_BASE_Y * udlBlend;
  }

  // Coastal Island Transition -> Sandy Beach -> Open Sea Seabed
  const shoreR = islandShoreRadiusAt(x, z);
  const dToShore = shoreR - distFromCenter;
  if (dToShore < 38) {
    if (dToShore >= 0) {
      const duneRipple = Math.sin(x * 0.14 + 0.5) * Math.cos(z * 0.14 - 0.3) * 0.14;
      const sandSlope = SEA_LEVEL_Y + 0.22 + smoothstep(0, 38, dToShore) * 4.2 + duneRipple;
      const beachBlend = 1 - smoothstep(14, 38, dToShore);
      h = h * (1 - beachBlend) + sandSlope * beachBlend;
    } else {
      const seaDepth = smoothstep(0, -48, dToShore);
      h = SEA_LEVEL_Y + 0.22 - seaDepth * 6.8;
    }
  }

  return h;
}

export const STRUCTURES: StructureSpec[] = [
  {
    id: 'udl_cs_math_campus',
    kind: 'university',
    name: 'Djillali Liabes University — Full Campus Battlefield',
    x: UNIVERSITY_POS.x,
    z: UNIVERSITY_POS.z,
    yaw: 0,
    width: 83,
    depth: 50,
    height: 6.8,
  },
  {
    id: 'whitebox_vault',
    kind: 'whitebox',
    name: 'Laboratoire de Recherche EEDIS — Whitebox Laptop',
    x: WHITEBOX_POS.x,
    z: WHITEBOX_POS.z,
    yaw: 0,
    width: 17,
    depth: 14,
    height: 4.9,
  },

  // 5 Forest Structures (4 houses + western watchhouse)
  { id: 'house_north_west', kind: 'house', name: 'Old Ranger Cabin', x: -58, z: -56, yaw: 0.4, width: 9, depth: 8, height: 4.8 },
  { id: 'house_east_mill', kind: 'house', name: 'Abandoned Sawmill', x: 102, z: -34, yaw: -0.6, width: 10, depth: 8.5, height: 5.0 },
  { id: 'house_south_west', kind: 'house', name: 'Forester Farmhouse', x: -68, z: 46, yaw: 0.9, width: 9.5, depth: 8, height: 4.8 },
  { id: 'house_south_east', kind: 'house', name: 'Timber Outpost', x: 56, z: 62, yaw: -0.35, width: 9, depth: 7.5, height: 4.6 },
  { id: 'house_central_west', kind: 'house', name: 'Broken Watchhouse', x: -34, z: -12, yaw: 0.15, width: 8, depth: 7, height: 4.5 },

  // 5 Rock Caves
  { id: 'cave_abyssal', kind: 'cave', name: 'Abyssal Gorge Cave', x: -112, z: -28, yaw: 0.4, width: 12, depth: 12, height: 5.8 },
  { id: 'cave_nw', kind: 'cave', name: 'Basalt Cavern', x: -98, z: -82, yaw: 0.7, width: 11, depth: 11, height: 5.6 },
  { id: 'cave_ne', kind: 'cave', name: 'Echo Grotto', x: 96, z: -78, yaw: -0.8, width: 11, depth: 11, height: 5.6 },
  { id: 'cave_sw', kind: 'cave', name: 'Moss Hollow Cave', x: -94, z: 88, yaw: 2.3, width: 11, depth: 11, height: 5.5 },
  { id: 'cave_se', kind: 'cave', name: 'Ironstone Cave', x: 98, z: 84, yaw: -2.4, width: 11, depth: 11, height: 5.5 },

  // Concrete Bunkers & Stone Ruins
  { id: 'bunker_mid_east', kind: 'bunker', name: 'Relay Bunker Alpha', x: 38, z: 12, yaw: -0.5, width: 8, depth: 8, height: 3.6 },
  { id: 'bunker_south', kind: 'bunker', name: 'Signal Bunker Bravo', x: 4, z: 78, yaw: 0.0, width: 8.5, depth: 7.5, height: 3.6 },
  { id: 'ruin_north', kind: 'ruin', name: 'Stone Watchtower', x: -30, z: -78, yaw: 0.25, width: 7, depth: 7, height: 9.5 },
  { id: 'ruin_east', kind: 'ruin', name: 'Granite Archway', x: 86, z: 8, yaw: 1.2, width: 7.5, depth: 7.5, height: 5.2 },
  { id: 'ruin_west', kind: 'ruin', name: 'Old Chapel Ruins', x: -88, z: 4, yaw: -1.1, width: 8, depth: 8, height: 6.2 },
];

export const SUPPLY_STATIONS: Array<{
  id: string;
  type: 'medkit' | 'ammo' | 'armor' | 'campfire';
  x: number;
  z: number;
}> = [
  { id: 'camp_1', type: 'campfire', x: -8, z: 8 },
  { id: 'camp_2', type: 'campfire', x: -45, z: -26 },
  { id: 'camp_3', type: 'campfire', x: 48, z: -4 },
  { id: 'camp_4', type: 'campfire', x: 8, z: 54 },
  { id: 'camp_5', type: 'campfire', x: -134, z: -120 },
  { id: 'camp_6', type: 'campfire', x: 134, z: 116 },
];

export const SUPPLY_DROP_NODES: Array<{ x: number; z: number }> = [
  { x: 4, z: -12 },
  { x: -16, z: 18 },
  { x: 34, z: 18 },
  { x: 2, z: -74 },
  { x: -52, z: -48 },
  { x: 94, z: -30 },
  { x: -62, z: 48 },
  { x: 52, z: 58 },
  { x: -28, z: -38 },
  { x: 44, z: -53 }, // UDL Boulevard Abou Bakr Essedik
  { x: 38, z: -24 }, // UDL Landscaped Courtyard
  { x: 75.8, z: -36 }, // UDL East Plaza Passageway
  { x: 74, z: -4 },
  { x: -76, z: -4 },
  { x: 16, z: 72 },
  { x: -24, z: 76 },
  { x: -84, z: -68 },
  { x: 84, z: -66 },
  { x: -82, z: 74 },
  { x: 84, z: 72 },
  { x: 44, z: -78 },
  { x: -44, z: 86 },
  { x: 102, z: 32 },
  { x: -96, z: 28 },
  { x: 4, z: -108 },
  { x: -4, z: 106 },
  // Outer Heavy Forest, War Dugouts & Island Beaches
  { x: -132, z: -131 },
  { x: 130, z: -126 },
  { x: -130, z: 122 },
  { x: 132, z: 120 },
  { x: -12, z: -142 },
  { x: 12, z: 142 },
  { x: -152, z: -142 },
  { x: 148, z: -142 },
  { x: -150, z: 144 },
  { x: 148, z: 140 },
];

export function pickRandomSupplyNode(
  occupied: Array<{ x: number; z: number }>
): { x: number; z: number } {
  const candidates = SUPPLY_DROP_NODES.filter(
    (node) => !occupied.some((o) => Math.hypot(o.x - node.x, o.z - node.z) < 6)
  );
  const pool = candidates.length > 0 ? candidates : SUPPLY_DROP_NODES;
  return pool[Math.floor(Math.random() * pool.length)];
}

export const SPAWN_POINTS: Array<{ x: number; z: number; yaw: number }> = [
  { x: 0, z: 16, yaw: 0.45 },
  { x: 22, z: 32, yaw: -0.6 },
  { x: -18, z: 34, yaw: 0.5 },
  { x: 2, z: -24, yaw: -1.1 },
  { x: -12, z: -34, yaw: 1.2 },
  { x: 18, z: 52, yaw: -0.25 },
  { x: -20, z: 56, yaw: 0.3 },
];

function makeOrientedBox(
  cx: number,
  cz: number,
  fullW: number,
  fullD: number,
  minY: number,
  maxY: number,
  yaw = 0
): ColliderBox {
  const hw = fullW * 0.5;
  const hd = fullD * 0.5;
  if (Math.abs(yaw) < 0.0001) {
    return {
      minX: cx - hw,
      maxX: cx + hw,
      minZ: cz - hd,
      maxZ: cz + hd,
      minY,
      maxY,
    };
  }
  const c = Math.abs(Math.cos(yaw));
  const s = Math.abs(Math.sin(yaw));
  const envX = hw * c + hd * s;
  const envZ = hw * s + hd * c;
  return {
    minX: cx - envX,
    maxX: cx + envX,
    minZ: cz - envZ,
    maxZ: cz + envZ,
    minY,
    maxY,
    cx,
    cz,
    halfW: hw,
    halfD: hd,
    yaw,
  };
}

function localToWorld(
  ox: number,
  oz: number,
  yaw: number,
  lx: number,
  lz: number
): { x: number; z: number } {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  // Three.js rotation.y = yaw maps local (lx, lz) -> (lx*cos + lz*sin, -lx*sin + lz*cos)
  return {
    x: ox + lx * c + lz * s,
    z: oz - lx * s + lz * c,
  };
}

function canPlaceEnvironmentItem(x: number, z: number, structureMargin = 10.5): boolean {
  if (isInsideUniversityClearZone(x, z, 3)) return false;
  const zone = getIslandZoneInfo(x, z);
  if (zone.isWater) return false;
  for (const sp of SPAWN_POINTS) {
    if (Math.hypot(x - sp.x, z - sp.z) < 7.2) return false;
  }
  for (const s of STRUCTURES) {
    if (s.kind === 'university' || s.kind === 'whitebox') continue;
    if (Math.hypot(x - s.x, z - s.z) < structureMargin) return false;
  }
  for (const d of WAR_DUGOUTS) {
    if (Math.hypot(x - d.x, z - d.z) < 11.5) return false;
  }
  for (const tr of MILITARY_TRENCH_LINES) {
    if (Math.hypot(x - tr.x, z - tr.z) < tr.length * 0.52 + 2.8) return false;
  }
  for (const st of SUPPLY_STATIONS) {
    if (Math.hypot(x - st.x, z - st.z) < 4.8) return false;
  }
  for (const bb of BLACKBOX_CLEARANCE_SPOTS) {
    if (Math.hypot(x - bb.x, z - bb.z) < 3.6) return false;
  }
  return true;
}

let cachedCoverProps: CoverPropSpec[] | null = null;

export function getEnvironmentCoverSpecs(): CoverPropSpec[] {
  if (cachedCoverProps) return cachedCoverProps;
  const props: CoverPropSpec[] = [];

  // Core + Heavy Forest + Coastal Boulders & Fallen Logs
  for (let i = 0; i < 420 && props.length < 215; i++) {
    const a = i * 2.399963;
    const isOuter = i >= 220;
    const r = isOuter ? 128 + ((i * 23.7) % 86) : 16 + ((i * 29.3) % 116);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;

    const zone = getIslandZoneInfo(x, z);
    if (zone.dToShore < 3.5) continue;
    if (!canPlaceEnvironmentItem(x, z, 11)) continue;

    // On outer sandy beach keep logs fewer and boulders coastal-weathered
    const isLog = !zone.isBeach && i % 4 === 0;
    if (isLog) {
      props.push({
        kind: 'log',
        x,
        z,
        rotY: (i * 1.13) % (Math.PI * 2),
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1,
        collisionRadius: 1.25,
      });
    } else {
      const sc = 0.85 + (i % 5) * 0.34;
      props.push({
        kind: 'boulder',
        x,
        z,
        rotY: (i * 0.87) % (Math.PI * 2),
        scaleX: sc * 1.25,
        scaleY: sc * 0.88,
        scaleZ: sc * 1.05,
        collisionRadius: sc * 1.22,
      });
    }
  }

  cachedCoverProps = props;
  return props;
}

let cachedForestTrees: ForestTreeSpec[] | null = null;

export function getForestTreeSpecs(): ForestTreeSpec[] {
  if (cachedForestTrees) return cachedForestTrees;
  const trees: ForestTreeSpec[] = [];

  // Phase 1: Preserve core combat forest trees (inner 9..135m)
  let attempt = 0;
  let coreCount = 0;
  while (coreCount < 390 && attempt < 2400) {
    attempt++;
    const angle = attempt * 2.39996;
    const radius = 9 + ((attempt * 17.3) % 124);
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;

    if (!canPlaceEnvironmentItem(tx, tz, 10.5)) continue;

    const s = 0.85 + ((attempt * 31) % 38) / 100;
    trees.push({
      x: tx,
      z: tz,
      rotY: (attempt * 1.17) % (Math.PI * 2),
      scale: s,
      scaleY: s * (0.95 + (attempt % 5) * 0.06),
      greenTone: 0.095 + ((attempt * 17) % 55) / 1000,
      isOuterHeavy: false,
    });
    coreCount++;
  }

  // Phase 2: Heavy Dense Forest across extended map & island corners (stop cleanly before sandy beach!)
  let heavyAttempt = 0;
  let heavyCount = 0;
  while (heavyCount < 450 && heavyAttempt < 3600) {
    heavyAttempt++;
    const angle = heavyAttempt * 2.39996 + 0.52;
    // Bias density heavily into the 4 extended island corners before the shoreline beach
    const cornerBoost = 0.5 - 0.5 * Math.cos(4 * angle); // 1 near corners, 0 at cardinal midpoints
    const shoreR = islandShoreRadiusAt(Math.cos(angle), Math.sin(angle));
    const maxTreeR = shoreR - 29; // Always leave clear golden beach beyond the heavy forest!
    const minTreeR = 128;
    if (maxTreeR <= minTreeR + 4) continue;
    if (cornerBoost < 0.25 && heavyAttempt % 3 !== 0) continue;

    const frac = ((heavyAttempt * 19.7) % 100) / 100;
    const radius = minTreeR + frac * (maxTreeR - minTreeR);
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;

    if (!canPlaceEnvironmentItem(tx, tz, 10.5)) continue;
    // Keep reasonable spacing from already placed trees so trenches/paths remain navigable
    let tooClose = false;
    for (let k = Math.max(0, trees.length - 80); k < trees.length; k++) {
      if (Math.hypot(tx - trees[k].x, tz - trees[k].z) < 3.6) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const s = 0.98 + ((heavyAttempt * 29) % 42) / 100;
    trees.push({
      x: tx,
      z: tz,
      rotY: (heavyAttempt * 1.31) % (Math.PI * 2),
      scale: s,
      scaleY: s * (1.02 + (heavyAttempt % 5) * 0.06),
      greenTone: 0.072 + ((heavyAttempt * 13) % 40) / 1000,
      isOuterHeavy: true,
    });
    heavyCount++;
  }

  cachedForestTrees = trees;
  return trees;
}

let cachedOutpostProps: OutpostPropSpec[] | null = null;

export function getOutpostPropSpecs(): OutpostPropSpec[] {
  if (cachedOutpostProps) return cachedOutpostProps;
  const items: OutpostPropSpec[] = [];

  const canPlaceProp = (px: number, pz: number, clearance = 2.6): boolean => {
    if (isInsideUniversityClearZone(px, pz, clearance)) return false;
    if (getIslandZoneInfo(px, pz).isWater) return false;
    for (const sp of SPAWN_POINTS) {
      if (Math.hypot(px - sp.x, pz - sp.z) < 6.5) return false;
    }
    for (const bb of BLACKBOX_CLEARANCE_SPOTS) {
      if (Math.hypot(px - bb.x, pz - bb.z) < 3.4) return false;
    }
    for (const s of STRUCTURES) {
      if (s.kind === 'university' || s.kind === 'whitebox') continue;
      if (Math.hypot(px - s.x, pz - s.z) < Math.max(s.width, s.depth) * 0.65) return false;
    }
    for (const tr of MILITARY_TRENCH_LINES) {
      if (Math.hypot(px - tr.x, pz - tr.z) < tr.length * 0.52 + 2.8) return false;
    }
    return true;
  };

  const containerPlacements: Array<[number, number, number]> = [
    [-64, 58, 0.2],
    [66, 62, -0.35],
    [-62, -46, 0.9],
    [10, 68, 0.0],
    [-28, 72, 1.57],
    [88, 22, -0.4],
  ];
  containerPlacements.forEach(([cx, cz, ry], idx) => {
    if (!canPlaceProp(cx, cz, 4.0)) return;
    items.push({
      kind: 'container',
      x: cx,
      z: cz,
      rotY: ry,
      halfW: 1.28,
      halfD: 3.04,
      height: 2.65,
      tintAlt: idx % 2 === 1,
    });
  });

  const barrierSeeds: Array<[number, number, number]> = [
    [-44, 48, 0.4],
    [-40, 50, 0.4],
    [42, 48, -0.5],
    [46, 50, -0.5],
    [-42, -32, 1.1],
    [8, -52, 0.1],
    [-12, 52, 1.5],
    [2, 56, 1.5],
  ];
  for (const [bx, bz, ry] of barrierSeeds) {
    if (!canPlaceProp(bx, bz, 2.5)) continue;
    items.push({
      kind: 'barrier',
      x: bx,
      z: bz,
      rotY: ry,
      halfW: 0.34,
      halfD: 1.42,
      height: 1.12,
    });
  }

  const outpostSeeds: Array<[number, number, number]> = [
    [-60, 52, 0.3],
    [60, 56, -0.2],
    [-56, -42, 0.7],
    [14, 62, 0.1],
    [-22, 66, 1.2],
    [82, 18, -0.3],
    [-36, 44, 0.4],
    [36, 44, -0.5],
  ];
  for (const [ox, oz, ry] of outpostSeeds) {
    if (!canPlaceProp(ox, oz, 2.2)) continue;
    items.push({
      kind: 'crate',
      x: ox,
      z: oz,
      rotY: ry,
      halfW: 0.58,
      halfD: 0.58,
      height: 0.9,
    });
    const sx = ox + Math.cos(ry) * 1.9;
    const sz = oz - Math.sin(ry) * 1.9;
    items.push({
      kind: 'sandbag',
      x: sx,
      z: sz,
      rotY: ry + 0.15,
      halfW: 1.12,
      halfD: 0.42,
      height: 0.78,
    });
  }

  cachedOutpostProps = items;
  return items;
}

export interface DugoutWallLocalPart {
  lx: number;
  lz: number;
  w: number;
  d: number;
  minYOff: number;
  maxYOff: number;
}

/**
 * Shared local-space geometry & colliders for each Ukraine–Russia frontline dugout + zig-zag trench.
 * Front entrance at +Z (z=+2.5) stays wide open (gap [-1.35, +1.35]) so soldiers can enter & take cover inside.
 */
export function getWarDugoutLocalParts(): DugoutWallLocalPart[] {
  return [
    // Central Timber-Revetted Bunker Walls
    { lx: 0, lz: -2.5, w: 6.4, d: 0.55, minYOff: -0.2, maxYOff: 2.65 }, // Back wall
    { lx: -3.0, lz: 0, w: 0.55, d: 5.4, minYOff: -0.2, maxYOff: 2.65 }, // Left wall
    { lx: 3.0, lz: 0, w: 0.55, d: 5.4, minYOff: -0.2, maxYOff: 2.65 }, // Right wall
    { lx: -2.18, lz: 2.5, w: 1.95, d: 0.55, minYOff: -0.2, maxYOff: 2.65 }, // Front-left wall
    { lx: 2.18, lz: 2.5, w: 1.95, d: 0.55, minYOff: -0.2, maxYOff: 2.65 }, // Front-right wall
    // Overhead Log + Corrugated Iron + Earth Blast Roof (solid to aerial drones/aircraft, passable inside for infantry)
    { lx: 0, lz: 0, w: 6.8, d: 5.8, minYOff: 2.38, maxYOff: 3.35 },
    // Left Wing Firing Trench Parapets (sandbag front wall + timber rear wall)
    { lx: -5.4, lz: 2.1, w: 4.3, d: 0.78, minYOff: -0.2, maxYOff: 1.38 },
    { lx: -5.4, lz: -0.9, w: 4.3, d: 0.55, minYOff: -0.2, maxYOff: 1.38 },
    { lx: -7.5, lz: 0.6, w: 0.65, d: 3.5, minYOff: -0.2, maxYOff: 1.38 },
    // Right Wing Firing Trench Parapets
    { lx: 5.4, lz: 2.1, w: 4.3, d: 0.78, minYOff: -0.2, maxYOff: 1.38 },
    { lx: 5.4, lz: -0.9, w: 4.3, d: 0.55, minYOff: -0.2, maxYOff: 1.38 },
    { lx: 7.5, lz: 0.6, w: 0.65, d: 3.5, minYOff: -0.2, maxYOff: 1.38 },
    // Forward Czech Steel Hedgehogs
    { lx: -4.8, lz: 4.6, w: 1.3, d: 1.3, minYOff: -0.2, maxYOff: 1.35 },
    { lx: 4.8, lz: 4.6, w: 1.3, d: 1.3, minYOff: -0.2, maxYOff: 1.35 },
  ];
}

/**
 * Shared local-space geometry & colliders for each frontline Military Trench segment.
 * Open ends (-length/2..+length/2) allow continuous movement down the zig-zag trench corridor.
 */
export function getMilitaryTrenchLocalParts(seg: MilitaryTrenchSegmentSpec): DugoutWallLocalPart[] {
  const parts: DugoutWallLocalPart[] = [
    // Front sandbag firing parapet (+Z side)
    { lx: 0, lz: 1.45, w: seg.length, d: 0.68, minYOff: -0.25, maxYOff: 1.28 },
    // Rear timber-log retaining revetment (-Z side)
    { lx: 0, lz: -1.45, w: seg.length, d: 0.52, minYOff: -0.25, maxYOff: 1.32 },
  ];
  if (seg.hasCanopy) {
    // Overhead splinter shelter roof (clear inside from 0..2.38m, solid 2.38..3.05m against aerial drones)
    parts.push({ lx: 0, lz: 0, w: seg.length * 0.46, d: 3.3, minYOff: 2.38, maxYOff: 3.08 });
  }
  return parts;
}

function appendDynamicSharedColliders(boxes: ColliderBox[], includeTreesCanopy: boolean): void {
  // 1. Forest Trees (every tree trunk + aerial canopy)
  for (const t of getForestTreeSpecs()) {
    const ty = groundHeightAt(t.x, t.z);
    const trunkR = 0.44 * t.scale;
    boxes.push({
      minX: t.x - trunkR,
      maxX: t.x + trunkR,
      minZ: t.z - trunkR,
      maxZ: t.z + trunkR,
      minY: ty - 0.5,
      maxY: ty + 3.8 * t.scaleY,
    });
    if (includeTreesCanopy) {
      const crownR = 1.45 * t.scale;
      boxes.push({
        minX: t.x - crownR,
        maxX: t.x + crownR,
        minZ: t.z - crownR,
        maxZ: t.z + crownR,
        minY: ty + 3.4 * t.scaleY,
        maxY: ty + 9.4 * t.scaleY,
      });
    }
  }

  // 2. Boulders & Rotated Fallen Logs
  for (const prop of getEnvironmentCoverSpecs()) {
    const ph = groundHeightAt(prop.x, prop.z);
    if (prop.kind === 'log') {
      boxes.push(makeOrientedBox(prop.x, prop.z, 4.4, 1.05, ph - 0.4, ph + 0.95, prop.rotY));
    } else {
      boxes.push({
        minX: prop.x - prop.collisionRadius,
        maxX: prop.x + prop.collisionRadius,
        minZ: prop.z - prop.collisionRadius,
        maxZ: prop.z + prop.collisionRadius,
        minY: ph - 0.5,
        maxY: ph + prop.scaleY * 1.45,
      });
    }
  }

  // 3. Military Outpost Containers, Jersey Barriers, Ammo Crates, Sandbag Walls
  for (const op of getOutpostPropSpecs()) {
    const oh = groundHeightAt(op.x, op.z);
    boxes.push(makeOrientedBox(op.x, op.z, op.halfW * 2, op.halfD * 2, oh - 0.4, oh + op.height, op.rotY));
  }

  // 4. Ukraine–Russia War Dugouts & Trench Networks
  const dugoutParts = getWarDugoutLocalParts();
  for (const dg of WAR_DUGOUTS) {
    const dh = groundHeightAt(dg.x, dg.z);
    for (const part of dugoutParts) {
      const wp = localToWorld(dg.x, dg.z, dg.yaw, part.lx, part.lz);
      boxes.push(
        makeOrientedBox(
          wp.x,
          wp.z,
          part.w,
          part.d,
          dh + part.minYOff,
          dh + part.maxYOff,
          dg.yaw
        )
      );
    }
  }

  // 5. Frontline Military Trench Lines (across former lake/river basins)
  for (const tr of MILITARY_TRENCH_LINES) {
    const th = groundHeightAt(tr.x, tr.z);
    for (const part of getMilitaryTrenchLocalParts(tr)) {
      const wp = localToWorld(tr.x, tr.z, tr.yaw, part.lx, part.lz);
      boxes.push(
        makeOrientedBox(
          wp.x,
          wp.z,
          part.w,
          part.d,
          th + part.minYOff,
          th + part.maxYOff,
          tr.yaw
        )
      );
    }
  }
}

// Generate 100% solid 3D wall/roof/tree/prop colliders across the entire island
export function getStructureColliders(): ColliderBox[] {
  const boxes: ColliderBox[] = [];
  for (const s of STRUCTURES) {
    const h = groundHeightAt(s.x, s.z);
    if (s.kind === 'university') {
      const uY = UNIVERSITY_BASE_Y;
      // 1. North Boulevard Perimeter Fence (z = -57) with wide tactical gates
      boxes.push({ minX: 9.0, maxX: 23.5, minZ: -57.35, maxZ: -56.65, minY: uY - 0.5, maxY: uY + 2.4 });
      boxes.push({ minX: 28.5, maxX: 41.5, minZ: -57.35, maxZ: -56.65, minY: uY - 0.5, maxY: uY + 2.4 });
      boxes.push({ minX: 48.5, maxX: 63.0, minZ: -57.35, maxZ: -56.65, minY: uY - 0.5, maxY: uY + 2.4 });
      boxes.push({ minX: 69.0, maxX: 87.0, minZ: -57.35, maxZ: -56.65, minY: uY - 0.5, maxY: uY + 2.4 });

      // 2. Département d'Informatique / Dark-Slate Central Library Wing (x: [34, 54], z: [-45, -31])
      boxes.push({ minX: 34.0, maxX: 43.2, minZ: -45.4, maxZ: -44.7, minY: uY - 0.5, maxY: uY + 5.6 });
      boxes.push({ minX: 46.8, maxX: 54.0, minZ: -45.4, maxZ: -44.7, minY: uY - 0.5, maxY: uY + 5.6 });
      boxes.push({ minX: 34.0, maxX: 42.5, minZ: -31.3, maxZ: -30.7, minY: uY - 0.5, maxY: uY + 5.6 });
      boxes.push({ minX: 46.0, maxX: 54.0, minZ: -31.3, maxZ: -30.7, minY: uY - 0.5, maxY: uY + 5.6 });
      boxes.push({ minX: 34.0, maxX: 34.6, minZ: -45.0, maxZ: -40.0, minY: uY - 0.5, maxY: uY + 5.6 });
      boxes.push({ minX: 34.0, maxX: 34.6, minZ: -36.5, maxZ: -31.0, minY: uY - 0.5, maxY: uY + 5.6 });
      boxes.push({ minX: 53.4, maxX: 54.0, minZ: -45.0, maxZ: -40.0, minY: uY - 0.5, maxY: uY + 5.6 });
      boxes.push({ minX: 53.4, maxX: 54.0, minZ: -36.5, maxZ: -31.0, minY: uY - 0.5, maxY: uY + 5.6 });
      boxes.push({ minX: 44.65, maxX: 45.35, minZ: -47.95, maxZ: -47.25, minY: uY - 0.5, maxY: uY + 4.4 });
      // Overhead solid roof slab (protects interior while blocking aerial drones/aircraft from diving through)
      boxes.push({ minX: 33.8, maxX: 54.2, minZ: -45.4, maxZ: -30.6, minY: uY + 5.2, maxY: uY + 6.5 });

      // 3. West-Central Long Bar — PAIISE Café & Pedagogic Wing (x: [21, 31], z: [-45, -23])
      boxes.push({ minX: 21.0, maxX: 31.0, minZ: -45.3, maxZ: -44.7, minY: uY - 0.5, maxY: uY + 4.8 });
      boxes.push({ minX: 21.0, maxX: 24.4, minZ: -23.3, maxZ: -22.7, minY: uY - 0.5, maxY: uY + 4.8 });
      boxes.push({ minX: 27.6, maxX: 31.0, minZ: -23.3, maxZ: -22.7, minY: uY - 0.5, maxY: uY + 4.8 });
      boxes.push({ minX: 21.0, maxX: 21.6, minZ: -45.0, maxZ: -38.0, minY: uY - 0.5, maxY: uY + 4.8 });
      boxes.push({ minX: 21.0, maxX: 21.6, minZ: -34.0, maxZ: -23.0, minY: uY - 0.5, maxY: uY + 4.8 });
      boxes.push({ minX: 30.4, maxX: 31.0, minZ: -45.0, maxZ: -37.5, minY: uY - 0.5, maxY: uY + 4.8 });
      boxes.push({ minX: 30.4, maxX: 31.0, minZ: -34.0, maxZ: -23.0, minY: uY - 0.5, maxY: uY + 4.8 });
      boxes.push({ minX: 20.8, maxX: 31.2, minZ: -45.2, maxZ: -22.8, minY: uY + 4.5, maxY: uY + 5.3 });
      // Moucharabieh partition wall
      boxes.push({ minX: 31.1, maxX: 31.55, minZ: -27.25, maxZ: -19.75, minY: uY - 0.5, maxY: uY + 3.4 });

      // 4. NW Courtyard Admin Cluster (x: [9.5, 19.0], z: [-51.5, -40.5])
      boxes.push({ minX: 9.5, maxX: 19.0, minZ: -51.7, maxZ: -51.1, minY: uY - 0.5, maxY: uY + 4.6 });
      boxes.push({ minX: 9.5, maxX: 10.1, minZ: -51.5, maxZ: -40.5, minY: uY - 0.5, maxY: uY + 4.6 });
      boxes.push({ minX: 18.4, maxX: 19.0, minZ: -51.5, maxZ: -44.5, minY: uY - 0.5, maxY: uY + 4.6 });
      boxes.push({ minX: 9.5, maxX: 13.0, minZ: -41.1, maxZ: -40.5, minY: uY - 0.5, maxY: uY + 4.6 });
      boxes.push({ minX: 16.0, maxX: 19.0, minZ: -41.1, maxZ: -40.5, minY: uY - 0.5, maxY: uY + 4.6 });
      boxes.push({ minX: 9.3, maxX: 19.2, minZ: -51.7, maxZ: -40.4, minY: uY + 4.35, maxY: uY + 5.1 });

      // 5. SW Stepped Classroom Wing above Hairpin Loop (x: [8.5, 19.0], z: [-33.5, -22.5])
      boxes.push({ minX: 8.5, maxX: 19.0, minZ: -33.7, maxZ: -33.1, minY: uY - 0.5, maxY: uY + 5.2 });
      boxes.push({ minX: 8.5, maxX: 19.0, minZ: -23.1, maxZ: -22.5, minY: uY - 0.5, maxY: uY + 5.2 });
      boxes.push({ minX: 8.5, maxX: 9.1, minZ: -33.5, maxZ: -22.5, minY: uY - 0.5, maxY: uY + 5.2 });
      boxes.push({ minX: 18.4, maxX: 19.0, minZ: -33.5, maxZ: -29.8, minY: uY - 0.5, maxY: uY + 5.2 });
      boxes.push({ minX: 18.4, maxX: 19.0, minZ: -26.2, maxZ: -22.5, minY: uY - 0.5, maxY: uY + 5.2 });
      boxes.push({ minX: 8.4, maxX: 19.2, minZ: -33.7, maxZ: -22.4, minY: uY + 4.9, maxY: uY + 5.7 });

      // 6. South Retaining Perimeter Wall with Wide Forest Assault Gates (z = -12.5)
      boxes.push({ minX: 14.0, maxX: 25.0, minZ: -12.8, maxZ: -12.2, minY: uY - 0.5, maxY: uY + 2.6 });
      boxes.push({ minX: 29.5, maxX: 43.0, minZ: -12.8, maxZ: -12.2, minY: uY - 0.5, maxY: uY + 2.6 });
      boxes.push({ minX: 48.0, maxX: 62.5, minZ: -12.8, maxZ: -12.2, minY: uY - 0.5, maxY: uY + 2.6 });
      boxes.push({ minX: 67.5, maxX: 86.0, minZ: -12.8, maxZ: -12.2, minY: uY - 0.5, maxY: uY + 2.6 });

      // 7. Laboratoire de Recherche EEDIS (x: [57, 74], z: [-45, -31])
      boxes.push({ minX: 57.0, maxX: 63.5, minZ: -45.4, maxZ: -44.7, minY: uY - 0.5, maxY: uY + 4.9 });
      boxes.push({ minX: 67.5, maxX: 74.0, minZ: -45.4, maxZ: -44.7, minY: uY - 0.5, maxY: uY + 4.9 });
      boxes.push({ minX: 57.0, maxX: 63.5, minZ: -31.3, maxZ: -30.7, minY: uY - 0.5, maxY: uY + 4.9 });
      boxes.push({ minX: 67.5, maxX: 74.0, minZ: -31.3, maxZ: -30.7, minY: uY - 0.5, maxY: uY + 4.9 });
      boxes.push({ minX: 57.0, maxX: 57.6, minZ: -45.0, maxZ: -40.0, minY: uY - 0.5, maxY: uY + 4.9 });
      boxes.push({ minX: 57.0, maxX: 57.6, minZ: -36.5, maxZ: -31.0, minY: uY - 0.5, maxY: uY + 4.9 });
      boxes.push({ minX: 73.4, maxX: 74.0, minZ: -45.0, maxZ: -39.5, minY: uY - 0.5, maxY: uY + 4.9 });
      boxes.push({ minX: 73.4, maxX: 74.0, minZ: -36.0, maxZ: -31.0, minY: uY - 0.5, maxY: uY + 4.9 });
      boxes.push({ minX: 56.8, maxX: 74.2, minZ: -45.2, maxZ: -30.8, minY: uY + 4.6, maxY: uY + 5.6 });

      // 8. East Radial 4-Wedge Amphitheater Lobby Head-House & Halls (x: [77.5, 88.5], z: [-42.0, -14.0])
      boxes.push({ minX: 77.5, maxX: 88.5, minZ: -42.3, maxZ: -41.7, minY: uY - 0.5, maxY: uY + 5.2 });
      boxes.push({ minX: 77.5, maxX: 81.5, minZ: -35.3, maxZ: -34.7, minY: uY - 0.5, maxY: uY + 5.2 });
      boxes.push({ minX: 85.0, maxX: 88.5, minZ: -35.3, maxZ: -34.7, minY: uY - 0.5, maxY: uY + 5.2 });
      boxes.push({ minX: 87.9, maxX: 88.5, minZ: -42.0, maxZ: -35.0, minY: uY - 0.5, maxY: uY + 5.2 });
      boxes.push({ minX: 77.3, maxX: 88.7, minZ: -42.2, maxZ: -34.8, minY: uY + 4.9, maxY: uY + 5.6 });
      boxes.push({ minX: 78.2, maxX: 87.2, minZ: -33.5, maxZ: -21.8, minY: uY - 0.5, maxY: uY + 4.4 });
      boxes.push({ minX: 71.0, maxX: 85.5, minZ: -16.5, maxZ: -13.9, minY: uY - 0.5, maxY: uY + 3.1 });

      // Boulevard & Cypress Trees inside UDL campus
      for (const [tx, tz] of [
        [14.5, -49.2],
        [23.5, -49.2],
        [32.2, -49.2],
        [56.0, -49.2],
        [68.0, -49.2],
        [78.5, -48.0],
        [88.2, -45.5],
        [75.6, -42.5],
        [55.6, -24.5],
        [33.4, -22.5],
        [19.5, -24.0],
        [35.2, -16.8],
        [40.0, -15.5],
        [46.5, -16.2],
        [52.5, -21.5],
      ]) {
        boxes.push({
          minX: tx - 0.28,
          maxX: tx + 0.28,
          minZ: tz - 0.28,
          maxZ: tz + 0.28,
          minY: uY - 0.2,
          maxY: uY + 4.4,
        });
      }
    } else if (s.kind === 'whitebox') {
      boxes.push({
        minX: WHITEBOX_POS.x - 0.75,
        maxX: WHITEBOX_POS.x + 0.75,
        minZ: WHITEBOX_POS.z - 0.9,
        maxZ: WHITEBOX_POS.z + 0.9,
        minY: h - 0.2,
        maxY: h + 1.4,
      });
    } else if (s.kind === 'house' || s.kind === 'bunker') {
      const hw = s.width * 0.5;
      const hd = s.depth * 0.5;
      const wallT = 0.55;
      boxes.push({ minX: s.x - hw, maxX: s.x + hw, minZ: s.z - hd, maxZ: s.z - hd + wallT, minY: h - 0.5, maxY: h + s.height });
      boxes.push({ minX: s.x - hw, maxX: s.x - hw + wallT, minZ: s.z - hd, maxZ: s.z + hd, minY: h - 0.5, maxY: h + s.height });
      boxes.push({ minX: s.x + hw - wallT, maxX: s.x + hw, minZ: s.z - hd, maxZ: s.z + hd, minY: h - 0.5, maxY: h + s.height });
      boxes.push({ minX: s.x - hw, maxX: s.x - 1.4, minZ: s.z + hd - wallT, maxZ: s.z + hd, minY: h - 0.5, maxY: h + s.height });
      boxes.push({ minX: s.x + 1.4, maxX: s.x + hw, minZ: s.z + hd - wallT, maxZ: s.z + hd, minY: h - 0.5, maxY: h + s.height });
      // Roof solid slab (prevents aerial drones/aircraft diving through roof while players walk inside!)
      boxes.push({
        minX: s.x - hw - 0.3,
        maxX: s.x + hw + 0.3,
        minZ: s.z - hd - 0.3,
        maxZ: s.z + hd + 0.3,
        minY: h + s.height - 0.15,
        maxY: h + s.height + (s.kind === 'house' ? 2.4 : 0.95),
      });
    } else if (s.kind === 'cave') {
      // Back & side cavern rock walls + arch pillars + overhead ceiling slab
      boxes.push({ minX: s.x - 5.6, maxX: s.x + 5.6, minZ: s.z - 5.8, maxZ: s.z - 3.6, minY: h - 0.5, maxY: h + s.height });
      boxes.push({ minX: s.x - 5.6, maxX: s.x - 3.6, minZ: s.z - 3.6, maxZ: s.z + 2.8, minY: h - 0.5, maxY: h + s.height });
      boxes.push({ minX: s.x + 3.6, maxX: s.x + 5.6, minZ: s.z - 3.6, maxZ: s.z + 2.8, minY: h - 0.5, maxY: h + s.height });
      boxes.push({ minX: s.x - 5.8, maxX: s.x + 5.8, minZ: s.z - 5.6, maxZ: s.z + 3.0, minY: h + 3.2, maxY: h + s.height + 1.1 });
    } else if (s.kind === 'ruin') {
      if (s.id === 'ruin_north') {
        // Watchtower 4 timber support legs + upper deck & pitched roof
        for (const [px, pz] of [
          [-2.2, -2.2],
          [2.2, -2.2],
          [-2.2, 2.2],
          [2.2, 2.2],
        ]) {
          boxes.push({
            minX: s.x + px - 0.32,
            maxX: s.x + px + 0.32,
            minZ: s.z + pz - 0.32,
            maxZ: s.z + pz + 0.32,
            minY: h - 0.5,
            maxY: h + 7.5,
          });
        }
        boxes.push({
          minX: s.x - 2.9,
          maxX: s.x + 2.9,
          minZ: s.z - 2.9,
          maxZ: s.z + 2.9,
          minY: h + 7.1,
          maxY: h + 10.6,
        });
      } else {
        // Stone archway / Old Chapel Ruins: 4 thick pillars + rear overhead beam
        for (let i = 0; i < 4; i++) {
          const px = s.x + (i % 2 === 0 ? -1 : 1) * 2.4;
          const pz = s.z + (i < 2 ? -1 : 1) * 2.4;
          boxes.push({
            minX: px - 0.65,
            maxX: px + 0.65,
            minZ: pz - 0.65,
            maxZ: pz + 0.65,
            minY: h - 0.5,
            maxY: h + 4.7,
          });
        }
        boxes.push({
          minX: s.x - 3.0,
          maxX: s.x + 3.0,
          minZ: s.z - 3.0,
          maxZ: s.z - 1.8,
          minY: h + 3.85,
          maxY: h + 4.95,
        });
      }
    }
  }

  appendDynamicSharedColliders(boxes, true);
  return boxes;
}

export function getRubbleColliders(): ColliderBox[] {
  const boxes: ColliderBox[] = [];
  // Only remaining 130 burned trunks + boulders + logs + containers + barriers + sandbags + crates + war dugouts
  const trees = getForestTreeSpecs();
  const burnedCount = Math.min(trees.length, 130);
  for (let i = 0; i < burnedCount; i++) {
    const t = trees[i];
    const ty = groundHeightAt(t.x, t.z);
    const trunkR = 0.44 * t.scale;
    boxes.push({
      minX: t.x - trunkR,
      maxX: t.x + trunkR,
      minZ: t.z - trunkR,
      maxZ: t.z + trunkR,
      minY: ty - 0.5,
      maxY: ty + 3.8 * t.scaleY,
    });
  }
  for (const prop of getEnvironmentCoverSpecs()) {
    const ph = groundHeightAt(prop.x, prop.z);
    if (prop.kind === 'log') {
      boxes.push(makeOrientedBox(prop.x, prop.z, 4.4, 1.05, ph - 0.4, ph + 0.95, prop.rotY));
    } else {
      boxes.push({
        minX: prop.x - prop.collisionRadius,
        maxX: prop.x + prop.collisionRadius,
        minZ: prop.z - prop.collisionRadius,
        maxZ: prop.z + prop.collisionRadius,
        minY: ph - 0.5,
        maxY: ph + prop.scaleY * 1.45,
      });
    }
  }
  for (const op of getOutpostPropSpecs()) {
    const oh = groundHeightAt(op.x, op.z);
    boxes.push(makeOrientedBox(op.x, op.z, op.halfW * 2, op.halfD * 2, oh - 0.4, oh + op.height, op.rotY));
  }
  const dugoutParts = getWarDugoutLocalParts();
  for (const dg of WAR_DUGOUTS) {
    const dh = groundHeightAt(dg.x, dg.z);
    for (const part of dugoutParts) {
      const wp = localToWorld(dg.x, dg.z, dg.yaw, part.lx, part.lz);
      boxes.push(makeOrientedBox(wp.x, wp.z, part.w, part.d, dh + part.minYOff, dh + part.maxYOff, dg.yaw));
    }
  }
  for (const tr of MILITARY_TRENCH_LINES) {
    const th = groundHeightAt(tr.x, tr.z);
    for (const part of getMilitaryTrenchLocalParts(tr)) {
      const wp = localToWorld(tr.x, tr.z, tr.yaw, part.lx, part.lz);
      boxes.push(makeOrientedBox(wp.x, wp.z, part.w, part.d, th + part.minYOff, th + part.maxYOff, tr.yaw));
    }
  }
  return boxes;
}

/**
 * Clamp ground operatives & land vehicles cleanly onto dry sand / wet shoreline edge.
 * Players can reach the beach and view the open sea, but cannot swim into water.
 */
export function clampGroundToIslandShore(x: number, z: number, radius = 0.5): { x: number; z: number } {
  let nx = x;
  let nz = z;
  const dist = Math.hypot(nx, nz);
  if (dist > 0.0001) {
    const shoreR = islandShoreRadiusAt(nx, nz);
    const maxLandR = shoreR - 1.8 - Math.min(2.6, radius * 0.5);
    if (dist > maxLandR) {
      const scale = maxLandR / dist;
      nx *= scale;
      nz *= scale;
    }
    // Safety height check so deep dips at shoreline also stop at shallow edge
    for (let step = 0; step < 5; step++) {
      if (groundHeightAt(nx, nz) >= SEA_LEVEL_Y + 0.25) break;
      const curR = Math.hypot(nx, nz);
      if (curR <= 1) break;
      const pull = (curR - 1.1) / curR;
      nx *= pull;
      nz *= pull;
    }
  }
  return { x: nx, z: nz };
}

function pushCircleOutOfBox2D(
  nx: number,
  nz: number,
  radius: number,
  b: ColliderBox
): { x: number; z: number; hit: boolean; normalX: number; normalZ: number } {
  if (b.yaw !== undefined && b.cx !== undefined && b.cz !== undefined && b.halfW !== undefined && b.halfD !== undefined) {
    // Rotate circle center into box local space
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const dxW = nx - b.cx;
    const dzW = nz - b.cz;
    // Inverse rotation (R(-yaw)): localX = dxW*cos - dzW*sin, localZ = dxW*sin + dzW*cos
    const lx = dxW * c - dzW * s;
    const lz = dxW * s + dzW * c;
    const clampedX = Math.max(-b.halfW, Math.min(lx, b.halfW));
    const clampedZ = Math.max(-b.halfD, Math.min(lz, b.halfD));
    const dlx = lx - clampedX;
    const dlz = lz - clampedZ;
    const dSq = dlx * dlx + dlz * dlz;
    if (dSq >= radius * radius) {
      return { x: nx, z: nz, hit: false, normalX: 0, normalZ: 0 };
    }
    let pushLx = 0;
    let pushLz = 0;
    if (dSq > 1e-8) {
      const d = Math.sqrt(dSq);
      const overlap = radius - d;
      pushLx = (dlx / d) * overlap;
      pushLz = (dlz / d) * overlap;
    } else {
      // Center is inside box: push out along nearest face
      const penX = b.halfW - Math.abs(lx);
      const penZ = b.halfD - Math.abs(lz);
      if (penX < penZ) {
        pushLx = (lx >= 0 ? 1 : -1) * (penX + radius);
      } else {
        pushLz = (lz >= 0 ? 1 : -1) * (penZ + radius);
      }
    }
    // Transform push vector back to world space via R(yaw)
    const wx = pushLx * c + pushLz * s;
    const wz = -pushLx * s + pushLz * c;
    const wLen = Math.hypot(wx, wz) || 1;
    return { x: nx + wx, z: nz + wz, hit: true, normalX: wx / wLen, normalZ: wz / wLen };
  }

  const closestX = Math.max(b.minX, Math.min(nx, b.maxX));
  const closestZ = Math.max(b.minZ, Math.min(nz, b.maxZ));
  const dx = nx - closestX;
  const dz = nz - closestZ;
  const dSq = dx * dx + dz * dz;
  if (dSq >= radius * radius) {
    return { x: nx, z: nz, hit: false, normalX: 0, normalZ: 0 };
  }
  if (dSq > 1e-8) {
    const d = Math.sqrt(dSq);
    const overlap = radius - d;
    const ux = dx / d;
    const uz = dz / d;
    return { x: nx + ux * overlap, z: nz + uz * overlap, hit: true, normalX: ux, normalZ: uz };
  }
  // Center is deeply inside axis-aligned box: push out along shortest axis
  const centerX = (b.minX + b.maxX) * 0.5;
  const centerZ = (b.minZ + b.maxZ) * 0.5;
  const halfW = (b.maxX - b.minX) * 0.5;
  const halfD = (b.maxZ - b.minZ) * 0.5;
  const penX = halfW - Math.abs(nx - centerX);
  const penZ = halfD - Math.abs(nz - centerZ);
  if (penX < penZ) {
    const sign = nx >= centerX ? 1 : -1;
    return { x: nx + sign * (penX + radius), z: nz, hit: true, normalX: sign, normalZ: 0 };
  }
  const sign = nz >= centerZ ? 1 : -1;
  return { x: nx, z: nz + sign * (penZ + radius), hit: true, normalX: 0, normalZ: sign };
}

export function resolvePlayerWorldCollision(
  x: number,
  z: number,
  radius: number,
  colliders: ColliderBox[],
  entityY?: number
): { x: number; z: number } {
  const shoreClamped = clampGroundToIslandShore(x, z, radius);
  let nx = shoreClamped.x;
  let nz = shoreClamped.z;

  const baseY = entityY ?? groundHeightAt(nx, nz);
  const entityMinY = baseY + 0.05;
  const entityMaxY = baseY + 1.85;

  for (let pass = 0; pass < 2; pass++) {
    for (const b of colliders) {
      if (nx + radius < b.minX || nx - radius > b.maxX || nz + radius < b.minZ || nz - radius > b.maxZ) {
        continue;
      }
      if (entityMaxY <= (b.minY ?? -999) || entityMinY >= b.maxY) {
        continue;
      }
      const res = pushCircleOutOfBox2D(nx, nz, radius, b);
      nx = res.x;
      nz = res.z;
    }
  }

  return { x: nx, z: nz };
}

export function resolveEntityWorldCollision3D(params: {
  x: number;
  y: number;
  z: number;
  prevY?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  radius: number;
  minYOffset: number;
  maxYOffset: number;
  colliders: ColliderBox[];
  allowWater?: boolean;
  maxAirRadius?: number;
}): {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  collided: boolean;
} {
  let nx = params.x;
  let ny = params.y;
  let nz = params.z;
  let nvx = params.vx ?? 0;
  let nvy = params.vy ?? 0;
  let nvz = params.vz ?? 0;
  let collided = false;

  if (!params.allowWater) {
    const shore = clampGroundToIslandShore(nx, nz, params.radius);
    if (shore.x !== nx || shore.z !== nz) collided = true;
    nx = shore.x;
    nz = shore.z;
  } else {
    const airLim = params.maxAirRadius ?? WORLD_AIRSPACE_RADIUS;
    const dist = Math.hypot(nx, nz);
    if (dist > airLim) {
      const s = airLim / dist;
      nx *= s;
      nz *= s;
      collided = true;
    }
  }

  const prevBottom = (params.prevY ?? ny) + params.minYOffset;

  for (let pass = 0; pass < 2; pass++) {
    for (const b of params.colliders) {
      if (
        nx + params.radius < b.minX ||
        nx - params.radius > b.maxX ||
        nz + params.radius < b.minZ ||
        nz - params.radius > b.maxZ
      ) {
        continue;
      }
      const entityBottom = ny + params.minYOffset;
      const entityTop = ny + params.maxYOffset;
      const boxMinY = b.minY ?? -999;
      if (entityTop <= boxMinY || entityBottom >= b.maxY) {
        continue;
      }

      const push = pushCircleOutOfBox2D(nx, nz, params.radius, b);
      if (!push.hit) continue;
      collided = true;

      // If descending onto a roof / cover top from above, rest/deflect cleanly upward rather than pushing sideways
      if (prevBottom >= b.maxY - 0.9 && entityBottom < b.maxY) {
        ny = b.maxY - params.minYOffset + 0.04;
        if (nvy < 0) nvy = 0;
        continue;
      }

      nx = push.x;
      nz = push.z;
      const inward = nvx * push.normalX + nvz * push.normalZ;
      if (inward < 0) {
        nvx -= inward * push.normalX;
        nvz -= inward * push.normalZ;
      }
    }
  }

  return { x: nx, y: ny, z: nz, vx: nvx, vy: nvy, vz: nvz, collided };
}
