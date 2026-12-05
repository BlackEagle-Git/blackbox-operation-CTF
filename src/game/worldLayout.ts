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

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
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

export const WORLD_PLAY_RADIUS = 138;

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
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function groundHeightAt(x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z);

  // Multi-layered folded ridge & valley topography (complex terrain, no flat open plains)
  const broadWaves =
    Math.sin(x * 0.031 + 0.4) * Math.cos(z * 0.027 - 0.3) * 3.4 +
    Math.cos((x * 0.65 - z * 0.75) * 0.024) * 2.2;

  // Sharp rocky ridges via folded abs-sine
  const ridgeA = (1 - Math.abs(Math.sin(x * 0.026 + z * 0.019))) * 3.6 - 1.2;
  const ridgeB = (1 - Math.abs(Math.cos(x * 0.018 - z * 0.029))) * 2.5 - 0.9;
  const microUndulation =
    Math.sin(x * 0.095 + z * 0.05) * 0.65 + Math.cos(z * 0.11 - x * 0.04) * 0.45;

  // Winding sunken creek ravine slicing diagonally through the forest
  const creekCenterX = 18 * Math.sin(z * 0.028) + z * 0.28 - 10;
  const distFromCreek = Math.abs(x - creekCenterX);
  const ravineCut = -3.4 * Math.exp(-(distFromCreek * distFromCreek) / (2 * 11 * 11));

  // Elevated mountain massif around the Western Gorge Cavern
  const dxWb = x - (-112 - 4);
  const dzWb = z - (-28 - 2);
  const distWbCore = Math.hypot(dxWb, dzWb);
  const canyonOpening = Math.exp(-Math.pow((x - (-112 + 7)) / 7, 2) - Math.pow((z - (-28 + 11)) / 7, 2));
  const mountainRing =
    Math.max(0, 1 - Math.abs(distWbCore - 22) / 14) * 6.4 * (1 - canyonOpening * 0.95);

  let rawH = broadWaves + ridgeA + ridgeB + microUndulation + ravineCut + mountainRing;

  // Smoothly flatten only local building/cave/spawn pockets so entrances remain flush
  let flattenWeight = 1;
  for (const p of FLATTENED_POCKETS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.outerR) {
      flattenWeight = Math.min(flattenWeight, smoothstep(p.innerR, p.outerR, d));
    }
  }

  // Keep floor baseline smooth around structures
  const anchorHeight = broadWaves * 0.45 + ravineCut * 0.25;
  let h = anchorHeight + (rawH - anchorHeight) * flattenWeight;

  // Flat landscaped campus plateau for Djillali Liabès University (with 14m transition skirt)
  const dxUdl = Math.max(0, UNIVERSITY_BOUNDS.minX - x, x - UNIVERSITY_BOUNDS.maxX);
  const dzUdl = Math.max(0, UNIVERSITY_BOUNDS.minZ - z, z - UNIVERSITY_BOUNDS.maxZ);
  const dUdl = Math.hypot(dxUdl, dzUdl);
  if (dUdl < 14) {
    const udlBlend = 1 - smoothstep(0, 14, dUdl);
    h = h * (1 - udlBlend) + UNIVERSITY_BASE_Y * udlBlend;
  }

  // Perimeter ridge beyond play boundary, capped cleanly so terrain never domes overhead
  if (distFromCenter > WORLD_PLAY_RADIUS + 2) {
    const t = (distFromCenter - (WORLD_PLAY_RADIUS + 2)) / 24;
    h += Math.min(18, t * t * 4.5);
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

  // 5 Forest Structures (4 houses + western gorge cave)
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

let cachedCoverProps: CoverPropSpec[] | null = null;

export function getEnvironmentCoverSpecs(): CoverPropSpec[] {
  if (cachedCoverProps) return cachedCoverProps;
  const props: CoverPropSpec[] = [];

  for (let i = 0; i < 240 && props.length < 138; i++) {
    const a = i * 2.399963;
    const r = 16 + ((i * 29.3) % 119);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;

    // Keep clear of Djillali Liabès University plateau, spawn clearings, supply stations, and structures
    let blocked = isInsideUniversityClearZone(x, z, 3);
    if (!blocked) {
      for (const sp of SPAWN_POINTS) {
        if (Math.hypot(x - sp.x, z - sp.z) < 8) {
          blocked = true;
          break;
        }
      }
    }
    if (!blocked) {
      for (const s of STRUCTURES) {
        if (s.kind === 'university' || s.kind === 'whitebox') continue;
        if (Math.hypot(x - s.x, z - s.z) < 11) {
          blocked = true;
          break;
        }
      }
    }
    if (!blocked) {
      for (const st of SUPPLY_STATIONS) {
        if (Math.hypot(x - st.x, z - st.z) < 5) {
          blocked = true;
          break;
        }
      }
    }
    if (blocked) continue;

    const isLog = i % 4 === 0;
    if (isLog) {
      props.push({
        kind: 'log',
        x,
        z,
        rotY: (i * 1.13) % (Math.PI * 2),
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1,
        collisionRadius: 1.15,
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
        collisionRadius: sc * 1.18,
      });
    }
  }

  cachedCoverProps = props;
  return props;
}

// Generate wall colliders for Djillali Liabès University, EEDIS Lab, houses, caves, and tactical boulders
export function getStructureColliders(): ColliderBox[] {
  const boxes: ColliderBox[] = [];
  for (const s of STRUCTURES) {
    const h = groundHeightAt(s.x, s.z);
    if (s.kind === 'university') {
      const uY = UNIVERSITY_BASE_Y;
      // 1. North Boulevard Perimeter Fence (z = -57) with wide tactical gates
      boxes.push({ minX: 9.0, maxX: 23.5, minZ: -57.35, maxZ: -56.65, maxY: uY + 2.4 });
      boxes.push({ minX: 28.5, maxX: 41.5, minZ: -57.35, maxZ: -56.65, maxY: uY + 2.4 });
      boxes.push({ minX: 48.5, maxX: 63.0, minZ: -57.35, maxZ: -56.65, maxY: uY + 2.4 });
      boxes.push({ minX: 69.0, maxX: 87.0, minZ: -57.35, maxZ: -56.65, maxY: uY + 2.4 });

      // 2. Département d'Informatique / Dark-Slate Central Library Wing (x: [34, 54], z: [-45, -31])
      // North wall with wide 3.6m central marble portico doorway [43.2, 46.8]
      boxes.push({ minX: 34.0, maxX: 43.2, minZ: -45.4, maxZ: -44.7, maxY: uY + 5.6 });
      boxes.push({ minX: 46.8, maxX: 54.0, minZ: -45.4, maxZ: -44.7, maxY: uY + 5.6 });
      // South wall with 3.5m courtyard exit doorway [42.5, 46.0]
      boxes.push({ minX: 34.0, maxX: 42.5, minZ: -31.3, maxZ: -30.7, maxY: uY + 5.6 });
      boxes.push({ minX: 46.0, maxX: 54.0, minZ: -31.3, maxZ: -30.7, maxY: uY + 5.6 });
      // West wall with 3.5m passage to Courtyard/PAIISE [-40.0, -36.5]
      boxes.push({ minX: 34.0, maxX: 34.6, minZ: -45.0, maxZ: -40.0, maxY: uY + 5.6 });
      boxes.push({ minX: 34.0, maxX: 34.6, minZ: -36.5, maxZ: -31.0, maxY: uY + 5.6 });
      // East wall with 3.5m covered corridor passage toward EEDIS Lab [-40.0, -36.5]
      boxes.push({ minX: 53.4, maxX: 54.0, minZ: -45.0, maxZ: -40.0, maxY: uY + 5.6 });
      boxes.push({ minX: 53.4, maxX: 54.0, minZ: -36.5, maxZ: -31.0, maxY: uY + 5.6 });
      // Portico blue front pillar (x=45, z=-47.6)
      boxes.push({ minX: 44.65, maxX: 45.35, minZ: -47.95, maxZ: -47.25, maxY: uY + 4.4 });

      // 3. West-Central Long Bar — PAIISE Café & Pedagogic Wing (x: [21, 31], z: [-45, -23])
      boxes.push({ minX: 21.0, maxX: 31.0, minZ: -45.3, maxZ: -44.7, maxY: uY + 4.8 });
      boxes.push({ minX: 21.0, maxX: 24.4, minZ: -23.3, maxZ: -22.7, maxY: uY + 4.8 });
      boxes.push({ minX: 27.6, maxX: 31.0, minZ: -23.3, maxZ: -22.7, maxY: uY + 4.8 });
      // West wall with open access doorway [-38.0, -34.0]
      boxes.push({ minX: 21.0, maxX: 21.6, minZ: -45.0, maxZ: -38.0, maxY: uY + 4.8 });
      boxes.push({ minX: 21.0, maxX: 21.6, minZ: -34.0, maxZ: -23.0, maxY: uY + 4.8 });
      // East wall facing courtyard with double doorway [-37.5, -34.0]
      boxes.push({ minX: 30.4, maxX: 31.0, minZ: -45.0, maxZ: -37.5, maxY: uY + 4.8 });
      boxes.push({ minX: 30.4, maxX: 31.0, minZ: -34.0, maxZ: -23.0, maxY: uY + 4.8 });

      // 4. NW Courtyard Admin Cluster (x: [9.5, 19.0], z: [-51.5, -40.5]) with South Courtyard Opening
      boxes.push({ minX: 9.5, maxX: 19.0, minZ: -51.7, maxZ: -51.1, maxY: uY + 4.6 });
      boxes.push({ minX: 9.5, maxX: 10.1, minZ: -51.5, maxZ: -40.5, maxY: uY + 4.6 });
      boxes.push({ minX: 18.4, maxX: 19.0, minZ: -51.5, maxZ: -44.5, maxY: uY + 4.6 });
      boxes.push({ minX: 9.5, maxX: 13.0, minZ: -41.1, maxZ: -40.5, maxY: uY + 4.6 });
      boxes.push({ minX: 16.0, maxX: 19.0, minZ: -41.1, maxZ: -40.5, maxY: uY + 4.6 });

      // 5. SW Stepped Classroom Wing above Hairpin Loop (x: [8.5, 19.0], z: [-33.5, -22.5])
      boxes.push({ minX: 8.5, maxX: 19.0, minZ: -33.7, maxZ: -33.1, maxY: uY + 5.2 });
      boxes.push({ minX: 8.5, maxX: 19.0, minZ: -23.1, maxZ: -22.5, maxY: uY + 5.2 });
      boxes.push({ minX: 8.5, maxX: 9.1, minZ: -33.5, maxZ: -22.5, maxY: uY + 5.2 });
      boxes.push({ minX: 18.4, maxX: 19.0, minZ: -33.5, maxZ: -29.8, maxY: uY + 5.2 });
      boxes.push({ minX: 18.4, maxX: 19.0, minZ: -26.2, maxZ: -22.5, maxY: uY + 5.2 });

      // 6. South Retaining Perimeter Wall with Wide Forest Assault Gates (z = -12.5)
      boxes.push({ minX: 14.0, maxX: 25.0, minZ: -12.8, maxZ: -12.2, maxY: uY + 2.6 });
      boxes.push({ minX: 29.5, maxX: 43.0, minZ: -12.8, maxZ: -12.2, maxY: uY + 2.6 });
      boxes.push({ minX: 48.0, maxX: 62.5, minZ: -12.8, maxZ: -12.2, maxY: uY + 2.6 });
      boxes.push({ minX: 67.5, maxX: 86.0, minZ: -12.8, maxZ: -12.2, maxY: uY + 2.6 });

      // 7. Laboratoire de Recherche EEDIS (x: [57, 74], z: [-45, -31])
      // North wall with 4m Boulevard entrance [63.5, 67.5]
      boxes.push({ minX: 57.0, maxX: 63.5, minZ: -45.4, maxZ: -44.7, maxY: uY + 4.9 });
      boxes.push({ minX: 67.5, maxX: 74.0, minZ: -45.4, maxZ: -44.7, maxY: uY + 4.9 });
      // South wall with 4m Amphitheater doorway [63.5, 67.5]
      boxes.push({ minX: 57.0, maxX: 63.5, minZ: -31.3, maxZ: -30.7, maxY: uY + 4.9 });
      boxes.push({ minX: 67.5, maxX: 74.0, minZ: -31.3, maxZ: -30.7, maxY: uY + 4.9 });
      // West wall with 3.5m CS-to-EEDIS bridge doorway [-40.0, -36.5]
      boxes.push({ minX: 57.0, maxX: 57.6, minZ: -45.0, maxZ: -40.0, maxY: uY + 4.9 });
      boxes.push({ minX: 57.0, maxX: 57.6, minZ: -36.5, maxZ: -31.0, maxY: uY + 4.9 });
      // East wall with doorway [-39.5, -36.0] toward East 4-Wedge Amphitheater Plaza
      boxes.push({ minX: 73.4, maxX: 74.0, minZ: -45.0, maxZ: -39.5, maxY: uY + 4.9 });
      boxes.push({ minX: 73.4, maxX: 74.0, minZ: -36.0, maxZ: -31.0, maxY: uY + 4.9 });

      // 8. East Radial 4-Wedge Amphitheater Lobby Head-House & Halls (x: [77.5, 88.5], z: [-42.0, -14.0])
      boxes.push({ minX: 77.5, maxX: 88.5, minZ: -42.3, maxZ: -41.7, maxY: uY + 5.2 });
      boxes.push({ minX: 77.5, maxX: 81.5, minZ: -35.3, maxZ: -34.7, maxY: uY + 5.2 });
      boxes.push({ minX: 85.0, maxX: 88.5, minZ: -35.3, maxZ: -34.7, maxY: uY + 5.2 });
      boxes.push({ minX: 87.9, maxX: 88.5, minZ: -42.0, maxZ: -35.0, maxY: uY + 5.2 });
      // 4 Splayed Auditorium Wedge Block & SE Concrete Gallery Bar
      boxes.push({ minX: 78.2, maxX: 87.2, minZ: -33.5, maxZ: -21.8, maxY: uY + 4.3 });
      boxes.push({ minX: 71.0, maxX: 85.5, minZ: -16.5, maxZ: -13.9, maxY: uY + 3.0 });
    } else if (s.kind === 'whitebox') {
      // Compact Research Workstation Desk holding the Whitebox Laptop inside EEDIS Lab
      boxes.push({
        minX: WHITEBOX_POS.x - 0.75,
        maxX: WHITEBOX_POS.x + 0.75,
        minZ: WHITEBOX_POS.z - 0.9,
        maxZ: WHITEBOX_POS.z + 0.9,
        maxY: h + 1.4,
      });
    } else if (s.kind === 'house' || s.kind === 'bunker') {
      const hw = s.width * 0.5;
      const hd = s.depth * 0.5;
      const wallT = 0.55;
      boxes.push({ minX: s.x - hw, maxX: s.x + hw, minZ: s.z - hd, maxZ: s.z - hd + wallT, maxY: h + s.height });
      boxes.push({ minX: s.x - hw, maxX: s.x - hw + wallT, minZ: s.z - hd, maxZ: s.z + hd, maxY: h + s.height });
      boxes.push({ minX: s.x + hw - wallT, maxX: s.x + hw, minZ: s.z - hd, maxZ: s.z + hd, maxY: h + s.height });
      boxes.push({ minX: s.x - hw, maxX: s.x - 1.4, minZ: s.z + hd - wallT, maxZ: s.z + hd, maxY: h + s.height });
      boxes.push({ minX: s.x + 1.4, maxX: s.x + hw, minZ: s.z + hd - wallT, maxZ: s.z + hd, maxY: h + s.height });
    } else if (s.kind === 'cave') {
      // Back & side cavern walls leaving front entrance open
      boxes.push({ minX: s.x - 5.6, maxX: s.x + 5.6, minZ: s.z - 5.8, maxZ: s.z - 3.6, maxY: h + s.height });
      boxes.push({ minX: s.x - 5.6, maxX: s.x - 3.6, minZ: s.z - 3.6, maxZ: s.z + 2.5, maxY: h + s.height });
      boxes.push({ minX: s.x + 3.6, maxX: s.x + 5.6, minZ: s.z - 3.6, maxZ: s.z + 2.5, maxY: h + s.height });
    }
  }

  for (const prop of getEnvironmentCoverSpecs()) {
    const ph = groundHeightAt(prop.x, prop.z);
    boxes.push({
      minX: prop.x - prop.collisionRadius,
      maxX: prop.x + prop.collisionRadius,
      minZ: prop.z - prop.collisionRadius,
      maxZ: prop.z + prop.collisionRadius,
      maxY: ph + (prop.kind === 'log' ? 0.9 : prop.scaleY * 1.4),
    });
  }
  return boxes;
}

export function getRubbleColliders(): ColliderBox[] {
  const boxes: ColliderBox[] = [];
  for (const prop of getEnvironmentCoverSpecs()) {
    const ph = groundHeightAt(prop.x, prop.z);
    boxes.push({
      minX: prop.x - prop.collisionRadius,
      maxX: prop.x + prop.collisionRadius,
      minZ: prop.z - prop.collisionRadius,
      maxZ: prop.z + prop.collisionRadius,
      maxY: ph + (prop.kind === 'log' ? 0.9 : prop.scaleY * 1.4),
    });
  }
  return boxes;
}

export function resolvePlayerWorldCollision(
  x: number,
  z: number,
  radius: number,
  colliders: ColliderBox[]
): { x: number; z: number } {
  let nx = x;
  let nz = z;

  const dist = Math.hypot(nx, nz);
  if (dist > WORLD_PLAY_RADIUS) {
    const scale = WORLD_PLAY_RADIUS / dist;
    nx *= scale;
    nz *= scale;
  }

  for (const b of colliders) {
    const closestX = Math.max(b.minX, Math.min(nx, b.maxX));
    const closestZ = Math.max(b.minZ, Math.min(nz, b.maxZ));
    const dx = nx - closestX;
    const dz = nz - closestZ;
    const dSq = dx * dx + dz * dz;
    if (dSq < radius * radius) {
      const d = Math.sqrt(dSq) || 0.0001;
      const overlap = radius - d;
      nx += (dx / d) * overlap;
      nz += (dz / d) * overlap;
    }
  }

  return { x: nx, z: nz };
}
