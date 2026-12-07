import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getPeekStanceSide, isBlindFireStance, SKINS } from './rules.ts';
import type { CountryCode, Gender, PeekStance, VehicleId, WeaponId } from './types.ts';
import {
  createAircraftLiveryTexture,
  createApocalypticSkyDomeTexture,
  createBarkTexture,
  createCamoTexture,
  createContactShadowTexture,
  createCorrugatedContainerTexture,
  createForestGroundTextures,
  createGlowHaloTexture,
  createMilitaryCrateTexture,
  createSandbagTexture,
  createSkyDomeTexture,
  createStoneTexture,
  createUniversityTexturePack,
  createWoodPlankTexture,
  getCountryFlagTexture,
  getWeaponSurfaceTextures,
} from './textures.ts';
import { BLACKBOX_CHALLENGES } from './cipherChallenges.ts';
import {
  getEnvironmentCoverSpecs,
  getForestTreeSpecs,
  getIslandZoneInfo,
  getOutpostPropSpecs,
  groundHeightAt,
  islandShoreRadiusAt,
  MILITARY_TRENCH_LINES,
  SEA_LEVEL_Y,
  STRUCTURES,
  TERRAIN_EXTENT,
  UNIVERSITY_BASE_Y,
  WAR_DUGOUTS,
  WHITEBOX_POS,
} from './worldLayout.ts';

function mergeClean(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = geos.map((geo) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv') {
        g.deleteAttribute(k);
      }
    }
    return g;
  });
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  return merged;
}

function transformedGeo(
  geo: THREE.BufferGeometry,
  px = 0,
  py = 0,
  pz = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1
): THREE.BufferGeometry {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
  m.compose(new THREE.Vector3(px, py, pz), q, new THREE.Vector3(sx, sy, sz));
  geo.applyMatrix4(m);
  return geo;
}

let sharedShadowTex: THREE.CanvasTexture | null = null;
function getShadowDisc(radius = 0.65): THREE.Mesh {
  if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
  const geo = new THREE.CircleGeometry(radius, 18);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: sharedShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.5,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.025;
  return m;
}

export function createOperativeMesh(gender: Gender, country: CountryCode): THREE.Group {
  const skin = SKINS[country];
  const group = new THREE.Group();
  const camoTex = createCamoTexture(country);

  // Synty POLYGON Military Pack faceted PBR material suite
  const uniformMat = new THREE.MeshStandardMaterial({
    map: camoTex,
    roughness: 0.82,
    metalness: 0.04,
    flatShading: true,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: skin.secondaryHex,
    roughness: 0.58,
    metalness: 0.18,
    flatShading: true,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: skin.accentHex,
    roughness: 0.52,
    metalness: 0.24,
    flatShading: true,
  });
  const gearDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1e2329,
    roughness: 0.68,
    metalness: 0.24,
    flatShading: true,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x171514,
    roughness: 0.78,
    metalness: 0.14,
    flatShading: true,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xd1a384,
    roughness: 0.68,
    metalness: 0.02,
    flatShading: true,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.85,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    flatShading: true,
  });
  const nvgGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  const shoulderW = gender === 'female' ? 0.54 : 0.64;
  const torsoW = gender === 'female' ? 0.42 : 0.5;

  // 1. Articulated Synty POLYGON Legs (Sculpted Cargo Trousers + Kneepads + Heavy Combat Boots + Holster)
  for (const side of [-1, 1]) {
    const legPivot = new THREE.Group();
    legPivot.name = side < 0 ? 'legL' : 'legR';
    legPivot.position.set(side * 0.135, 0.78, 0);

    const thigh = transformedGeo(new THREE.CylinderGeometry(0.112, 0.095, 0.36, 7), 0, -0.17, 0);
    const calf = transformedGeo(new THREE.CylinderGeometry(0.094, 0.082, 0.34, 7), 0, -0.49, 0.01);
    const cargoPocket = transformedGeo(
      new THREE.BoxGeometry(0.045, 0.16, 0.12),
      side * 0.095,
      -0.22,
      0.01
    );
    const legMesh = new THREE.Mesh(mergeClean([thigh, calf, cargoPocket]), uniformMat);
    legMesh.castShadow = true;

    const bootShaft = transformedGeo(new THREE.CylinderGeometry(0.086, 0.092, 0.16, 7), 0, -0.63, 0);
    const bootSole = transformedGeo(new THREE.BoxGeometry(0.165, 0.055, 0.275), 0, -0.745, -0.035);
    const bootToe = transformedGeo(new THREE.CylinderGeometry(0.068, 0.082, 0.11, 6), 0, -0.695, -0.08, Math.PI / 2);
    const kneePad = transformedGeo(new THREE.BoxGeometry(0.135, 0.125, 0.065), 0, -0.34, -0.092, -0.08);
    const strap = transformedGeo(new THREE.BoxGeometry(0.19, 0.035, 0.18), 0, -0.34, 0);

    const gearGeos: THREE.BufferGeometry[] = [kneePad, strap];
    if (side > 0) {
      // Right thigh drop-leg tactical pistol holster
      gearGeos.push(transformedGeo(new THREE.BoxGeometry(0.055, 0.18, 0.13), 0.115, -0.2, -0.02));
    }

    const bootMesh = new THREE.Mesh(mergeClean([bootShaft, bootSole, bootToe]), bootMat);
    bootMesh.castShadow = true;
    const legGearMesh = new THREE.Mesh(mergeClean(gearGeos), gearDarkMat);

    legPivot.add(legMesh, bootMesh, legGearMesh);
    group.add(legPivot);
  }

  // 2. Sculpted Multi-Faceted Torso + Balaclava/Neck Collar + JPC Plate Carrier
  const torsoMain = transformedGeo(
    new THREE.CylinderGeometry(torsoW * 0.56, torsoW * 0.46, 0.62, 8),
    0,
    1.13,
    0,
    0,
    0,
    0,
    1.08,
    1,
    0.66
  );
  const collar = transformedGeo(new THREE.CylinderGeometry(0.125, 0.145, 0.1, 8), 0, 1.44, 0);
  const torsoMesh = new THREE.Mesh(mergeClean([torsoMain, collar]), uniformMat);
  torsoMesh.castShadow = true;

  // Beveled Plate Carrier Vest (Front/Back Ballistic Plates + Side Cummerbund + Shoulder Pads)
  const plateShape = new THREE.Shape();
  plateShape.moveTo(-0.17, -0.21);
  plateShape.lineTo(0.17, -0.21);
  plateShape.lineTo(0.19, 0.05);
  plateShape.lineTo(0.12, 0.22);
  plateShape.lineTo(-0.12, 0.22);
  plateShape.lineTo(-0.19, 0.05);
  plateShape.closePath();
  const plateGeo = new THREE.ExtrudeGeometry(plateShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelSize: 0.014,
    bevelThickness: 0.014,
    bevelSegments: 1,
  });
  const frontPlate = transformedGeo(plateGeo.clone(), 0, 1.17, -0.175);
  const backPlate = transformedGeo(plateGeo, 0, 1.17, 0.13);
  const cummerbund = transformedGeo(new THREE.BoxGeometry(torsoW + 0.06, 0.24, 0.28), 0, 1.08, 0);
  const strapL = transformedGeo(new THREE.BoxGeometry(0.085, 0.05, 0.34), -0.13, 1.41, -0.01);
  const strapR = transformedGeo(new THREE.BoxGeometry(0.085, 0.05, 0.34), 0.13, 1.41, -0.01);
  const belt = transformedGeo(new THREE.BoxGeometry(torsoW + 0.05, 0.085, 0.32), 0, 0.85, 0);

  const vestMesh = new THREE.Mesh(
    mergeClean([frontPlate, backPlate, cummerbund, strapL, strapR, belt]),
    vestMat
  );
  vestMesh.castShadow = true;

  // 3. Chest Mag Pouches, Admin Pouch, Battle-Belt Pouches & Field Rucksack
  const accentGeos: THREE.BufferGeometry[] = [];
  for (let p = -1; p <= 1; p++) {
    accentGeos.push(transformedGeo(new THREE.BoxGeometry(0.088, 0.145, 0.068), p * 0.115, 1.05, -0.215));
  }
  // Upper chest admin + PTT radio pouch
  accentGeos.push(transformedGeo(new THREE.BoxGeometry(0.15, 0.095, 0.055), 0.02, 1.24, -0.205));
  accentGeos.push(transformedGeo(new THREE.BoxGeometry(0.075, 0.14, 0.065), -0.15, 1.22, -0.195));
  // Assault backpack with sleeping mat roll
  accentGeos.push(transformedGeo(new THREE.BoxGeometry(0.32, 0.42, 0.17), 0, 1.18, 0.245));
  accentGeos.push(transformedGeo(new THREE.BoxGeometry(0.28, 0.22, 0.075), 0, 1.08, 0.34));
  accentGeos.push(
    transformedGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.34, 7), 0, 0.94, 0.28, 0, 0, Math.PI / 2)
  );
  // Hip utility pouch
  accentGeos.push(transformedGeo(new THREE.BoxGeometry(0.075, 0.13, 0.13), -torsoW * 0.56, 0.85, 0.04));

  const gearMesh = new THREE.Mesh(mergeClean(accentGeos), accentMat);
  gearMesh.castShadow = true;

  const radioWhip = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.013, 0.44, 6), gearDarkMat);
  radioWhip.position.set(-0.15, 1.54, 0.25);

  // 4. Articulated Sculpted Arms (Shoulder Pad + Sleeved Bicep + Elbow Pad + Tactical Glove)
  const makeArmGroup = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.name = side < 0 ? 'armL' : 'armR';
    pivot.position.set(side * shoulderW * 0.54, 1.15, side < 0 ? -0.06 : -0.14);
    pivot.rotation.x = side < 0 ? -0.35 : -0.75;
    pivot.userData.restX = side * shoulderW * 0.54;

    const shoulderPad = transformedGeo(new THREE.CylinderGeometry(0.09, 0.075, 0.18, 7), 0, 0.16, 0);
    const forearm = transformedGeo(new THREE.CylinderGeometry(0.074, 0.062, 0.28, 7), 0, -0.06, 0);
    const elbowPad = transformedGeo(new THREE.BoxGeometry(0.095, 0.09, 0.095), 0, 0.03, 0.02);
    const glove = transformedGeo(new THREE.BoxGeometry(0.088, 0.125, 0.095), 0, -0.24, 0);

    const armSleeve = new THREE.Mesh(mergeClean([shoulderPad, forearm]), uniformMat);
    armSleeve.castShadow = true;
    const armGear = new THREE.Mesh(mergeClean([elbowPad, glove]), gearDarkMat);
    pivot.add(armSleeve, armGear);
    return pivot;
  };
  const leftArm = makeArmGroup(-1);
  const rightArm = makeArmGroup(1);

  const flagTex = getCountryFlagTexture(country);
  const flagPatch = new THREE.Mesh(
    new THREE.PlaneGeometry(0.16, 0.105),
    new THREE.MeshStandardMaterial({ map: flagTex, roughness: 0.45, metalness: 0.05 })
  );
  flagPatch.position.set(shoulderW * 0.54 + 0.088, 1.28, -0.12);
  flagPatch.rotation.y = Math.PI / 2;

  // 5. Angular Synty Head + Neck Scarf + FAST Ops-Core Helmet + ARC Rails + Comms Headset + Dual PVS-31 NVGs
  const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.165, 1), skinMat);
  head.scale.set(0.92, 1.06, 0.96);
  head.position.y = 1.62;
  head.castShadow = true;
  head.userData.hitZone = 'head';

  const gaiter = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.155, 0.12, 8), gearDarkMat);
  gaiter.position.set(0, 1.54, -0.01);
  gaiter.userData.hitZone = 'head';

  const helmShell = transformedGeo(
    new THREE.SphereGeometry(0.198, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.58),
    0,
    1.65,
    0.005
  );
  const helmRim = transformedGeo(new THREE.CylinderGeometry(0.198, 0.205, 0.045, 9), 0, 1.67, 0.005);
  const counterweight = transformedGeo(new THREE.BoxGeometry(0.12, 0.085, 0.07), 0, 1.68, 0.19);
  const helmet = new THREE.Mesh(mergeClean([helmShell, helmRim, counterweight]), vestMat);
  helmet.castShadow = true;
  helmet.userData.hitZone = 'head';

  // Headset Earcups + Side ARC Rails + NVG Mount + Dual Optics Housing
  const helmGearGeos: THREE.BufferGeometry[] = [
    transformedGeo(new THREE.BoxGeometry(0.055, 0.1, 0.095), -0.185, 1.62, 0.01),
    transformedGeo(new THREE.BoxGeometry(0.055, 0.1, 0.095), 0.185, 1.62, 0.01),
    transformedGeo(new THREE.BoxGeometry(0.025, 0.04, 0.19), -0.195, 1.69, -0.01),
    transformedGeo(new THREE.BoxGeometry(0.025, 0.04, 0.19), 0.195, 1.69, -0.01),
    transformedGeo(new THREE.BoxGeometry(0.075, 0.07, 0.065), 0, 1.72, -0.19),
    // Dual-Tube PVS-31 Night Vision Goggles (angled forward in active position)
    transformedGeo(new THREE.BoxGeometry(0.15, 0.032, 0.06), 0, 1.755, -0.225),
    transformedGeo(new THREE.CylinderGeometry(0.026, 0.028, 0.12, 7), -0.046, 1.745, -0.265, Math.PI / 2 - 0.18),
    transformedGeo(new THREE.CylinderGeometry(0.026, 0.028, 0.12, 7), 0.046, 1.745, -0.265, Math.PI / 2 - 0.18),
  ];
  const helmGear = new THREE.Mesh(mergeClean(helmGearGeos), gearDarkMat);
  helmGear.userData.hitZone = 'head';

  const nvgLensGeos = [
    transformedGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 6), -0.046, 1.735, -0.324, Math.PI / 2 - 0.18),
    transformedGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 6), 0.046, 1.735, -0.324, Math.PI / 2 - 0.18),
  ];
  const nvgLenses = new THREE.Mesh(mergeClean(nvgLensGeos), nvgGlowMat);
  nvgLenses.userData.hitZone = 'head';

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.076, 0.085), visorMat);
  visor.position.set(0, 1.635, -0.145);
  visor.userData.hitZone = 'head';

  group.add(
    torsoMesh,
    vestMesh,
    gearMesh,
    radioWhip,
    leftArm,
    rightArm,
    flagPatch,
    head,
    gaiter,
    helmet,
    helmGear,
    nvgLenses,
    visor
  );

  if (gender === 'female') {
    const hair = new THREE.Mesh(
      new THREE.CylinderGeometry(0.046, 0.024, 0.28, 7),
      new THREE.MeshStandardMaterial({ color: 0x2c1e16, roughness: 0.85, flatShading: true })
    );
    hair.position.set(0, 1.54, 0.19);
    hair.rotation.x = 0.45;
    hair.userData.hitZone = 'head';
    group.add(hair);
  }

  // 6. Carried Tactical Carbine Silhouette (M-LOK Quad Rail, PEQ-15, Holo Optic, Foregrip & Curved PMAG)
  const gunMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e242b,
    roughness: 0.3,
    metalness: 0.86,
    clearcoat: 0.25,
    flatShading: true,
  });
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(0.24, -0.03);
  bodyShape.lineTo(-0.34, -0.03);
  bodyShape.lineTo(-0.34, 0.05);
  bodyShape.lineTo(0.14, 0.05);
  bodyShape.lineTo(0.24, 0.01);
  bodyShape.closePath();
  const rifleGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 0.052,
    bevelEnabled: true,
    bevelSize: 0.008,
    bevelThickness: 0.008,
    bevelSegments: 1,
  });
  rifleGeo.rotateY(Math.PI / 2);

  const rifleMerged = mergeClean([
    transformedGeo(rifleGeo, 0.155, 1.13, -0.44),
    transformedGeo(new THREE.BoxGeometry(0.068, 0.068, 0.3), 0.18, 1.145, -0.68),
    transformedGeo(new THREE.CylinderGeometry(0.014, 0.018, 0.44, 8), 0.18, 1.15, -0.94, Math.PI / 2),
    transformedGeo(new THREE.BoxGeometry(0.035, 0.16, 0.062), 0.18, 1.03, -0.45, 0.24),
    transformedGeo(new THREE.BoxGeometry(0.044, 0.052, 0.11), 0.18, 1.2, -0.42),
    transformedGeo(new THREE.BoxGeometry(0.046, 0.034, 0.085), 0.18, 1.195, -0.73),
    transformedGeo(new THREE.BoxGeometry(0.032, 0.08, 0.038), 0.18, 1.08, -0.7),
  ]);
  const rifleBody = new THREE.Mesh(rifleMerged, gunMat);

  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0.18, 1.15, -1.16);

  const rifleRig = new THREE.Group();
  rifleRig.name = 'rifleRig';
  rifleRig.add(rifleBody, muzzle);

  group.add(rifleRig, getShadowDisc(0.62));
  return group;
}

export function animateOperativeWalk(
  group: THREE.Group,
  walkPhase: number,
  moving: boolean,
  peekMode: PeekStance = 'none'
): void {
  const legL = group.getObjectByName('legL');
  const legR = group.getObjectByName('legR');
  const armL = group.getObjectByName('armL');
  const armR = group.getObjectByName('armR');
  const rifleRig = group.getObjectByName('rifleRig');

  const swing = moving ? Math.sin(walkPhase) * 0.58 : 0;
  if (legL) legL.rotation.x += (swing - legL.rotation.x) * 0.28;
  if (legR) legR.rotation.x += (-swing - legR.rotation.x) * 0.28;

  const side = getPeekStanceSide(peekMode);
  const isBlind = isBlindFireStance(peekMode);
  const restArmLX = typeof armL?.userData?.restX === 'number' ? armL.userData.restX : -0.32;
  const restArmRX = typeof armR?.userData?.restX === 'number' ? armR.userData.restX : 0.32;

  if (isBlind && side !== 0) {
    // Blind-fire around corner: torso stays tucked behind cover while arms & rifle reach laterally out
    if (armL) {
      const targetLX = side * 0.42 + (side < 0 ? -0.06 : 0.14);
      armL.position.x += (targetLX - armL.position.x) * 0.28;
      armL.position.z += (-0.28 - armL.position.z) * 0.28;
      armL.rotation.x += (-0.98 - armL.rotation.x) * 0.28;
      armL.rotation.z += (-side * 0.85 - armL.rotation.z) * 0.28;
    }
    if (armR) {
      const targetRX = side * 0.48 + (side < 0 ? 0.08 : 0.14);
      armR.position.x += (targetRX - armR.position.x) * 0.28;
      armR.position.z += (-0.34 - armR.position.z) * 0.28;
      armR.rotation.x += (-1.04 - armR.rotation.x) * 0.28;
      armR.rotation.z += (-side * 0.92 - armR.rotation.z) * 0.28;
    }
    if (rifleRig) {
      rifleRig.position.x += (side * 0.58 - rifleRig.position.x) * 0.28;
      rifleRig.position.y += (0.04 - rifleRig.position.y) * 0.28;
      rifleRig.position.z += (-0.2 - rifleRig.position.z) * 0.28;
      rifleRig.rotation.z += (-side * 0.36 - rifleRig.rotation.z) * 0.28;
    }
  } else {
    if (armL) {
      armL.position.x += (restArmLX - armL.position.x) * 0.25;
      armL.position.z += (-0.06 - armL.position.z) * 0.25;
      armL.rotation.x += (-0.35 - swing * 0.38 - armL.rotation.x) * 0.25;
      armL.rotation.z += (0 - armL.rotation.z) * 0.25;
    }
    if (armR) {
      armR.position.x += (restArmRX - armR.position.x) * 0.25;
      armR.position.z += (-0.14 - armR.position.z) * 0.25;
      armR.rotation.x += (-0.75 - armR.rotation.x) * 0.25;
      armR.rotation.z += (0 - armR.rotation.z) * 0.25;
    }
    if (rifleRig) {
      rifleRig.position.x += (0 - rifleRig.position.x) * 0.25;
      rifleRig.position.y += (0 - rifleRig.position.y) * 0.25;
      rifleRig.position.z += (0 - rifleRig.position.z) * 0.25;
      rifleRig.rotation.z += (0 - rifleRig.rotation.z) * 0.25;
    }
  }
}

export function createNameplateSprite(
  name: string,
  country: CountryCode,
  isAdmin = false
): THREE.Sprite | null {
  const trimmed = name.trim();
  if (!trimmed) return null;

  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 68;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const badgeColors: Record<CountryCode, string> = {
    usa: '#2563eb',
    russia: '#dc2626',
    china: '#b91c1c',
    algeria: '#16a34a',
    uk: '#1d4ed8',
  };
  const tag = isAdmin ? 'CMD' : country.toUpperCase().slice(0, 3);
  const label = trimmed.slice(0, 18);

  // Dark tactical nameplate pill background
  ctx.fillStyle = 'rgba(9, 14, 23, 0.82)';
  ctx.strokeStyle = isAdmin ? 'rgba(245, 158, 11, 0.9)' : 'rgba(148, 163, 184, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(14, 10, canvas.width - 28, canvas.height - 20, 10);
  ctx.fill();
  ctx.stroke();

  // Country tag chip
  ctx.fillStyle = isAdmin ? '#d97706' : badgeColors[country] || '#334155';
  ctx.beginPath();
  ctx.roundRect(22, 17, 58, canvas.height - 34, 6);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tag, 51, canvas.height / 2 + 1);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, 92, canvas.height / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.name = 'nameplate';
  sprite.scale.set(2.1, 0.45, 1);
  sprite.position.set(0, 2.25, 0);
  return sprite;
}

function createContouredExtrude(
  points: Array<[number, number]>,
  width: number,
  bevel = 0.004
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.004, width - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
  });
  // Center along Z then rotate Y so X(+forward? Wait: X=Z_model, Y=Y_model, centered on X)
  geo.translate(0, 0, -Math.max(0.004, width - bevel * 2) * 0.5);
  geo.rotateY(Math.PI / 2);
  return geo;
}

export function createWeaponViewModel(weaponId: WeaponId, country: CountryCode = 'usa'): THREE.Group {
  const g = new THREE.Group();
  const { gunmetalMap, walnutMap, railBump } = getWeaponSurfaceTextures(4);
  const camoTex = createCamoTexture(country);

  const darkSteel = new THREE.MeshPhysicalMaterial({
    color: 0x2a313c,
    map: gunmetalMap,
    roughness: 0.28,
    metalness: 0.88,
    clearcoat: 0.28,
    clearcoatRoughness: 0.24,
    flatShading: true,
  });
  const brushedSteel = new THREE.MeshPhysicalMaterial({
    color: 0x64748b,
    map: gunmetalMap,
    roughness: 0.22,
    metalness: 0.92,
    anisotropy: 0.65,
    flatShading: true,
  });
  const railSteel = new THREE.MeshStandardMaterial({
    color: 0x262d36,
    bumpMap: railBump,
    bumpScale: 0.014,
    roughness: 0.34,
    metalness: 0.82,
    flatShading: true,
  });
  const polymerBlack = new THREE.MeshStandardMaterial({
    color: 0x161a20,
    roughness: 0.7,
    metalness: 0.12,
    flatShading: true,
  });
  const wood = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: walnutMap,
    roughness: 0.62,
    metalness: 0.04,
    flatShading: true,
  });
  const tan = new THREE.MeshPhysicalMaterial({
    color: 0xc2a46f,
    roughness: 0.5,
    metalness: 0.16,
    clearcoat: 0.15,
    flatShading: true,
  });
  const olive = new THREE.MeshStandardMaterial({
    color: 0x45583c,
    roughness: 0.62,
    metalness: 0.14,
    flatShading: true,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    roughness: 0.05,
    metalness: 0.25,
    clearcoat: 1.0,
    emissive: 0x0284c7,
    emissiveIntensity: 0.55,
  });
  const amberGlass = new THREE.MeshPhysicalMaterial({
    color: 0xf59e0b,
    roughness: 0.06,
    metalness: 0.2,
    clearcoat: 1.0,
    emissive: 0xd97706,
    emissiveIntensity: 0.65,
  });
  const brass = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.24, metalness: 0.9, flatShading: true });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x1d2026, roughness: 0.78, metalness: 0.1, flatShading: true });
  const sleeveMat = new THREE.MeshStandardMaterial({ map: camoTex, roughness: 0.82, metalness: 0.05, flatShading: true });

  // Synty POLYGON faceted tactical gloves + armored knuckles + sleeved forearms anchored past edges
  const addTacticalHands = (supportZ: number, supportY: number, triggerZ: number, triggerY: number) => {
    const knuckleMat = new THREE.MeshStandardMaterial({
      color: 0x2c323d,
      roughness: 0.52,
      metalness: 0.28,
      flatShading: true,
    });

    const rPalm = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.065, 0.064), gloveMat);
    rPalm.rotation.x = 0.28;
    rPalm.position.set(0.012, triggerY - 0.004, triggerZ + 0.008);
    const rKnuckle = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.02, 0.048), knuckleMat);
    rKnuckle.position.set(0.01, triggerY + 0.02, triggerZ - 0.01);
    const rArmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.014, triggerY - 0.012, triggerZ + 0.025),
      new THREE.Vector3(0.085, triggerY - 0.055, triggerZ + 0.16),
      new THREE.Vector3(0.18, -0.17, 0.34),
    ]);
    const rArm = new THREE.Mesh(new THREE.TubeGeometry(rArmCurve, 8, 0.032, 7, false), sleeveMat);
    const rWatch = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.022, 7), knuckleMat);
    rWatch.rotation.x = Math.PI / 2 - 0.4;
    rWatch.position.set(0.046, triggerY - 0.03, triggerZ + 0.075);

    const lPalm = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.048, 0.068), gloveMat);
    lPalm.position.set(-0.008, supportY - 0.016, supportZ);
    const lThumb = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.022, 0.054), knuckleMat);
    lThumb.rotation.y = 0.28;
    lThumb.position.set(-0.035, supportY + 0.008, supportZ - 0.008);
    const lArmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.016, supportY - 0.018, supportZ + 0.025),
      new THREE.Vector3(-0.115, supportY - 0.055, supportZ + 0.19),
      new THREE.Vector3(-0.24, -0.16, 0.28),
    ]);
    const lArm = new THREE.Mesh(new THREE.TubeGeometry(lArmCurve, 9, 0.031, 7, false), sleeveMat);

    g.add(rPalm, rKnuckle, rWatch, rArm, lPalm, lThumb, lArm);
  };

  if (weaponId === 'potato') {
    // Sculpted bumpy russet potato cradled in right gloved hand + throw anchor
    const potatoMat = new THREE.MeshStandardMaterial({
      color: 0xa67443,
      roughness: 0.9,
      metalness: 0.02,
    });
    const eyeSpotMat = new THREE.MeshStandardMaterial({
      color: 0x5c3a21,
      roughness: 0.95,
    });
    const potatoGroup = new THREE.Group();
    const core = new THREE.Mesh(new THREE.DodecahedronGeometry(0.056, 2), potatoMat);
    core.scale.set(0.86, 1.24, 0.92);
    potatoGroup.add(core);
    const bump = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), potatoMat);
    bump.position.set(0.018, 0.024, -0.014);
    potatoGroup.add(bump);
    for (const [ex, ey, ez] of [
      [-0.028, 0.018, -0.024],
      [0.024, -0.014, -0.022],
      [0.0, 0.042, -0.01],
    ]) {
      const spot = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), eyeSpotMat);
      spot.position.set(ex, ey, ez);
      potatoGroup.add(spot);
    }
    potatoGroup.position.set(0.01, -0.02, -0.08);

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0.01, 0.02, -0.18);

    g.add(potatoGroup, muzzle);
    addTacticalHands(-0.22, -0.14, 0.02, -0.05);
    g.position.set(0.24, -0.22, -0.45);
    return g;
  }

  if (weaponId === 'mine') {
    const mineModel = createLandmineMesh(true);
    mineModel.scale.setScalar(0.56);
    mineModel.rotation.x = 0.55;
    mineModel.position.set(-0.02, -0.02, -0.14);

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(-0.02, -0.01, -0.28);

    g.add(mineModel, muzzle);
    addTacticalHands(-0.18, -0.04, 0.02, -0.04);
    g.position.set(0.22, -0.22, -0.44);
    return g;
  }

  if (weaponId === 'smoke') {
    // M18 Tactical Smoke Grenade cylindrical canister + yellow/white smoke stripe + pull-ring fuze
    const canister = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.48, metalness: 0.35 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42, metalness: 0.1 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4, metalness: 0.15 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.8 });

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.125, 14), bodyMat);
    const whiteBand = new THREE.Mesh(new THREE.CylinderGeometry(0.0348, 0.0348, 0.034, 14), bandMat);
    whiteBand.position.y = 0.016;
    const yellowStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.0352, 0.0352, 0.01, 14), yellowMat);
    yellowStripe.position.y = -0.012;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.034, 0.016, 14), steelMat);
    cap.position.y = 0.068;
    const fuzeNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.024, 10), steelMat);
    fuzeNeck.position.y = 0.086;
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.095, 0.016), steelMat);
    lever.position.set(0.022, 0.042, 0.024);
    lever.rotation.z = -0.18;
    const pullRing = new THREE.Mesh(new THREE.TorusGeometry(0.015, 0.003, 6, 12), steelMat);
    pullRing.position.set(-0.018, 0.084, -0.01);
    pullRing.rotation.y = Math.PI / 4;

    canister.add(body, whiteBand, yellowStripe, cap, fuzeNeck, lever, pullRing);
    canister.position.set(0.01, -0.02, -0.08);
    canister.rotation.x = 0.18;

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0.01, 0.03, -0.18);

    g.add(canister, muzzle);
    addTacticalHands(-0.22, -0.14, 0.02, -0.05);
    g.position.set(0.24, -0.22, -0.45);
    return g;
  }

  if (weaponId === 'grenade') {
    // M67 Fragmentation Grenade faceted olive-drab body + spoon lever + safety pull ring
    const frag = new THREE.Group();
    const oliveBodyMat = new THREE.MeshStandardMaterial({ color: 0x3f5633, roughness: 0.52, metalness: 0.28 });
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x2a3b22, roughness: 0.55, metalness: 0.35 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.32, metalness: 0.78 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.82 });

    const sphere = new THREE.Mesh(new THREE.DodecahedronGeometry(0.046, 1), oliveBodyMat);
    sphere.scale.set(0.95, 1.08, 0.95);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.005, 6, 14), beltMat);
    belt.rotation.x = Math.PI / 2;
    const fuzeCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.026, 10), brassMat);
    fuzeCollar.position.y = 0.056;
    const spoon = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.072, 0.016), steelMat);
    spoon.position.set(0.032, 0.03, 0.02);
    spoon.rotation.z = -0.35;
    const pullRing = new THREE.Mesh(new THREE.TorusGeometry(0.015, 0.003, 6, 12), steelMat);
    pullRing.position.set(-0.02, 0.06, -0.01);
    pullRing.rotation.y = Math.PI / 4;

    frag.add(sphere, belt, fuzeCollar, spoon, pullRing);
    frag.position.set(0.01, -0.02, -0.08);
    frag.rotation.x = 0.16;

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0.01, 0.03, -0.18);

    g.add(frag, muzzle);
    addTacticalHands(-0.22, -0.14, 0.02, -0.05);
    g.position.set(0.24, -0.22, -0.45);
    return g;
  }

  const isRocketAt = weaponId === 'rpg' || weaponId === 'pf89' || weaponId === 'nlaw';
  const isAaSam =
    weaponId === 'aa' || weaponId === 'igla' || weaponId === 'qw2' || weaponId === 'starstreak';

  if (isRocketAt || isAaSam) {
    const tubeMat =
      weaponId === 'rpg'
        ? brushedSteel
        : weaponId === 'nlaw'
        ? olive
        : weaponId === 'pf89' || weaponId === 'qw2'
        ? olive
        : olive;
    const lathePts =
      weaponId === 'rpg'
        ? [
            new THREE.Vector2(0.056, -0.48),
            new THREE.Vector2(0.036, -0.34),
            new THREE.Vector2(0.036, 0.18),
            new THREE.Vector2(0.046, 0.26),
            new THREE.Vector2(0.046, 0.44),
            new THREE.Vector2(0.058, 0.52),
          ]
        : weaponId === 'nlaw'
        ? [
            new THREE.Vector2(0.068, -0.46),
            new THREE.Vector2(0.064, -0.32),
            new THREE.Vector2(0.062, 0.36),
            new THREE.Vector2(0.072, 0.48),
          ]
        : [
            new THREE.Vector2(0.058, -0.48),
            new THREE.Vector2(0.046, -0.42),
            new THREE.Vector2(0.046, 0.44),
            new THREE.Vector2(0.06, 0.52),
          ];
    const tube = new THREE.Mesh(new THREE.LatheGeometry(lathePts, 22), tubeMat);
    tube.rotation.x = Math.PI / 2;

    const gripGeo = createContouredExtrude(
      [
        [0, 0],
        [0.055, 0],
        [0.08, -0.12],
        [0.025, -0.13],
      ],
      0.034,
      0.004
    );
    const grip = new THREE.Mesh(gripGeo, weaponId === 'rpg' ? wood : polymerBlack);
    grip.position.set(0, -0.04, -0.12);

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0, 0, -0.68);

    if (weaponId === 'rpg') {
      const heatShield = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.36, 16), wood);
      heatShield.rotation.x = Math.PI / 2;
      heatShield.position.z = 0.06;

      const sightPost = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.11, 12), darkSteel);
      sightPost.rotation.x = Math.PI / 2;
      sightPost.position.set(-0.065, 0.055, -0.08);
      const sightLens = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.01, 12), amberGlass);
      sightLens.rotation.x = Math.PI / 2;
      sightLens.position.set(-0.065, 0.055, -0.136);

      const warheadPts = [
        new THREE.Vector2(0.022, -0.18),
        new THREE.Vector2(0.075, -0.04),
        new THREE.Vector2(0.075, 0.03),
        new THREE.Vector2(0.02, 0.18),
        new THREE.Vector2(0.0, 0.21),
      ];
      const warhead = new THREE.Mesh(new THREE.LatheGeometry(warheadPts, 18), olive);
      warhead.rotation.x = -Math.PI / 2;
      warhead.position.z = -0.58;
      const brassTip = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.02, 0.065, 12), brass);
      brassTip.rotation.x = Math.PI / 2;
      brassTip.position.z = -0.78;
      g.add(heatShield, sightPost, sightLens, warhead, brassTip);
    } else if (weaponId === 'nlaw' || weaponId === 'pf89') {
      const cluBox = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.082, 0.19), darkSteel);
      cluBox.position.set(-0.068, 0.04, -0.18);
      const bumper = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.074, 0.09, 16), polymerBlack);
      bumper.rotation.x = Math.PI / 2;
      bumper.position.z = -0.45;
      const sightLens = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 12), amberGlass);
      sightLens.rotation.x = Math.PI / 2;
      sightLens.position.set(-0.068, 0.048, -0.278);
      g.add(cluBox, bumper, sightLens);
    } else {
      const bcu = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.16), darkSteel);
      bcu.position.set(0.032, -0.06, -0.28);
      const iffAntenna = new THREE.Mesh(
        new THREE.BoxGeometry(weaponId === 'starstreak' ? 0.14 : 0.11, 0.018, 0.07),
        brushedSteel
      );
      iffAntenna.position.set(-0.042, 0.065, -0.44);
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.038, 16, 12), glass);
      lens.position.z = -0.49;
      g.add(bcu, iffAntenna, lens);
    }
    g.add(tube, grip, muzzle);
    addTacticalHands(-0.26, -0.05, -0.1, -0.11);
    g.position.set(0.28, -0.22, -0.46);
    return g;
  }

  // --- Realistic Sculpted Rifles, Bullpups, Shotguns & Snipers ---
  const isSniper =
    weaponId === 'awm' || weaponId === 'barrett' || weaponId === 'svd' || weaponId === 'qbu88';
  const isBullpup = weaponId === 'qbz95' || weaponId === 'qbu88' || weaponId === 'l85a3';
  const isTubeShotgun =
    weaponId === 'shotgun' || weaponId === 'm1014' || weaponId === 'qbs09' || weaponId === 'l128a1';
  const isAkFamily = weaponId === 'ak47' || weaponId === 'ak74m' || weaponId === 'saiga12' || weaponId === 'svd';

  const bodyMat =
    weaponId === 'scar' || weaponId === 'l85a3'
      ? tan
      : weaponId === 'awm' || weaponId === 'qbu88'
      ? olive
      : darkSteel;
  const barrelLen =
    weaponId === 'barrett'
      ? 0.78
      : weaponId === 'awm' || weaponId === 'svd'
      ? 0.7
      : weaponId === 'qbu88' || weaponId === 'm16'
      ? 0.56
      : 0.43;

  // 1. Contoured Sculpted Receiver
  const recPts: Array<[number, number]> = isAkFamily
    ? [
        [-0.2, -0.04],
        [0.21, -0.04],
        [0.22, 0.02],
        [0.14, 0.048],
        [-0.19, 0.046],
      ]
    : weaponId === 'awm'
    ? [
        [-0.22, -0.045],
        [0.2, -0.045],
        [0.2, 0.042],
        [-0.22, 0.042],
      ]
    : isBullpup
    ? [
        [-0.2, -0.044],
        [0.34, -0.044],
        [0.34, 0.038],
        [0.18, 0.05],
        [-0.19, 0.05],
      ]
    : [
        [-0.21, -0.042],
        [0.22, -0.042],
        [0.22, 0.01],
        [0.18, 0.048],
        [-0.19, 0.048],
      ];
  const receiver = new THREE.Mesh(createContouredExtrude(recPts, 0.062, 0.005), bodyMat);
  receiver.position.set(0, 0.005, 0);

  // Top Picatinny Rail / Carry Handle
  const rail = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, isBullpup && weaponId !== 'l85a3' ? 0.028 : 0.014, weaponId === 'scar' ? 0.56 : 0.36),
    railSteel
  );
  rail.position.set(0, isBullpup && weaponId !== 'l85a3' ? 0.064 : 0.055, -0.04);

  // 2. Ergonomic Angled Pistol Grip (Forward on Bullpups!)
  const gripZShift = isBullpup ? -0.14 : 0;
  const gripGeo = createContouredExtrude(
    [
      [0.08 + gripZShift, -0.02],
      [0.145 + gripZShift, -0.02],
      [0.185 + gripZShift, -0.14],
      [0.125 + gripZShift, -0.145],
    ],
    0.04,
    0.005
  );
  const grip = new THREE.Mesh(
    gripGeo,
    weaponId === 'ak47' || weaponId === 'svd' ? wood : weaponId === 'awm' ? olive : polymerBlack
  );

  const triggerGuard = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 6, 12, Math.PI), darkSteel);
  triggerGuard.rotation.y = Math.PI / 2;
  triggerGuard.rotation.z = Math.PI;
  triggerGuard.position.set(0, -0.04, 0.065 + gripZShift);

  // 3. Tapered Lathe Fluted Barrel
  const bStart = -0.21;
  const bEnd = bStart - barrelLen;
  const barrelPts = [
    new THREE.Vector2(0.022, 0),
    new THREE.Vector2(0.017, barrelLen * 0.25),
    new THREE.Vector2(0.0145, barrelLen * 0.85),
    new THREE.Vector2(0.013, barrelLen),
  ];
  const barrel = new THREE.Mesh(new THREE.LatheGeometry(barrelPts, 16), brushedSteel);
  barrel.rotation.x = -Math.PI / 2;
  barrel.position.set(0, 0.022, bStart);

  if (isAkFamily || weaponId === 'scar' || weaponId === 'm4' || weaponId === 'm16' || weaponId === 'qbz191' || weaponId === 'l119a2') {
    const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.011, 0.26, 10), darkSteel);
    gasTube.rotation.x = Math.PI / 2;
    gasTube.position.set(0, 0.044, -0.32);
    const fsb = new THREE.Mesh(
      createContouredExtrude(
        [
          [-0.45, 0.01],
          [-0.41, 0.01],
          [-0.42, 0.072],
          [-0.44, 0.072],
        ],
        0.016,
        0.002
      ),
      darkSteel
    );
    g.add(gasTube, fsb);
  }

  // 4. Handguard
  let handguard: THREE.Mesh;
  if (weaponId === 'ak47' || weaponId === 'svd') {
    const hgGeo = createContouredExtrude(
      [
        [-0.4, -0.028],
        [-0.2, -0.032],
        [-0.2, 0.036],
        [-0.4, 0.028],
      ],
      0.056,
      0.006
    );
    handguard = new THREE.Mesh(hgGeo, wood);
  } else {
    const hgLen = weaponId === 'm16' || isSniper ? 0.34 : 0.24;
    handguard = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.034, hgLen, 8),
      weaponId === 'scar' || weaponId === 'l85a3'
        ? tan
        : weaponId === 'awm' || weaponId === 'qbu88'
        ? olive
        : railSteel
    );
    handguard.rotation.x = Math.PI / 2;
    handguard.position.set(0, 0.016, -0.21 - hgLen * 0.5);
  }

  // 5. Realistic Contoured Buttstock
  const stockMat =
    weaponId === 'ak47' || weaponId === 'svd'
      ? wood
      : weaponId === 'scar' || weaponId === 'l85a3'
      ? tan
      : weaponId === 'awm' || weaponId === 'qbu88'
      ? olive
      : polymerBlack;
  let stock: THREE.Object3D;
  if (weaponId === 'shotgun') {
    const foldCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.048, 0.2),
      new THREE.Vector3(0, 0.074, 0.04),
      new THREE.Vector3(0, 0.072, -0.18),
      new THREE.Vector3(0, 0.11, -0.22),
    ]);
    stock = new THREE.Mesh(new THREE.TubeGeometry(foldCurve, 14, 0.009, 8, false), darkSteel);
  } else if (isBullpup) {
    // Bullpup rubber buttpad directly behind receiver
    stock = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.125, 0.045), polymerBlack);
    stock.position.set(0, -0.01, 0.35);
  } else {
    const stPts: Array<[number, number]> =
      weaponId === 'ak47' || weaponId === 'svd'
        ? [
            [0.2, 0.03],
            [0.44, 0.005],
            [0.44, -0.11],
            [0.2, -0.04],
          ]
        : weaponId === 'awm'
        ? [
            [0.14, 0.04],
            [0.45, 0.035],
            [0.45, -0.095],
            [0.34, -0.095],
            [0.27, -0.035],
            [0.18, -0.035],
          ]
        : [
            [0.21, 0.036],
            [0.43, 0.036],
            [0.43, -0.095],
            [0.35, -0.095],
            [0.21, -0.015],
          ];
    stock = new THREE.Mesh(createContouredExtrude(stPts, 0.046, 0.005), stockMat);
  }

  // 6. Magazine
  let mag: THREE.Mesh;
  if (weaponId === 'ak47' || weaponId === 'ak74m') {
    const curvedMag = createContouredExtrude(
      [
        [-0.1, -0.025],
        [-0.025, -0.025],
        [-0.04, -0.11],
        [-0.085, -0.18],
        [-0.155, -0.165],
        [-0.115, -0.1],
      ],
      0.034,
      0.004
    );
    mag = new THREE.Mesh(curvedMag, weaponId === 'ak74m' ? polymerBlack : brushedSteel);
  } else if (weaponId === 'saiga12') {
    const saigaMag = createContouredExtrude(
      [
        [-0.12, -0.02],
        [-0.01, -0.02],
        [-0.02, -0.19],
        [-0.135, -0.18],
      ],
      0.042,
      0.004
    );
    mag = new THREE.Mesh(saigaMag, polymerBlack);
  } else if (isBullpup) {
    // Magazine seated behind pistol grip
    const bullMag = createContouredExtrude(
      [
        [0.14, -0.02],
        [0.22, -0.02],
        [0.24, -0.155],
        [0.155, -0.15],
      ],
      0.034,
      0.003
    );
    mag = new THREE.Mesh(bullMag, weaponId === 'l85a3' ? tan : polymerBlack);
  } else if (isTubeShotgun) {
    mag = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 12), darkSteel);
    mag.rotation.x = Math.PI / 2;
    mag.position.set(0, -0.016, -0.4);
  } else {
    const magPts: Array<[number, number]> =
      weaponId === 'barrett'
        ? [
            [-0.14, -0.02],
            [-0.03, -0.02],
            [-0.04, -0.17],
            [-0.15, -0.16],
          ]
        : [
            [-0.11, -0.02],
            [-0.035, -0.02],
            [-0.045, -0.155],
            [-0.125, -0.148],
          ];
    mag = new THREE.Mesh(
      createContouredExtrude(magPts, 0.034, 0.003),
      weaponId === 'scar' ? tan : brushedSteel
    );
  }

  // 7. Authentic Muzzle Brakes
  let brake: THREE.Object3D;
  if (weaponId === 'barrett') {
    brake = new THREE.Mesh(
      createContouredExtrude(
        [
          [bEnd + 0.02, -0.026],
          [bEnd - 0.11, -0.042],
          [bEnd - 0.13, 0.022],
          [bEnd - 0.11, 0.086],
          [bEnd + 0.02, 0.07],
        ],
        0.048,
        0.004
      ),
      darkSteel
    );
  } else {
    const brakePts = [
      new THREE.Vector2(0.015, 0),
      new THREE.Vector2(0.022, 0.015),
      new THREE.Vector2(0.022, 0.052),
      new THREE.Vector2(0.017, 0.062),
    ];
    brake = new THREE.Mesh(new THREE.LatheGeometry(brakePts, 14), darkSteel);
    brake.rotation.x = -Math.PI / 2;
    brake.position.set(0, 0.022, bEnd);
  }

  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, 0.022, bEnd - (weaponId === 'barrett' ? 0.14 : 0.07));

  g.add(receiver, rail, grip, triggerGuard, barrel, handguard, stock, mag, brake, muzzle);

  if (isTubeShotgun) {
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.036, 0.34), darkSteel);
    shroud.position.set(0, 0.026, -0.37);
    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.03, 0.19, 12), polymerBlack);
    pump.rotation.x = Math.PI / 2;
    pump.position.set(0, -0.018, -0.35);
    g.add(shroud, pump);
  }

  if (
    isSniper ||
    weaponId === 'm4' ||
    weaponId === 'scar' ||
    weaponId === 'm16' ||
    weaponId === 'ak74m' ||
    weaponId === 'qbz191' ||
    weaponId === 'l85a3' ||
    weaponId === 'l119a2'
  ) {
    const scopeGroup = new THREE.Group();
    const mount1 = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.034, 0.028), darkSteel);
    mount1.position.set(0, 0.065, -0.09);
    const mount2 = mount1.clone();
    mount2.position.z = 0.04;

    const tubeLen = isSniper ? 0.24 : 0.15;
    const scopeBody = new THREE.Mesh(
      new THREE.CylinderGeometry(isSniper ? 0.021 : 0.019, isSniper ? 0.021 : 0.019, tubeLen, 16),
      darkSteel
    );
    scopeBody.rotation.x = Math.PI / 2;
    scopeBody.position.set(0, 0.092, -0.025);

    const bellPts = [
      new THREE.Vector2(isSniper ? 0.021 : 0.019, 0),
      new THREE.Vector2(isSniper ? 0.033 : 0.026, 0.055),
      new THREE.Vector2(isSniper ? 0.033 : 0.026, 0.075),
    ];
    const objBell = new THREE.Mesh(new THREE.LatheGeometry(bellPts, 16), darkSteel);
    objBell.rotation.x = -Math.PI / 2;
    objBell.position.set(0, 0.092, -0.025 - tubeLen * 0.5);

    const turretTop = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.022, 10), brushedSteel);
    turretTop.position.set(0, 0.118, -0.025);
    const turretSide = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.022, 10), brushedSteel);
    turretSide.rotation.z = Math.PI / 2;
    turretSide.position.set(-0.025, 0.092, -0.025);

    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(isSniper ? 0.028 : 0.022, isSniper ? 0.028 : 0.022, 0.008, 16),
      isSniper ? glass : amberGlass
    );
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0.092, -0.025 - tubeLen * 0.5 - 0.07);

    scopeGroup.add(mount1, mount2, scopeBody, objBell, turretTop, turretSide, lens);
    g.add(scopeGroup);
  }

  if (isSniper) {
    const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10), brushedSteel);
    boltKnob.position.set(0.055, 0.018, 0.05);
    g.add(boltKnob);

    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.007, 0.24, 8), darkSteel);
      leg.rotation.x = Math.PI / 2;
      leg.position.set(s * 0.044, -0.024, -0.54);
      g.add(leg);
    }
  }

  if (isAkFamily) {
    const dustCover = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.029, 0.34, 8, 1, false, -Math.PI * 0.45, Math.PI * 0.9),
      darkSteel
    );
    dustCover.rotation.x = Math.PI / 2;
    dustCover.rotation.y = Math.PI;
    dustCover.position.set(0, 0.036, 0.01);

    const boltHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.042, 7), brushedSteel);
    boltHandle.rotation.z = -Math.PI / 2;
    boltHandle.position.set(0.044, 0.022, -0.045);

    const rearLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.018, 0.055), darkSteel);
    rearLeaf.position.set(0, 0.056, -0.155);
    g.add(dustCover, boltHandle, rearLeaf);
  }

  // Synty POLYGON Tactical Attachments: PEQ-15 Laser Module + Angled Foregrip
  if (!isTubeShotgun) {
    const peqMat = weaponId === 'scar' || weaponId === 'l119a2' ? tan : polymerBlack;
    const peqBox = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.024, 0.072), peqMat);
    peqBox.position.set(0, 0.058, -0.34);
    const peqDot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.005, 0.008, 6),
      new THREE.MeshBasicMaterial({ color: weaponId === 'ak74m' || weaponId === 'qbz191' ? 0xef4444 : 0x22c55e })
    );
    peqDot.rotation.x = Math.PI / 2;
    peqDot.position.set(0.012, 0.058, -0.378);
    g.add(peqBox, peqDot);

    if (!isSniper) {
      const afg = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.052, 0.065), peqMat);
      afg.position.set(0, -0.034, -0.31);
      afg.rotation.x = 0.25;
      g.add(afg);
    }
  }

  addTacticalHands(-0.31, -0.018, 0.11 + gripZShift, -0.075);
  g.position.set(0.24, -0.22, -0.48);
  return g;
}

export function createLandmineMesh(isViewmodel = false): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x3f5038,
    roughness: 0.62,
    metalness: 0.25,
  });
  const rimSteel = new THREE.MeshStandardMaterial({
    color: 0x202731,
    roughness: 0.42,
    metalness: 0.72,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x16191e,
    roughness: 0.88,
    metalness: 0.08,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.26,
    metalness: 0.88,
  });
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  // Tapered olive steel landmine casing
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.29, 0.075, 20), hullMat);
  body.position.y = 0.038;
  body.castShadow = !isViewmodel;

  // Rolled bottom flange lip
  const baseLip = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.018, 20), rimSteel);
  baseLip.position.y = 0.009;

  // Radial structural stiffening ribs across mine top
  for (let i = 0; i < 4; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.018, 0.026), hullMat);
    rib.position.y = 0.08;
    rib.rotation.y = (i * Math.PI) / 4;
    g.add(rib);
  }

  // Serrated pressure-collar ring & raised dark rubber pressure cap
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.018, 8, 20), rimSteel);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.085;

  const pressureCap = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.16, 0.038, 18), rubberMat);
  pressureCap.position.y = 0.095;

  // Central brass fuze plug + pulsing red proximity sensor diode
  const fuzeCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.044, 0.022, 12), brassMat);
  fuzeCollar.position.y = 0.118;

  const armLed = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), ledMat);
  armLed.position.set(0.085, 0.116, 0.06);
  armLed.name = 'mineLed';

  // Side steel carry handle bracket
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.011, 6, 12, Math.PI), rimSteel);
  handle.rotation.x = Math.PI / 2;
  handle.position.set(0, 0.04, 0.28);

  g.add(body, baseLip, collar, pressureCap, fuzeCollar, armLed, handle);
  if (!isViewmodel) {
    g.add(getShadowDisc(0.36));
  }
  return g;
}

export function createPotatoProjectileMesh(): THREE.Group {
  const g = new THREE.Group();
  const potatoMat = new THREE.MeshStandardMaterial({ color: 0xa67443, roughness: 0.9 });
  const core = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 1), potatoMat);
  core.scale.set(0.86, 1.25, 0.92);
  const bump = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), potatoMat);
  bump.position.set(0.04, 0.04, 0.02);
  g.add(core, bump);
  return g;
}

export function createSmokeGrenadeProjectileMesh(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 0.24, 12),
    new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.48, metalness: 0.35 })
  );
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.083, 0.083, 0.065, 12),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
  );
  band.position.y = 0.03;
  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.084, 0.084, 0.02, 12),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 })
  );
  stripe.position.y = -0.025;
  const fuze = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.036, 0.055, 8),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.8 })
  );
  fuze.position.y = 0.14;
  g.add(body, band, stripe, fuze);
  return g;
}

export function createFragGrenadeProjectileMesh(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.1, 1),
    new THREE.MeshStandardMaterial({ color: 0x3f5633, roughness: 0.52, metalness: 0.3 })
  );
  body.scale.set(0.95, 1.08, 0.95);
  const fuze = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.038, 0.055, 8),
    new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.32, metalness: 0.78 })
  );
  fuze.position.y = 0.115;
  g.add(body, fuze);
  return g;
}

export function createEvilEyeProjectileMesh(): THREE.Group {
  const g = new THREE.Group();
  const outerCobalt = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 18, 14),
    new THREE.MeshBasicMaterial({ color: 0x1d4ed8, transparent: true, opacity: 0.92 })
  );
  const whiteRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.38, 0.045, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc })
  );
  const cyanRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.49, 0.032, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 })
  );
  cyanRing.rotation.x = Math.PI / 3;
  const pupil = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0x020617 })
  );
  pupil.position.z = 0.22;
  const auraGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.56, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.25, depthWrite: false })
  );
  g.add(outerCobalt, whiteRing, cyanRing, pupil, auraGlow);
  return g;
}

export function createFrozenCrystalShell(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'frozenShell';
  const iceMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.85,
    roughness: 0.1,
    metalness: 0.2,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.68, 2.05, 8), iceMat);
  cage.position.y = 1.02;
  const eyeRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.68, 0.045, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x60a5fa })
  );
  eyeRing.rotation.x = Math.PI / 2;
  eyeRing.position.y = 1.85;
  g.add(cage, eyeRing);
  return g;
}


export function createVehicleMesh(vehicleId: VehicleId): THREE.Group {
  const g = new THREE.Group();
  const maxAniso = 4;

  const glowTex = createGlowHaloTexture();
  const makeGlowSprite = (colorHex: number, scale: number, opacity = 0.72) => {
    const sm = new THREE.SpriteMaterial({
      map: glowTex,
      color: colorHex,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(sm);
    sp.scale.setScalar(scale);
    return sp;
  };

  const gunmetal = new THREE.MeshPhysicalMaterial({
    color: 0x1a2028,
    roughness: 0.32,
    metalness: 0.86,
    clearcoat: 0.25,
    flatShading: true,
  });
  const exhaustDark = new THREE.MeshStandardMaterial({
    color: 0x20252d,
    roughness: 0.28,
    metalness: 0.88,
    flatShading: true,
  });
  const oliveMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b4935,
    roughness: 0.56,
    metalness: 0.26,
    clearcoat: 0.18,
    flatShading: true,
  });
  const stealthCanopyMat = new THREE.MeshPhysicalMaterial({
    color: vehicleId === 'f35' || vehicleId === 'su57' ? 0xeab308 : 0x7dd3fc,
    roughness: 0.06,
    metalness: 0.42,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.78,
  });
  const heliGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f2922,
    roughness: 0.08,
    metalness: 0.5,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.82,
  });
  const burnerMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.6,
    roughness: 0.15,
    transparent: true,
    opacity: 0.9,
  });
  const redC4Mat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0x991b1b,
    emissiveIntensity: 0.9,
    roughness: 0.4,
    flatShading: true,
  });

  // =========================================================================
  // 1. F-35 LIGHTNING II (Single serrated F135 nozzle, DSI intakes, steep V-tails,
  //    chined diamond nose, golden stealth canopy, clipped delta wings, EOTS chin)
  // =========================================================================
  if (vehicleId === 'f35') {
    const f35Tex = createAircraftLiveryTexture('f35', maxAniso);
    const hullMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: f35Tex,
      roughness: 0.34,
      metalness: 0.65,
      clearcoat: 0.42,
      clearcoatRoughness: 0.28,
      flatShading: true,
    });

    // Broad chined stealth fuselage (Lathe scaled wide & flat with chine edge)
    const fusePts = [
      new THREE.Vector2(0.01, -4.3),
      new THREE.Vector2(0.28, -3.1),
      new THREE.Vector2(0.66, -1.6),
      new THREE.Vector2(0.84, 0.2),
      new THREE.Vector2(0.76, 2.2),
      new THREE.Vector2(0.46, 3.0),
    ];
    const fuselage = new THREE.Mesh(new THREE.LatheGeometry(fusePts, 12), hullMat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.scale.set(1.36, 1, 0.62);
    fuselage.castShadow = true;

    // Dorsal spine & single F135 engine housing hump
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.36, 3.4), hullMat);
    spine.position.set(0, 0.32, 0.7);

    // Side-mounted Diverterless Supersonic Intakes (DSI) with curved cowl lips
    for (const sx of [-0.72, 0.72]) {
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 2.2), hullMat);
      intake.position.set(sx, 0.02, -0.35);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.08), gunmetal);
      lip.position.set(sx, 0.02, -1.46);
      g.add(intake, lip);
    }

    // Clipped Trapezoidal Main Stealth Wings (beveled sawtooth trailing edge)
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0.68, -1.0);
    wingShape.lineTo(3.55, 0.75);
    wingShape.lineTo(3.55, 1.52);
    wingShape.lineTo(0.68, 1.85);
    wingShape.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.075,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.025,
      bevelSegments: 2,
    });
    wingGeo.rotateX(Math.PI / 2);
    const wingR = new THREE.Mesh(wingGeo, hullMat);
    wingR.position.set(0, 0.04, 0);
    const wingL = wingR.clone();
    wingL.scale.x = -1;

    // Horizontal Tailplanes
    const hStabShape = new THREE.Shape();
    hStabShape.moveTo(0.54, 1.85);
    hStabShape.lineTo(2.05, 2.65);
    hStabShape.lineTo(2.05, 3.12);
    hStabShape.lineTo(0.52, 2.95);
    hStabShape.closePath();
    const hStabGeo = new THREE.ExtrudeGeometry(hStabShape, { depth: 0.055, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015 });
    hStabGeo.rotateX(Math.PI / 2);
    const stabR = new THREE.Mesh(hStabGeo, hullMat);
    const stabL = stabR.clone();
    stabL.scale.x = -1;

    // Steeply Outward-Canted Twin V-Tails (±0.48 rad)
    const tailShape = new THREE.Shape();
    tailShape.moveTo(0, 0);
    tailShape.lineTo(1.18, 0);
    tailShape.lineTo(0.92, 1.28);
    tailShape.lineTo(0.32, 1.28);
    tailShape.closePath();
    const tailGeo = new THREE.ExtrudeGeometry(tailShape, { depth: 0.06, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015 });
    tailGeo.rotateY(Math.PI / 2);
    const tailL = new THREE.Mesh(tailGeo, hullMat);
    tailL.position.set(-0.56, 0.25, 1.9);
    tailL.rotation.z = 0.48;
    const tailR = new THREE.Mesh(tailGeo, hullMat);
    tailR.position.set(0.52, 0.25, 1.9);
    tailR.rotation.z = -0.48;

    // Gold-tinted Bubble Stealth Canopy + Under-Chin EOTS Sapphire Targeting Prism
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 14), stealthCanopyMat);
    canopy.scale.set(0.84, 0.68, 2.55);
    canopy.position.set(0, 0.44, -1.85);

    const eots = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), stealthCanopyMat);
    eots.position.set(0, -0.32, -2.8);

    // SINGLE Central F135 Serrated Nozzle + Burner Cone + Additive Heat Halo
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.65, 10), exhaustDark);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, 0.04, 3.15);
    const burnerC = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.6, 10), burnerMat);
    burnerC.rotation.x = Math.PI / 2;
    burnerC.position.set(0, 0.04, 4.15);
    burnerC.name = 'burnerC';
    const burnerHalo = makeGlowSprite(0xf59e0b, 2.2, 0.72);
    burnerHalo.position.set(0, 0.04, 3.6);
    g.add(burnerHalo);

    // Wingtip Nav Strobes + Underwing Stealth Pylons & Missiles
    for (const wx of [-2.15, 2.15]) {
      const msl = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.75, 8), gunmetal);
      msl.rotation.x = Math.PI / 2;
      msl.position.set(wx, -0.1, 0.65);
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.65), hullMat);
      pylon.position.set(wx, -0.02, 0.65);
      const tipLight = makeGlowSprite(wx < 0 ? 0xef4444 : 0x22c55e, 0.55, 0.65);
      tipLight.position.set(wx < 0 ? -3.55 : 3.55, 0.05, 1.35);
      g.add(msl, pylon, tipLight);
    }

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(-0.52, 0.16, -2.5);

    const missileMuzzle = new THREE.Object3D();
    missileMuzzle.name = 'missileMuzzle';
    missileMuzzle.position.set(0, -0.35, -1.4);

    g.add(fuselage, spine, wingR, wingL, stabR, stabL, tailL, tailR, canopy, eots, nozzle, burnerC, muzzle, missileMuzzle);
    return g;
  }

  // =========================================================================
  // 2. RUSSIAN / SOVIET TWIN-ENGINE JETS: Su-57 Felon, Su-30SM Flanker, MiG-29 Fulcrum
  // =========================================================================
  if (vehicleId === 'mig29' || vehicleId === 'su30' || vehicleId === 'su57') {
    const texKind = vehicleId === 'su57' ? 'su57' : vehicleId === 'su30' ? 'su30' : 'mig29';
    const livery = createAircraftLiveryTexture(texKind, maxAniso);
    const hullMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: livery,
      roughness: vehicleId === 'su57' ? 0.36 : 0.4,
      metalness: vehicleId === 'su57' ? 0.56 : 0.45,
      clearcoat: 0.35,
      clearcoatRoughness: 0.28,
      flatShading: true,
    });

    const isSu57 = vehicleId === 'su57';
    const isSu30 = vehicleId === 'su30';
    const isMig29 = vehicleId === 'mig29';

    // Fuselage Nose & Blended Spine
    const noseLen = isSu30 ? -4.7 : isSu57 ? -4.5 : -4.05;
    const fusePts = [
      new THREE.Vector2(0.015, noseLen),
      new THREE.Vector2(0.24, noseLen * 0.72),
      new THREE.Vector2(isSu57 ? 0.66 : 0.54, -1.5),
      new THREE.Vector2(isSu57 ? 0.88 : 0.64, 0.4),
      new THREE.Vector2(isSu57 ? 0.76 : 0.52, 2.3),
      new THREE.Vector2(0.32, 2.95),
    ];
    const fuselage = new THREE.Mesh(new THREE.LatheGeometry(fusePts, 16), hullMat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.scale.set(isSu57 ? 1.52 : 1.24, 1, isSu57 ? 0.56 : 0.74);
    fuselage.castShadow = true;

    // Radome tip + Pitot
    const radomeMat = new THREE.MeshStandardMaterial({
      color: isSu30 ? 0xe2e8f0 : isSu57 ? 0x64748b : 0x475569,
      roughness: 0.45,
      metalness: 0.2,
    });
    const noseCone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.15, 14), radomeMat);
    noseCone.rotation.x = -Math.PI / 2;
    noseCone.position.set(0, isSu30 ? -0.06 : 0, noseLen + 0.52);

    const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.018, 0.72, 8), gunmetal);
    pitot.rotation.x = Math.PI / 2;
    pitot.position.set(0, isSu30 ? -0.06 : 0, noseLen - 0.3);

    // Swept Main Wings + Distinct LERX / LEVCON geometry
    const wingShape = new THREE.Shape();
    if (isSu57) {
      // Wide broad trapezoidal delta wing + stepped LEVCON leading edge
      wingShape.moveTo(0.85, -1.9);
      wingShape.lineTo(1.25, -1.55);
      wingShape.lineTo(3.85, 0.95);
      wingShape.lineTo(3.85, 1.85);
      wingShape.lineTo(0.9, 2.15);
    } else if (isSu30) {
      // Long sweeping Flanker wings + blended LERX
      wingShape.moveTo(0.55, -2.05);
      wingShape.lineTo(1.05, -0.5);
      wingShape.lineTo(3.8, 1.25);
      wingShape.lineTo(3.8, 2.05);
      wingShape.lineTo(0.7, 1.9);
    } else {
      // MiG-29 Fulcrum compact swept wings + curved LERX
      wingShape.moveTo(0.5, -1.85);
      wingShape.lineTo(0.88, -0.45);
      wingShape.lineTo(3.15, 1.05);
      wingShape.lineTo(3.15, 1.8);
      wingShape.lineTo(0.55, 1.72);
    }
    wingShape.closePath();

    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.075,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.025,
      bevelSegments: 2,
    });
    wingGeo.rotateX(Math.PI / 2);
    const wingR = new THREE.Mesh(wingGeo, hullMat);
    wingR.position.set(0, 0.04, 0);
    wingR.castShadow = true;
    const wingL = wingR.clone();
    wingL.scale.x = -1;

    // Horizontal Tailplanes
    const hStabShape = new THREE.Shape();
    hStabShape.moveTo(isSu57 ? 0.85 : 0.65, 2.0);
    hStabShape.lineTo(isMig29 ? 1.9 : 2.35, 2.85);
    hStabShape.lineTo(isMig29 ? 1.9 : 2.35, 3.35);
    hStabShape.lineTo(isSu57 ? 0.8 : 0.6, 3.05);
    hStabShape.closePath();
    const hStabGeo = new THREE.ExtrudeGeometry(hStabShape, { depth: 0.055, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015 });
    hStabGeo.rotateX(Math.PI / 2);
    const stabR = new THREE.Mesh(hStabGeo, hullMat);
    const stabL = stabR.clone();
    stabL.scale.x = -1;

    // Twin Vertical Tail Fins — distinct spacing, height & cant per jet!
    const tailShape = new THREE.Shape();
    if (isSu57) {
      // Su-57: Low, wide-set, strongly outward-canted all-moving trapezoidal fins
      tailShape.moveTo(0, 0);
      tailShape.lineTo(1.25, 0);
      tailShape.lineTo(1.0, 1.08);
      tailShape.lineTo(0.35, 1.08);
    } else if (isSu30) {
      // Su-30SM: Tall broad almost-vertical twin tails with dorsal intakes
      tailShape.moveTo(0, 0);
      tailShape.lineTo(1.35, 0);
      tailShape.lineTo(1.12, 1.62);
      tailShape.lineTo(0.42, 1.62);
    } else {
      // MiG-29: Forward-swept leading edge vertical tails close together over nacelles
      tailShape.moveTo(0, 0);
      tailShape.lineTo(1.18, 0);
      tailShape.lineTo(0.95, 1.32);
      tailShape.lineTo(0.45, 1.32);
    }
    tailShape.closePath();
    const tailGeo = new THREE.ExtrudeGeometry(tailShape, { depth: 0.06, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.014 });
    tailGeo.rotateY(Math.PI / 2);

    const tailSpread = isSu57 ? 1.05 : isSu30 ? 0.88 : 0.62;
    const tailCant = isSu57 ? 0.44 : isSu30 ? 0.07 : 0.14;
    const tailL = new THREE.Mesh(tailGeo, hullMat);
    tailL.position.set(-tailSpread, 0.22, 1.95);
    tailL.rotation.z = tailCant;
    const tailR = new THREE.Mesh(tailGeo, hullMat);
    tailR.position.set(tailSpread - 0.05, 0.22, 1.95);
    tailR.rotation.z = -tailCant;

    // Canopy (Long tandem 2-seat on Su-30, sleek single-seat on MiG-29, golden stealth bubble on Su-57)
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 18, 14),
      isSu57 ? stealthCanopyMat : new THREE.MeshPhysicalMaterial({ color: 0x7dd3fc, roughness: 0.08, metalness: 0.35, clearcoat: 1, transparent: true, opacity: 0.78 })
    );
    canopy.scale.set(0.8, 0.66, isSu30 ? 3.2 : 2.25);
    canopy.position.set(0, 0.44, isSu30 ? -1.95 : -1.7);

    if (isMig29) {
      // MiG-29 signature black anti-glare strip ahead of windscreen & dorsal intake humps
      const antiGlare = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 1.25), gunmetal);
      antiGlare.position.set(0, 0.24, -2.75);
      g.add(antiGlare);
    }

    // Twin Engine Nacelles (wide-spaced on Su-57 & Su-30 with central tailboom stinger; close on MiG-29)
    const nacelleSep = isSu57 ? 0.76 : isSu30 ? 0.68 : 0.42;
    for (const sx of [-nacelleSep, nacelleSep]) {
      const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 3.2, 12), hullMat);
      nacelle.rotation.x = Math.PI / 2;
      nacelle.position.set(sx, -0.14, 1.35);

      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.34, 1.6), gunmetal);
      intake.position.set(sx, -0.22, -0.55);

      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.56, 14), exhaustDark);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(sx, -0.1, 3.05);

      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.23, 1.4, 12), burnerMat);
      flame.rotation.x = Math.PI / 2;
      flame.position.set(sx, -0.1, 3.9);
      flame.name = sx < 0 ? 'burnerL' : 'burnerR';
      g.add(nacelle, intake, nozzle, flame);
    }

    // Su-57 & Su-30 signature Central Tailcone Stinger projecting between twin engines!
    if (isSu57 || isSu30) {
      const stinger = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.9, 12), hullMat);
      stinger.rotation.x = Math.PI / 2;
      stinger.position.set(0, 0.05, 3.5);
      g.add(stinger);
    }

    // Su-30SM Foreplane Canards
    if (isSu30) {
      const canardShape = new THREE.Shape();
      canardShape.moveTo(0.45, -1.9);
      canardShape.lineTo(1.58, -1.25);
      canardShape.lineTo(1.58, -0.95);
      canardShape.lineTo(0.45, -1.2);
      canardShape.closePath();
      const canGeo = new THREE.ExtrudeGeometry(canardShape, { depth: 0.045, bevelEnabled: false });
      canGeo.rotateX(Math.PI / 2);
      const canR = new THREE.Mesh(canGeo, hullMat);
      canR.position.y = 0.1;
      const canL = canR.clone();
      canL.scale.x = -1;
      g.add(canR, canL);
    }

    // Underwing / Wingtip Air-to-Air Missiles
    const mslSpan = isMig29 ? 2.55 : 3.2;
    for (const wx of [-mslSpan, mslSpan]) {
      const missile = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 1.9, 10), gunmetal);
      missile.rotation.x = Math.PI / 2;
      missile.position.set(wx, -0.1, 0.9);
      g.add(missile);
    }

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0.48, 0.08, -2.2);

    const missileMuzzle = new THREE.Object3D();
    missileMuzzle.name = 'missileMuzzle';
    missileMuzzle.position.set(0, -0.35, -1.2);

    g.add(fuselage, noseCone, pitot, wingR, wingL, stabR, stabL, tailL, tailR, canopy, muzzle, missileMuzzle);
    return g;
  }

  // =========================================================================
  // 3. HUNTER ATTACK HELICOPTER (Advanced Polygon Attack Gunship:
  //    Faceted tandem armored hull + EFABS cheek sponsons, stepped angular
  //    canopy w/ green HUD, chin TADS/PNVS FLIR pod & M230 30mm chain gun,
  //    twin turboshaft pods w/ IR suppressors, anhedral swept stub wings w/
  //    quad Hellfire racks & Hydra-70 pods, 5-blade swept rotor + Longbow radar,
  //    T-tail stabilator & 4-blade X-scissor tail rotor)
  // =========================================================================
  if (vehicleId === 'hunter') {
    const hunterTex = createAircraftLiveryTexture('hunter', maxAniso);
    const hunterMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: hunterTex,
      roughness: 0.52,
      metalness: 0.34,
      clearcoat: 0.16,
    });
    const hunterDarkMat = new THREE.MeshStandardMaterial({
      color: 0x1b211c,
      roughness: 0.48,
      metalness: 0.56,
    });
    const tipYellowMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.38,
      metalness: 0.25,
    });
    const opticGreenMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x059669,
      emissiveIntensity: 1.5,
      roughness: 0.12,
      metalness: 0.8,
    });
    const missileBodyMat = new THREE.MeshStandardMaterial({
      color: 0xdbe3ea,
      roughness: 0.35,
      metalness: 0.4,
    });

    // 1. Faceted Armored Tandem Gunship Fuselage Profile (extruded & beveled along X)
    const hullProfile = new THREE.Shape();
    hullProfile.moveTo(-2.75, -0.18);
    hullProfile.lineTo(-2.1, -0.58);
    hullProfile.lineTo(1.75, -0.58);
    hullProfile.lineTo(2.45, -0.22);
    hullProfile.lineTo(2.2, 0.58);
    hullProfile.lineTo(1.35, 0.92);
    hullProfile.lineTo(-0.45, 0.94);
    hullProfile.lineTo(-1.15, 0.54);
    hullProfile.lineTo(-2.3, 0.24);
    hullProfile.closePath();

    const mainHullGeo = new THREE.ExtrudeGeometry(hullProfile, {
      depth: 0.92,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.12,
      bevelSegments: 2,
    });
    mainHullGeo.translate(0, 0, -0.46);
    mainHullGeo.rotateY(-Math.PI / 2); // local +x maps to +z (tail), local -x maps to -z (nose)
    const hullBody = new THREE.Mesh(mainHullGeo, hunterMat);
    hullBody.castShadow = true;
    hullBody.receiveShadow = true;
    g.add(hullBody);

    // Lateral Chined EFABS Cheek Avionics & Ammo Bay Sponsons
    for (const sx of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.62, 2.85), hunterMat);
      cheek.position.set(sx * 0.64, -0.14, -0.15);
      cheek.rotation.z = sx * -0.18;
      cheek.castShadow = true;

      const cheekCap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.44, 0.68), hunterDarkMat);
      cheekCap.position.set(sx * 0.62, -0.12, -1.78);
      cheekCap.rotation.y = sx * 0.34;
      cheekCap.rotation.z = sx * -0.18;

      const dorsalSpine = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 2.25), hunterDarkMat);
      dorsalSpine.position.set(sx * 0.32, 0.98, 0.45);
      g.add(cheek, cheekCap, dorsalSpine);
    }

    // 2. Stepped Tandem Pilot & CPG Cockpit Canopy + Frame Mullions + Glowing Green HUD
    const canopyRear = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.68, 1.38), heliGlassMat);
    canopyRear.position.set(0, 0.88, -0.58);
    canopyRear.rotation.x = 0.22;

    const canopyFront = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.56, 1.24), heliGlassMat);
    canopyFront.position.set(0, 0.6, -1.68);
    canopyFront.rotation.x = 0.44;

    const frameParts: THREE.BufferGeometry[] = [
      transformedGeo(new THREE.BoxGeometry(0.92, 0.08, 0.12), 0, 1.06, -0.95), // brow bar
      transformedGeo(new THREE.BoxGeometry(0.82, 0.08, 0.1), 0, 0.82, -1.35), // mid divider
      transformedGeo(new THREE.BoxGeometry(0.78, 0.08, 0.1), 0, 0.42, -2.18), // forward sill
    ];
    for (const sx of [-1, 1]) {
      frameParts.push(
        transformedGeo(new THREE.BoxGeometry(0.08, 0.72, 0.1), sx * 0.42, 0.86, -0.58, 0.22, 0, sx * 0.08),
        transformedGeo(new THREE.BoxGeometry(0.08, 0.62, 0.1), sx * 0.38, 0.6, -1.68, 0.44, 0, sx * 0.08)
      );
    }
    const canopyFrame = new THREE.Mesh(mergeClean(frameParts), hunterDarkMat);

    const hudGlass = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.04), opticGreenMat);
    hudGlass.position.set(0, 0.66, -1.84);
    hudGlass.rotation.x = -0.35;
    g.add(canopyRear, canopyFront, canopyFrame, hudGlass);

    // Upper & Lower Wire Strike Protection System (WSPS) Cable Cutters
    const topCutter = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.28), hunterDarkMat);
    topCutter.position.set(0, 1.28, -1.12);
    topCutter.rotation.x = -0.45;
    const chinCutter = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, 0.24), hunterDarkMat);
    chinCutter.position.set(0, -0.45, -2.42);
    chinCutter.rotation.x = 0.5;
    g.add(topCutter, chinCutter);

    // 3. Chin TADS / PNVS Electro-Optical & FLIR Sensor Turret Pod
    const tadsMount = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.34, 10), hunterDarkMat);
    tadsMount.position.set(0, 0.05, -2.72);
    tadsMount.rotation.x = Math.PI / 2;

    const tadsDrum = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), hunterDarkMat);
    tadsDrum.scale.set(1.08, 0.92, 1.05);
    tadsDrum.position.set(0, 0.02, -2.92);

    const flirAperture = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 10), opticGreenMat);
    flirAperture.rotation.x = Math.PI / 2;
    flirAperture.position.set(-0.1, 0.04, -3.14);

    const laserLens = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.12, 10), gunmetal);
    laserLens.rotation.x = Math.PI / 2;
    laserLens.position.set(0.1, 0.02, -3.14);

    const pnvsBeacon = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.22, 10), hunterDarkMat);
    pnvsBeacon.position.set(0, 0.32, -2.68);
    g.add(tadsMount, tadsDrum, flirAperture, laserLens, pnvsBeacon);

    // 4. Under-Chin M230 30mm Chain Gun Turret + Ventilated Barrel + Muzzle Anchor
    const gunGimbal = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.28, 10), hunterDarkMat);
    gunGimbal.position.set(0, -0.68, -1.92);
    const gunReceiver = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.72), gunmetal);
    gunReceiver.position.set(0, -0.82, -2.08);
    const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.062, 1.38, 10), gunmetal);
    gunBarrel.rotation.x = Math.PI / 2;
    gunBarrel.position.set(0, -0.82, -2.95);
    const gunBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.056, 0.22, 8), hunterDarkMat);
    gunBrake.rotation.x = Math.PI / 2;
    gunBrake.position.set(0, -0.82, -3.65);

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0, -0.82, -3.82);
    g.add(gunGimbal, gunReceiver, gunBarrel, gunBrake, muzzle);

    // 5. Twin High-Mounted Turboshaft Engine Nacelles + IR-Suppressor Exhausts
    for (const sx of [-0.66, 0.66]) {
      const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 2.38, 12), hunterMat);
      nacelle.rotation.x = Math.PI / 2;
      nacelle.position.set(sx, 0.88, 0.16);
      nacelle.castShadow = true;

      const intakeRim = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.26, 0.34, 12), hunterDarkMat);
      intakeRim.rotation.x = Math.PI / 2;
      intakeRim.position.set(sx, 0.88, -1.08);

      const intakeCone = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.32, 10), gunmetal);
      intakeCone.rotation.x = -Math.PI / 2;
      intakeCone.position.set(sx, 0.88, -1.12);

      // Upturned IR-suppressor "Black Hole" exhaust box
      const exhaustBox = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.36, 0.64), hunterDarkMat);
      exhaustBox.position.set(sx * 1.08, 0.94, 1.34);
      exhaustBox.rotation.y = sx * 0.24;
      exhaustBox.rotation.x = 0.22;

      const exhaustGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.16, 10), exhaustDark);
      exhaustGlow.rotation.x = Math.PI / 2;
      exhaustGlow.position.set(sx * 1.12, 0.98, 1.62);

      g.add(nacelle, intakeRim, intakeCone, exhaustBox, exhaustGlow);
    }

    // 6. Anhedral Composite Stub Wings + Quad AGM-114 Hellfire Racks + 19-Tube Hydra-70 Pods
    const stubWingRShape = new THREE.Shape();
    stubWingRShape.moveTo(0.42, -0.58);
    stubWingRShape.lineTo(2.45, -0.22);
    stubWingRShape.lineTo(2.45, 0.36);
    stubWingRShape.lineTo(0.42, 0.44);
    stubWingRShape.closePath();
    const stubWingGeo = new THREE.ExtrudeGeometry(stubWingRShape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 2,
    });
    stubWingGeo.rotateX(Math.PI / 2);

    const wingR = new THREE.Mesh(stubWingGeo, hunterMat);
    wingR.position.set(0, 0.22, 0.05);
    wingR.rotation.z = -0.09; // aggressive gunship anhedral droop
    wingR.castShadow = true;
    const wingL = wingR.clone();
    wingL.scale.x = -1;
    wingL.rotation.z = 0.09;
    g.add(wingR, wingL);

    for (const sx of [-1, 1]) {
      // Wingtip Electronic Warfare / Chaff-Flare / Strobe Pod
      const tipPod = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.18, 10), hunterDarkMat);
      tipPod.rotation.x = Math.PI / 2;
      tipPod.position.set(sx * 2.48, 0.04, 0.08);
      g.add(tipPod);

      const navLight = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.09, 0.16),
        new THREE.MeshStandardMaterial({
          color: sx < 0 ? 0xef4444 : 0x38bdf8,
          emissive: sx < 0 ? 0xdc2626 : 0x0284c7,
          emissiveIntensity: 2.2,
        })
      );
      navLight.name = sx < 0 ? 'strobeRed' : 'strobeBlue';
      navLight.position.set(sx * 2.54, 0.07, -0.35);
      g.add(navLight);

      // Inboard Pylon: Quad AGM-114 Hellfire Missile Launcher Rack
      const inPylon = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.65), hunterDarkMat);
      inPylon.position.set(sx * 1.24, -0.02, 0.02);
      const rackFrame = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.56), hunterDarkMat);
      rackFrame.position.set(sx * 1.24, -0.2, 0.02);
      g.add(inPylon, rackFrame);

      for (const mx of [-0.11, 0.11]) {
        for (const my of [-0.08, 0.08]) {
          const msl = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 1.12, 8), missileBodyMat);
          msl.rotation.x = Math.PI / 2;
          msl.position.set(sx * 1.24 + mx, -0.2 + my, -0.04);
          const mslNose = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), opticGreenMat);
          mslNose.position.set(sx * 1.24 + mx, -0.2 + my, -0.61);
          g.add(msl, mslNose);
        }
      }

      // Outboard Pylon: 19-Tube Hydra-70 Rocket Pod
      const outPylon = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.62), hunterDarkMat);
      outPylon.position.set(sx * 1.98, -0.08, 0.05);
      const rocketPod = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.21, 1.38, 14), oliveMat);
      rocketPod.rotation.x = Math.PI / 2;
      rocketPod.position.set(sx * 1.98, -0.26, -0.05);
      rocketPod.castShadow = true;
      const podFace = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12), hunterDarkMat);
      podFace.rotation.x = Math.PI / 2;
      podFace.position.set(sx * 1.98, -0.26, -0.73);
      g.add(outPylon, rocketPod, podFace);
    }

    const missileMuzzle = new THREE.Object3D();
    missileMuzzle.name = 'missileMuzzle';
    missileMuzzle.position.set(1.24, -0.2, -0.95);
    g.add(missileMuzzle);

    // 7. Main Rotor Mast, 5-Blade Swept Airfoil Rotor + Top Longbow Millimeter-Wave Radar Dome
    const mastCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.62, 12), hunterDarkMat);
    mastCollar.position.set(0, 1.26, -0.1);
    g.add(mastCollar);

    const rotorGroup = new THREE.Group();
    rotorGroup.name = 'rotor';
    rotorGroup.position.set(0, 1.54, -0.1);

    const rotorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.22, 12), gunmetal);
    rotorGroup.add(rotorHub);

    for (let b = 0; b < 5; b++) {
      const bladeArm = new THREE.Group();
      bladeArm.rotation.y = (b * Math.PI * 2) / 5;

      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.16), hunterDarkMat);
      cuff.position.set(0.45, 0, 0);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.042, 0.28), hunterDarkMat);
      blade.position.set(2.45, 0.01, 0);
      blade.rotation.x = 0.08; // realistic aerodynamic pitch angle
      blade.castShadow = true;

      const bladeTip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.044, 0.26), tipYellowMat);
      bladeTip.position.set(4.65, 0.01, 0.03);
      bladeTip.rotation.y = -0.18; // swept rotor tip
      bladeArm.add(cuff, blade, bladeTip);
      rotorGroup.add(bladeArm);
    }
    g.add(rotorGroup);

    // Stationary Longbow Millimeter-Wave Fire-Control Radome perched above rotor hub
    const radomeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.28, 10), gunmetal);
    radomeStem.position.set(0, 1.72, -0.1);
    const longbowDome = new THREE.Mesh(new THREE.SphereGeometry(0.48, 16, 10), hunterMat);
    longbowDome.scale.set(1.05, 0.44, 1.05);
    longbowDome.position.set(0, 1.9, -0.1);
    longbowDome.castShadow = true;
    const radomeRing = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.49, 0.06, 16), hunterDarkMat);
    radomeRing.position.set(0, 1.88, -0.1);
    g.add(radomeStem, longbowDome, radomeRing);

    // 8. Tapered Armored Tail Boom, Tall Swept Vertical Fin, T-Tail Stabilator & X-Scissor Tail Rotor
    const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.38, 4.45, 8), hunterMat);
    tailBoom.rotation.x = Math.PI / 2;
    tailBoom.position.set(0, 0.34, 3.85);
    tailBoom.castShadow = true;

    const tailSpine = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 4.1), hunterDarkMat);
    tailSpine.position.set(0, 0.64, 3.72);

    const pylonShape = new THREE.Shape();
    pylonShape.moveTo(0, 0);
    pylonShape.lineTo(1.18, 0);
    pylonShape.lineTo(0.86, 1.52);
    pylonShape.lineTo(0.24, 1.52);
    pylonShape.closePath();
    const pylonGeo = new THREE.ExtrudeGeometry(pylonShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelSize: 0.025,
      bevelThickness: 0.025,
    });
    pylonGeo.rotateY(Math.PI / 2);
    const tailFin = new THREE.Mesh(pylonGeo, hunterMat);
    tailFin.position.set(-0.08, 0.32, 5.25);
    tailFin.castShadow = true;

    // T-Tail Horizontal Stabilator mounted cleanly high on the fin
    const hStab = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.09, 0.54), hunterMat);
    hStab.position.set(0, 0.42, 5.88);
    hStab.castShadow = true;

    // 4-Blade X-Scissor Offset Quiet Tail Rotor
    const tailRotorGroup = new THREE.Group();
    tailRotorGroup.name = 'tailRotor';
    tailRotorGroup.position.set(0.24, 1.48, 6.08);
    const tailHub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.16, 10), gunmetal);
    tailHub.rotation.z = Math.PI / 2;
    const tBladeA = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.56, 0.16), hunterDarkMat);
    const tBladeB = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.56, 0.16), hunterDarkMat);
    tBladeB.rotation.x = Math.PI / 3; // signature X-scissor AH-64 offset spacing
    tBladeB.position.x = 0.05;
    tailRotorGroup.add(tailHub, tBladeA, tBladeB);
    g.add(tailBoom, tailSpine, tailFin, hStab, tailRotorGroup);

    // 9. Heavy Gunship Shock-Strut Wheeled Landing Gear
    const wheelGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.19, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.21, 10);
    rimGeo.rotateZ(Math.PI / 2);
    for (const sx of [-1.14, 1.14]) {
      const upperStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.98, 8), gunmetal);
      upperStrut.position.set(sx * 0.78, -0.66, -0.92);
      upperStrut.rotation.z = sx > 0 ? -0.44 : 0.44;
      const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.72, 8), hunterDarkMat);
      brace.position.set(sx * 0.72, -0.58, -0.46);
      brace.rotation.x = 0.56;
      brace.rotation.z = sx > 0 ? -0.35 : 0.35;
      const wheel = new THREE.Mesh(wheelGeo, gunmetal);
      wheel.position.set(sx, -1.04, -0.92);
      const rim = new THREE.Mesh(rimGeo, oliveMat);
      rim.position.set(sx, -1.04, -0.92);
      g.add(upperStrut, brace, wheel, rim);
    }
    const tailStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.72, 8), gunmetal);
    tailStrut.position.set(0, -0.02, 5.25);
    tailStrut.rotation.x = -0.22;
    const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 12), gunmetal);
    tailWheel.rotation.z = Math.PI / 2;
    tailWheel.position.set(0, -0.34, 5.34);
    g.add(tailStrut, tailWheel, getShadowDisc(4.4));

    return g;
  }

  // =========================================================================
  // 4. MQ-9 ARMED DRONE (Predator/Reaper slender fuselage, bulbous SATCOM nose,
  //    long high-aspect wings + Hellfire missiles, V-tail, rear pusher prop)
  // =========================================================================
  if (vehicleId === 'armed_drone') {
    const uavGray = new THREE.MeshPhysicalMaterial({
      color: 0x64748b,
      roughness: 0.36,
      metalness: 0.55,
      clearcoat: 0.35,
    });
    const fusePts = [
      new THREE.Vector2(0.01, -2.1),
      new THREE.Vector2(0.22, -1.55),
      new THREE.Vector2(0.24, -0.9),
      new THREE.Vector2(0.17, 0.2),
      new THREE.Vector2(0.14, 1.75),
      new THREE.Vector2(0.06, 2.15),
    ];
    const fuse = new THREE.Mesh(new THREE.LatheGeometry(fusePts, 14), uavGray);
    fuse.rotation.x = Math.PI / 2;
    fuse.castShadow = true;

    const satcomDome = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 12), uavGray);
    satcomDome.scale.set(0.9, 0.82, 1.9);
    satcomDome.position.set(0, 0.14, -1.15);

    const sensorBall = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), gunmetal);
    sensorBall.position.set(0, -0.22, -1.35);

    // High-aspect Reaper main wings
    const wing = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.06, 0.48), uavGray);
    wing.position.set(0, 0.04, 0.05);

    // Hellfire Missiles under wings
    for (const sx of [-1.25, 1.25]) {
      const msl = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.92, 10), gunmetal);
      msl.rotation.x = Math.PI / 2;
      msl.position.set(sx, -0.08, -0.05);
      g.add(msl);
    }

    // Upward V-tail
    for (const sx of [-1, 1]) {
      const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.72, 0.34), uavGray);
      vFin.position.set(sx * 0.28, 0.28, 1.9);
      vFin.rotation.z = -sx * 0.68;
      g.add(vFin);
    }

    // Rear Pusher Propeller
    const propRear = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.06, 0.03), gunmetal);
    propRear.position.set(0, 0, 2.22);
    propRear.name = 'propRear';

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0, -0.2, -1.6);

    const missileMuzzle = new THREE.Object3D();
    missileMuzzle.name = 'missileMuzzle';
    missileMuzzle.position.set(1.25, -0.1, -0.55);

    g.add(fuse, satcomDome, sensorBall, wing, propRear, muzzle, missileMuzzle);
    return g;
  }

  // =========================================================================
  // 5. FPV KAMIKAZE DRONE (Carbon X-frame quadcopter + prop guards + strapped warhead)
  // =========================================================================
  if (vehicleId === 'kamikaze_drone') {
    const carbon = new THREE.MeshStandardMaterial({ color: 0x161a20, roughness: 0.45, metalness: 0.55 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.65), carbon);
    hull.castShadow = true;

    const fpvCam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 12), heliGlassMat);
    fpvCam.rotation.x = Math.PI / 2 - 0.25;
    fpvCam.position.set(0, 0.06, -0.34);

    // Strapped RPG-7 C4 Warhead slung beneath frame
    const warheadPts = [
      new THREE.Vector2(0.03, -0.3),
      new THREE.Vector2(0.11, -0.05),
      new THREE.Vector2(0.11, 0.08),
      new THREE.Vector2(0.02, 0.34),
    ];
    const warhead = new THREE.Mesh(new THREE.LatheGeometry(warheadPts, 14), redC4Mat);
    warhead.rotation.x = -Math.PI / 2;
    warhead.position.set(0, -0.14, -0.05);

    const arm1 = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.05, 0.09), carbon);
    arm1.rotation.y = Math.PI / 4;
    const arm2 = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.05, 0.09), carbon);
    arm2.rotation.y = -Math.PI / 4;
    g.add(hull, fpvCam, warhead, arm1, arm2);

    const offsets = [
      [-0.55, -0.55],
      [0.55, -0.55],
      [-0.55, 0.55],
      [0.55, 0.55],
    ];
    offsets.forEach(([ox, oz], idx) => {
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.09, 10), gunmetal);
      motor.position.set(ox, 0.04, oz);
      const guard = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.02, 8, 18), carbon);
      guard.rotation.x = Math.PI / 2;
      guard.position.set(ox, 0.06, oz);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.015, 0.06), stealthCanopyMat);
      blade.position.set(ox, 0.09, oz);
      blade.name = `prop${idx}`;
      g.add(motor, guard, blade);
    });
    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0, -0.14, -0.5);
    g.add(muzzle);
    return g;
  }

  // =========================================================================
  // 5b. T-90 PANZER MAIN BATTLE TANK (Synty POLYGON Military Pack faceted armor,
  //     Kontakt-5 ERA bricks, drive sprockets & track pads, rotating turret +
  //     CITV panoramic sight + smoke dischargers + 125mm cannon & Kord HMG)
  // =========================================================================
  if (vehicleId === 't90') {
    const armorGreen = new THREE.MeshPhysicalMaterial({
      color: 0x3b4a33,
      roughness: 0.6,
      metalness: 0.34,
      clearcoat: 0.16,
      flatShading: true,
    });
    const darkArmor = new THREE.MeshStandardMaterial({
      color: 0x262f23,
      roughness: 0.54,
      metalness: 0.46,
      flatShading: true,
    });
    const trackRubber = new THREE.MeshStandardMaterial({
      color: 0x15181c,
      roughness: 0.88,
      metalness: 0.18,
      flatShading: true,
    });
    const shtoraRed = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });

    // Lower armored hull tub + sloped front glacis + Kontakt-5 ERA bricks merged per material
    const hullGeos: THREE.BufferGeometry[] = [
      transformedGeo(new THREE.BoxGeometry(2.55, 0.82, 5.45), 0, 0.72, 0.05),
      transformedGeo(new THREE.BoxGeometry(2.45, 0.24, 1.55), 0, 0.92, -2.35, 0.42),
      transformedGeo(new THREE.BoxGeometry(2.38, 0.14, 1.8), 0, 1.15, 1.85), // engine deck louver block
    ];
    const hull = new THREE.Mesh(mergeClean(hullGeos), armorGreen);
    hull.castShadow = true;

    const darkGeos: THREE.BufferGeometry[] = [];
    for (let row = 0; row < 2; row++) {
      for (let col = -3; col <= 3; col++) {
        darkGeos.push(
          transformedGeo(
            new THREE.BoxGeometry(0.3, 0.14, 0.42),
            col * 0.33,
            0.96 - row * 0.18,
            -2.15 - row * 0.48,
            0.42
          )
        );
      }
    }
    // Side armor skirts + external rear fuel drums + front mudflaps & tow shackles
    for (const sx of [-1.36, 1.36]) {
      darkGeos.push(
        transformedGeo(new THREE.BoxGeometry(0.16, 0.58, 5.55), sx + (sx < 0 ? -0.24 : 0.24), 0.78, 0.05)
      );
      // Rubber track cleats / skirt ERA segments
      for (let seg = -2; seg <= 1; seg++) {
        darkGeos.push(
          transformedGeo(
            new THREE.BoxGeometry(0.08, 0.36, 0.95),
            sx + (sx < 0 ? -0.34 : 0.34),
            0.76,
            seg * 1.15
          )
        );
      }
    }
    for (const sx of [-0.62, 0.62]) {
      darkGeos.push(transformedGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.95, 10), sx, 0.96, 2.86, 0, 0, Math.PI / 2));
      darkGeos.push(transformedGeo(new THREE.BoxGeometry(0.18, 0.16, 0.32), sx, 0.54, -2.85));
    }
    const hullDarkMesh = new THREE.Mesh(mergeClean(darkGeos), darkArmor);
    hullDarkMesh.castShadow = true;

    // Tracks + 12 steel roadwheels
    const roadWheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.36, 10);
    roadWheelGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.39, 8);
    hubGeo.rotateZ(Math.PI / 2);
    for (const sx of [-1.36, 1.36]) {
      const trackBelt = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.74, 5.75), trackRubber);
      trackBelt.position.set(sx, 0.42, 0.05);
      trackBelt.castShadow = true;
      g.add(trackBelt);

      for (let wi = 0; wi < 6; wi++) {
        const wGroup = new THREE.Group();
        wGroup.name = `wheel${(sx < 0 ? 0 : 6) + wi}`;
        wGroup.position.set(sx, 0.36, -2.1 + wi * 0.84);
        wGroup.add(new THREE.Mesh(roadWheelGeo, gunmetal), new THREE.Mesh(hubGeo, armorGreen));
        g.add(wGroup);
      }
    }

    for (const hx of [-0.95, 0.95]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.1), headlightMat);
      lamp.position.set(hx, 1.06, -2.72);
      const lampGlow = makeGlowSprite(0xfef3c7, 0.95, 0.55);
      lampGlow.position.set(hx, 1.06, -2.82);
      g.add(lamp, lampGlow);
    }

    // Rotating Armored Turret Pivot (tracks aim yaw)
    const turretPivot = new THREE.Group();
    turretPivot.name = 'turretPivot';
    turretPivot.position.set(0, 1.32, -0.15);

    const turretCore = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.46, 0.68, 8), armorGreen);
    turretCore.castShadow = true;
    // Bustle stowage box + Arrowhead Kontakt-5 turret cheeks + Smoke grenade launchers + CITV
    const turretDarkGeos: THREE.BufferGeometry[] = [
      transformedGeo(new THREE.BoxGeometry(1.5, 0.42, 0.58), 0, 0.08, 1.25),
      transformedGeo(new THREE.CylinderGeometry(0.36, 0.4, 0.28, 10), 0.45, 0.46, 0.25),
      transformedGeo(new THREE.CylinderGeometry(0.16, 0.18, 0.24, 8), -0.48, 0.44, -0.25), // CITV thermal sight
      transformedGeo(new THREE.BoxGeometry(0.16, 0.22, 0.18), -0.48, 0.52, -0.34),
    ];
    for (const sx of [-1, 1]) {
      turretDarkGeos.push(
        transformedGeo(new THREE.BoxGeometry(0.76, 0.56, 0.98), sx * 0.72, 0.02, -0.95, 0, sx * -0.45, 0)
      );
      // 3x Tucha 81mm smoke grenade discharger tubes per cheek
      for (let st = 0; st < 3; st++) {
        turretDarkGeos.push(
          transformedGeo(
            new THREE.CylinderGeometry(0.045, 0.045, 0.34, 6),
            sx * (1.16 + st * 0.06),
            0.05 + st * 0.06,
            -0.55 - st * 0.1,
            Math.PI / 2 - 0.32,
            0,
            sx * -0.25
          )
        );
      }

      const dazzler = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.2), shtoraRed);
      dazzler.position.set(sx * 0.78, 0.08, -1.42);
      const irHalo = makeGlowSprite(0xef4444, 0.85, 0.6);
      irHalo.position.set(sx * 0.78, 0.08, -1.55);
      turretPivot.add(dazzler, irHalo);
    }
    const turretDarkMesh = new THREE.Mesh(mergeClean(turretDarkGeos), darkArmor);

    // 125mm 2A46M-5 Smoothbore Main Gun + Thermal Sleeve + Bore Evacuator
    const barrelPivot = new THREE.Group();
    barrelPivot.name = 'barrelPivot';
    barrelPivot.position.set(0, 0.04, -1.15);
    const mantlet = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.34, 0.48), darkArmor);
    const cannonTube = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.098, 4.4, 10), armorGreen);
    cannonTube.rotation.x = Math.PI / 2;
    cannonTube.position.set(0, 0, -2.25);
    cannonTube.castShadow = true;
    const evacuator = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.56, 10), darkArmor);
    evacuator.rotation.x = Math.PI / 2;
    evacuator.position.set(0, 0, -2.45);
    const muzzleTip = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.092, 0.24, 10), gunmetal);
    muzzleTip.rotation.x = Math.PI / 2;
    muzzleTip.position.set(0, 0, -4.45);

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0.32, 0.05, -0.45);

    const missileMuzzle = new THREE.Object3D();
    missileMuzzle.name = 'missileMuzzle';
    missileMuzzle.position.set(0, 0, -4.65);

    barrelPivot.add(mantlet, cannonTube, evacuator, muzzleTip, muzzle, missileMuzzle);

    const kordBody = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.72), gunmetal);
    kordBody.position.set(0.45, 0.74, -0.02);
    const kordBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.85, 7), gunmetal);
    kordBarrel.rotation.x = Math.PI / 2;
    kordBarrel.position.set(0.45, 0.74, -0.75);

    turretPivot.add(turretCore, turretDarkMesh, barrelPivot, kordBody, kordBarrel);
    for (const sx of [-1, 1]) {
      const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.06), shtoraRed);
      tailLight.position.set(sx * 1.38, 0.96, 2.71);
      const tailHalo = makeGlowSprite(0xef4444, 0.65, 0.45);
      tailHalo.position.set(sx * 1.38, 0.96, 2.78);
      g.add(tailLight, tailHalo);
    }
    g.add(hull, hullDarkMesh, turretPivot, getShadowDisc(3.8));
    return g;
  }

  // =========================================================================
  // 5c. RUSSIAN NUCLEAR WEAPON HANDLER (MZKT-79221 8x8 TEL Launcher Truck
  //     in Synty POLYGON Military Pack faceted armor & ribbed RS-24 Topol-M ICBM)
  // =========================================================================
  if (vehicleId === 'nuclear_truck') {
    const telGreen = new THREE.MeshPhysicalMaterial({
      color: 0x354531,
      roughness: 0.62,
      metalness: 0.28,
      clearcoat: 0.14,
      flatShading: true,
    });
    const chassisSteel = new THREE.MeshStandardMaterial({
      color: 0x1e242c,
      roughness: 0.5,
      metalness: 0.68,
      flatShading: true,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x121417,
      roughness: 0.9,
      metalness: 0.1,
      flatShading: true,
    });
    const icbmWhite = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      roughness: 0.34,
      metalness: 0.32,
      clearcoat: 0.35,
      flatShading: true,
    });
    const redHazard = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
    const amberBeacon = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });

    // Heavy 9.2m 8x8 TEL Chassis + Bumpers + Side Fuel Tanks + Elevating Lift Rams
    const chassisGeos: THREE.BufferGeometry[] = [
      transformedGeo(new THREE.BoxGeometry(2.55, 0.58, 9.2), 0, 1.02, 0.1),
      transformedGeo(new THREE.BoxGeometry(2.8, 0.48, 0.48), 0, 0.98, -4.65),
      transformedGeo(new THREE.BoxGeometry(2.72, 0.42, 0.36), 0, 0.96, 4.72),
      transformedGeo(new THREE.BoxGeometry(0.32, 0.48, 1.6), -1.32, 1.1, 0.15),
      transformedGeo(new THREE.BoxGeometry(0.32, 0.48, 1.6), 1.32, 1.1, 0.15),
      // Armored window louver ribs + rear stabilizer jacks
      transformedGeo(new THREE.BoxGeometry(0.82, 0.1, 0.15), -0.9, 2.52, -4.55),
      transformedGeo(new THREE.BoxGeometry(0.82, 0.1, 0.15), 0.9, 2.52, -4.55),
      transformedGeo(new THREE.CylinderGeometry(0.11, 0.13, 1.35, 7), -0.45, 1.68, -0.95, 0.42),
      transformedGeo(new THREE.CylinderGeometry(0.11, 0.13, 1.35, 7), 0.45, 1.68, -0.95, 0.42),
    ];
    for (const jz of [-1.2, 4.1]) {
      for (const sx of [-1.36, 1.36]) {
        chassisGeos.push(transformedGeo(new THREE.CylinderGeometry(0.14, 0.18, 1.05, 8), sx, 0.65, jz));
      }
    }
    const chassisMesh = new THREE.Mesh(mergeClean(chassisGeos), chassisSteel);
    chassisMesh.castShadow = true;

    // Armored Twin Forward Cabs + Center Hood + Wheel Fenders + Rear Engine Bay
    const greenGeos: THREE.BufferGeometry[] = [
      transformedGeo(new THREE.BoxGeometry(0.86, 1.15, 2.2), 0, 1.82, -3.3),
      transformedGeo(new THREE.BoxGeometry(2.65, 1.15, 2.45), 0, 1.84, 3.25),
    ];
    for (const sx of [-0.9, 0.9]) {
      greenGeos.push(transformedGeo(new THREE.BoxGeometry(0.96, 1.56, 2.38), sx, 2.02, -3.35));
      greenGeos.push(transformedGeo(new THREE.BoxGeometry(0.76, 0.18, 0.72), sx, 2.86, -3.05));
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.62, 0.12), heliGlassMat);
      glass.position.set(sx, 2.25, -4.52);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), headlightMat);
      lamp.position.set(sx * 1.15, 1.05, -4.9);
      const lGlow = makeGlowSprite(0xfef3c7, 1.05, 0.58);
      lGlow.position.set(sx * 1.15, 1.05, -5.02);
      g.add(glass, lamp, lGlow);
    }
    const greenBodyMesh = new THREE.Mesh(mergeClean(greenGeos), telGreen);
    greenBodyMesh.castShadow = true;

    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.18, 8), amberBeacon);
    beacon.position.set(-0.9, 2.98, -3.65);
    const beaconGlow = makeGlowSprite(0xf59e0b, 1.1, 0.68);
    beaconGlow.position.set(-0.9, 3.02, -3.65);

    // 8 Giant Off-Road Faceted Tires (Front 4 steerable in steerFL / steerFR)
    const bigTireGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.5, 12);
    bigTireGeo.rotateZ(Math.PI / 2);
    const bigHubGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.54, 8);
    bigHubGeo.rotateZ(Math.PI / 2);
    const axleZ = [-3.35, -1.35, 1.55, 3.45];
    axleZ.forEach((az, axIdx) => {
      for (const sx of [-1.32, 1.32]) {
        const wGroup = new THREE.Group();
        wGroup.name = `wheel${axIdx * 2 + (sx < 0 ? 0 : 1)}`;
        wGroup.add(new THREE.Mesh(bigTireGeo, tireMat), new THREE.Mesh(bigHubGeo, telGreen));
        if (axIdx === 0) {
          const steerPivot = new THREE.Group();
          steerPivot.name = sx < 0 ? 'steerFL' : 'steerFR';
          steerPivot.position.set(sx, 0.68, az);
          steerPivot.add(wGroup);
          g.add(steerPivot);
        } else {
          wGroup.position.set(sx, 0.68, az);
          g.add(wGroup);
        }
      }
    });

    // Dorsal Hydraulic Missile Cradle carrying massive Nuclear ICBM + Collar Ribs
    const cradle = new THREE.Group();
    cradle.name = 'missileCradle';
    cradle.position.set(0, 2.15, 3.7);

    const tubeGeos: THREE.BufferGeometry[] = [
      transformedGeo(new THREE.CylinderGeometry(0.62, 0.66, 6.2, 12), 0, 0.25, -3.2, Math.PI / 2),
      transformedGeo(new THREE.CylinderGeometry(0.7, 0.7, 0.28, 12), 0, 0.25, -0.55, Math.PI / 2),
      transformedGeo(new THREE.CylinderGeometry(0.7, 0.7, 0.28, 12), 0, 0.25, -2.95, Math.PI / 2),
      transformedGeo(new THREE.CylinderGeometry(0.7, 0.7, 0.28, 12), 0, 0.25, -5.45, Math.PI / 2),
    ];
    const launcherTube = new THREE.Mesh(mergeClean(tubeGeos), telGreen);
    launcherTube.castShadow = true;

    const icbmBody = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 2.2, 12), icbmWhite);
    icbmBody.rotation.x = Math.PI / 2;
    icbmBody.position.set(0, 0.25, -6.95);
    icbmBody.name = 'icbmWarheadVisual';

    const hazardBand = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.24, 12), redHazard);
    hazardBand.rotation.x = Math.PI / 2;
    hazardBand.position.set(0, 0.25, -7.45);
    hazardBand.name = 'icbmHazardBand';

    const icbmNose = new THREE.Mesh(new THREE.ConeGeometry(0.46, 1.55, 12), chassisSteel);
    icbmNose.rotation.x = -Math.PI / 2;
    icbmNose.position.set(0, 0.25, -8.82);
    icbmNose.name = 'icbmNoseVisual';

    cradle.add(launcherTube, icbmBody, hazardBand, icbmNose);

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0.9, 2.95, -3.4);

    const missileMuzzle = new THREE.Object3D();
    missileMuzzle.name = 'missileMuzzle';
    missileMuzzle.position.set(0, 3.4, -3.8);

    g.add(chassisMesh, greenBodyMesh, beacon, beaconGlow, cradle, muzzle, missileMuzzle, getShadowDisc(5.6));
    return g;
  }

  // =========================================================================
  // 5d. ALGERIAN GENDARMERIE 4x4 MERCEDES G-CLASS (100% Low-Poly Synty POLYGON
  //     model: White/Forest-Green two-tone livery, الدرك الوطني door & rear
  //     calligraphy, classic round headlamps + fender blinkers + MB star grille,
  //     A-pillar snorkel, rear riot-mesh window guards, stone-guard visor &
  //     animated blue/red roof emergency strobe bar)
  // =========================================================================
  if (vehicleId === 'gendarmerie_4x4') {
    const whiteBodyMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4f6f8,
      roughness: 0.34,
      metalness: 0.14,
      clearcoat: 0.38,
      flatShading: true,
    });
    const gendarmeGreenMat = new THREE.MeshPhysicalMaterial({
      color: 0x166534,
      roughness: 0.32,
      metalness: 0.16,
      clearcoat: 0.42,
      flatShading: true,
    });
    const matteBlackTrimMat = new THREE.MeshStandardMaterial({
      color: 0x14181f,
      roughness: 0.62,
      metalness: 0.42,
      flatShading: true,
    });
    const tireRubberMat = new THREE.MeshStandardMaterial({
      color: 0x111317,
      roughness: 0.9,
      metalness: 0.1,
      flatShading: true,
    });
    const alloyRimMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e242d,
      roughness: 0.28,
      metalness: 0.78,
      clearcoat: 0.25,
      flatShading: true,
    });
    const chromeSilverMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbe3ec,
      roughness: 0.18,
      metalness: 0.92,
      clearcoat: 0.6,
      flatShading: true,
    });
    const orangeIndicatorMat = new THREE.MeshPhysicalMaterial({
      color: 0xf97316,
      emissive: 0xc2410c,
      emissiveIntensity: 0.45,
      roughness: 0.2,
      clearcoat: 0.5,
      flatShading: true,
    });
    const headlightLensMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
    const tailRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const strobeBlueMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x3b82f6,
      emissiveIntensity: 2.4,
      roughness: 0.16,
    });
    const strobeRedMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0xef4444,
      emissiveIntensity: 2.4,
      roughness: 0.16,
    });

    // Procedural Crisp Arabic Door Panel Texture ("الدرك الوطني" on Gendarmerie Green)
    const makeArabicDoorDecalMat = (isRightSide: boolean): THREE.MeshPhysicalMaterial => {
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = 208;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#166534';
        ctx.fillRect(0, 0, c.width, c.height);
        // Subtle polygon horizontal highlight band & black upper molding trim
        ctx.fillStyle = '#14532d';
        ctx.fillRect(0, 148, c.width, 60);
        ctx.fillStyle = '#111827';
        ctx.fillRect(0, 0, c.width, 14);
        // Door divider seam (front door vs rear door)
        ctx.fillStyle = '#0b1220';
        const seamX = isRightSide ? Math.round(c.width * 0.48) : Math.round(c.width * 0.52);
        ctx.fillRect(seamX - 3, 14, 6, c.height - 14);
        // Door handles
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(seamX + (isRightSide ? -46 : 18), 54, 28, 11);
        ctx.fillRect(seamX + (isRightSide ? 116 : -144), 54, 28, 11);
        // Crisp bold white "الدرك الوطني" centered across both doors
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = 'rgba(0,0,0,0.28)';
        ctx.lineWidth = 4;
        ctx.font = '900 72px "Noto Sans Arabic", "Amiri", "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        ctx.strokeText('الدرك الوطني', c.width * 0.5, 116);
        ctx.fillText('الدرك الوطني', c.width * 0.5, 116);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      tex.needsUpdate = true;
      return new THREE.MeshPhysicalMaterial({
        map: tex,
        roughness: 0.34,
        metalness: 0.14,
        clearcoat: 0.38,
      });
    };

    const makeRearGatePlateMat = (): THREE.MeshStandardMaterial => {
      const c = document.createElement('canvas');
      c.width = 384;
      c.height = 128;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#166534';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 5;
        ctx.strokeRect(6, 6, c.width - 12, c.height - 12);
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 44px "Noto Sans Arabic", "Amiri", "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        ctx.fillText('الدرك الوطني', c.width * 0.5, c.height * 0.52);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      tex.needsUpdate = true;
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.38, metalness: 0.12 });
    };

    const makeHoodCrestMat = (): THREE.MeshStandardMaterial => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#166534';
        ctx.fillRect(0, 0, 256, 256);
        // Circular gold/white Gendarmerie Nationale crest
        ctx.beginPath();
        ctx.arc(128, 128, 92, 0, Math.PI * 2);
        ctx.fillStyle = '#14532d';
        ctx.fill();
        ctx.lineWidth = 10;
        ctx.strokeStyle = '#facc15';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(128, 128, 72, 0, Math.PI * 2);
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        // Inner white star crest motif
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 34px "Noto Sans Arabic", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('★', 128, 102);
        ctx.font = 'bold 26px "Noto Sans Arabic", Arial, sans-serif';
        ctx.fillText('الدرك الوطني', 128, 152);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      tex.needsUpdate = true;
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.2 });
    };

    // 1. White G-Class Boxy Body Shell (Fenders, Lower Sill, Rear Quarters, Pillars, Roof)
    const whiteGeos: THREE.BufferGeometry[] = [
      // Lower white rocker sill & tub floor
      transformedGeo(new THREE.BoxGeometry(1.82, 0.18, 4.32), 0, 0.62, 0.0),
      // Front left & right white fenders flanking the center green hood
      transformedGeo(new THREE.BoxGeometry(0.36, 0.62, 1.38), -0.73, 1.02, -1.52),
      transformedGeo(new THREE.BoxGeometry(0.36, 0.62, 1.38), 0.73, 1.02, -1.52),
      // White upper front valance below grille / around headlights
      transformedGeo(new THREE.BoxGeometry(1.78, 0.18, 0.14), 0, 0.78, -2.14),
      // Rear left & right white quarter panels behind rear green doors
      transformedGeo(new THREE.BoxGeometry(0.18, 0.64, 1.08), -0.82, 1.02, 1.62),
      transformedGeo(new THREE.BoxGeometry(0.18, 0.64, 1.08), 0.82, 1.02, 1.62),
      // Full white rear lower tailgate body & spare carrier backing
      transformedGeo(new THREE.BoxGeometry(1.8, 0.68, 0.28), 0, 1.04, 2.02),
      // Upper cabin pillars: A-pillars (slanted), B-pillars, C-pillars, D-pillars + header bar
      transformedGeo(new THREE.BoxGeometry(0.11, 0.78, 0.12), -0.84, 1.65, -0.68, -0.34),
      transformedGeo(new THREE.BoxGeometry(0.11, 0.78, 0.12), 0.84, 1.65, -0.68, -0.34),
      transformedGeo(new THREE.BoxGeometry(0.1, 0.72, 0.13), -0.84, 1.66, 0.04),
      transformedGeo(new THREE.BoxGeometry(0.1, 0.72, 0.13), 0.84, 1.66, 0.04),
      transformedGeo(new THREE.BoxGeometry(0.1, 0.72, 0.15), -0.84, 1.66, 1.04),
      transformedGeo(new THREE.BoxGeometry(0.1, 0.72, 0.15), 0.84, 1.66, 1.04),
      transformedGeo(new THREE.BoxGeometry(0.16, 0.72, 0.18), -0.82, 1.66, 2.07),
      transformedGeo(new THREE.BoxGeometry(0.16, 0.72, 0.18), 0.82, 1.66, 2.07),
      // Upper tailgate window header + side window upper rails
      transformedGeo(new THREE.BoxGeometry(1.76, 0.11, 0.14), 0, 1.98, 2.08),
      transformedGeo(new THREE.BoxGeometry(0.12, 0.09, 2.7), -0.84, 1.98, 0.76),
      transformedGeo(new THREE.BoxGeometry(0.12, 0.09, 2.7), 0.84, 1.98, 0.76),
      // Full crisp flat white G-Class roof cap
      transformedGeo(new THREE.BoxGeometry(1.78, 0.09, 2.74), 0, 2.04, 0.74),
    ];
    const whiteBodyMesh = new THREE.Mesh(mergeClean(whiteGeos), whiteBodyMat);
    whiteBodyMesh.castShadow = true;
    whiteBodyMesh.receiveShadow = true;

    // 2. Gendarmerie Forest-Green Hood + Side Door Slabs + Upper Nose Trim
    const greenGeos: THREE.BufferGeometry[] = [
      // Wide raised center hood top & slanted engine deck between the white fenders
      transformedGeo(new THREE.BoxGeometry(1.12, 0.56, 1.36), 0, 1.04, -1.5),
      transformedGeo(new THREE.BoxGeometry(1.1, 0.09, 1.34), 0, 1.345, -1.52, 0.035),
      // Left & right green front + rear door panels (forming clean belt between z=-0.82 and z=+1.06)
      transformedGeo(new THREE.BoxGeometry(0.18, 0.62, 1.88), -0.82, 1.01, 0.12),
      transformedGeo(new THREE.BoxGeometry(0.18, 0.62, 1.88), 0.82, 1.01, 0.12),
      // Green cowl top strip directly in front of windshield wipers
      transformedGeo(new THREE.BoxGeometry(1.66, 0.06, 0.22), 0, 1.34, -0.78),
    ];
    const greenLiveryMesh = new THREE.Mesh(mergeClean(greenGeos), gendarmeGreenMat);
    greenLiveryMesh.castShadow = true;
    greenLiveryMesh.receiveShadow = true;

    // Crisp Hood Gendarmerie Crest + Left & Right Door Decals ("الدرك الوطني") + Rear Tailgate Plaque
    const hoodCrest = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), makeHoodCrestMat());
    hoodCrest.rotation.x = -Math.PI / 2 + 0.035;
    hoodCrest.position.set(0, 1.398, -1.68);

    const doorPanelR = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 0.6), makeArabicDoorDecalMat(true));
    doorPanelR.position.set(0.918, 1.01, 0.12);
    doorPanelR.rotation.y = Math.PI / 2;

    const doorPanelL = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 0.6), makeArabicDoorDecalMat(false));
    doorPanelL.position.set(-0.918, 1.01, 0.12);
    doorPanelL.rotation.y = -Math.PI / 2;

    const rearPlateDecal = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.22), makeRearGatePlateMat());
    rearPlateDecal.position.set(0.46, 1.12, 2.172);

    // Front Algerian Gendarmerie license plate bezel & plate on front steel bumper
    const frontPlateBg = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.11, 0.04), whiteBodyMat);
    frontPlateBg.position.set(0, 0.56, -2.385);

    g.add(whiteBodyMesh, greenLiveryMesh, hoodCrest, doorPanelR, doorPanelL, rearPlateDecal, frontPlateBg);

    // 3. Matte Black Hardware: Chassis Rails, Axles, Bumpers, Wheel Arch Flares,
    //    Mercedes Grille Box, Side Steps, External Hinges, A-Pillar Air Snorkel,
    //    Windshield Stone-Guard Visor, and Rear Riot-Mesh Window Grilles
    const trimGeos: THREE.BufferGeometry[] = [
      // Underbody frame rails + axles + diffs
      transformedGeo(new THREE.BoxGeometry(1.1, 0.16, 4.15), 0, 0.48, 0.0),
      transformedGeo(new THREE.CylinderGeometry(0.055, 0.055, 1.72, 8), 0, 0.42, -1.42, 0, 0, Math.PI / 2),
      transformedGeo(new THREE.CylinderGeometry(0.055, 0.055, 1.72, 8), 0, 0.42, 1.36, 0, 0, Math.PI / 2),
      // Heavy steel front bumper + push bar pad + rear steel bumper + mudflaps
      transformedGeo(new THREE.BoxGeometry(1.98, 0.22, 0.28), 0, 0.56, -2.24),
      transformedGeo(new THREE.BoxGeometry(0.82, 0.14, 0.06), 0, 0.68, -2.35), // center front brush pad
      transformedGeo(new THREE.BoxGeometry(1.96, 0.22, 0.26), 0, 0.56, 2.2),
      // Left & right side running boards & rear mudflaps
      transformedGeo(new THREE.BoxGeometry(0.18, 0.06, 1.84), -0.96, 0.5, 0.04),
      transformedGeo(new THREE.BoxGeometry(0.18, 0.06, 1.84), 0.96, 0.5, 0.04),
      transformedGeo(new THREE.BoxGeometry(0.28, 0.24, 0.04), -0.82, 0.34, 1.92),
      transformedGeo(new THREE.BoxGeometry(0.28, 0.24, 0.04), 0.82, 0.34, 1.92),
      // Front Mercedes Radiator Grille housing + 3 horizontal grille slats + headlight buckets
      transformedGeo(new THREE.BoxGeometry(0.96, 0.42, 0.14), 0, 1.07, -2.17),
      transformedGeo(new THREE.BoxGeometry(0.36, 0.4, 0.12), -0.7, 1.07, -2.17),
      transformedGeo(new THREE.BoxGeometry(0.36, 0.4, 0.12), 0.7, 1.07, -2.17),
      // Side mirrors on front door A-pillar corners
      transformedGeo(new THREE.BoxGeometry(0.18, 0.13, 0.1), -0.99, 1.37, -0.76, 0, 0.2, 0),
      transformedGeo(new THREE.BoxGeometry(0.18, 0.13, 0.1), 0.99, 1.37, -0.76, 0, -0.2, 0),
      // Raised A-pillar Air Intake Snorkel on right (+X) side + top forward scoop
      transformedGeo(new THREE.BoxGeometry(0.1, 0.12, 0.56), 0.94, 1.24, -1.04),
      transformedGeo(new THREE.CylinderGeometry(0.055, 0.06, 0.82, 8), 0.94, 1.66, -0.68, -0.34),
      transformedGeo(new THREE.BoxGeometry(0.14, 0.16, 0.18), 0.94, 2.04, -0.54),
      // Windshield wire stone-guard visor frame (above front windshield)
      transformedGeo(new THREE.BoxGeometry(1.66, 0.045, 0.045), 0, 2.04, -0.56),
      transformedGeo(new THREE.BoxGeometry(1.66, 0.045, 0.045), 0, 1.88, -0.94),
      transformedGeo(new THREE.BoxGeometry(0.045, 0.045, 0.42), -0.82, 1.96, -0.75, -0.38),
      transformedGeo(new THREE.BoxGeometry(0.045, 0.045, 0.42), 0.82, 1.96, -0.75, -0.38),
      // Lightbar mounting bridge
      transformedGeo(new THREE.BoxGeometry(0.34, 0.12, 0.34), 0, 2.13, -0.18),
    ];

    // Visor stone-guard vertical mesh ribs + wiper blades
    for (let r = -3; r <= 3; r++) {
      trimGeos.push(transformedGeo(new THREE.BoxGeometry(0.025, 0.025, 0.42), r * 0.22, 1.96, -0.75, -0.38));
    }
    for (const wx of [-0.34, 0.24]) {
      trimGeos.push(transformedGeo(new THREE.BoxGeometry(0.42, 0.024, 0.03), wx, 1.4, -0.82, 0, 0, 0.14));
    }

    // 4 Squared Flared G-Class Wheel Arch Fender Flares
    for (const sx of [-0.95, 0.95]) {
      for (const wz of [-1.42, 1.36]) {
        // Horizontal top arch eyebrow + front & rear angled flare legs
        trimGeos.push(
          transformedGeo(new THREE.BoxGeometry(0.16, 0.08, 0.64), sx, 0.97, wz),
          transformedGeo(new THREE.BoxGeometry(0.16, 0.32, 0.09), sx, 0.78, wz - 0.36, 0.42),
          transformedGeo(new THREE.BoxGeometry(0.16, 0.32, 0.09), sx, 0.78, wz + 0.36, -0.42)
        );
      }
      // Protective riot mesh grilles over the rear passenger & cargo windows (z = +0.12..+1.96)
      for (const gx of [0.895]) {
        const xPos = sx < 0 ? -gx : gx;
        trimGeos.push(
          transformedGeo(new THREE.BoxGeometry(0.03, 0.04, 1.84), xPos, 1.34, 1.04),
          transformedGeo(new THREE.BoxGeometry(0.03, 0.04, 1.84), xPos, 1.92, 1.04)
        );
        for (let gz = 0.2; gz <= 1.96; gz += 0.24) {
          trimGeos.push(transformedGeo(new THREE.BoxGeometry(0.026, 0.58, 0.026), xPos, 1.63, gz));
        }
        for (const gy of [1.52, 1.72]) {
          trimGeos.push(transformedGeo(new THREE.BoxGeometry(0.026, 0.026, 1.84), xPos, gy, 1.04));
        }
      }
      // Exposed G-Class door hinges
      for (const hz of [-0.76, 0.12]) {
        for (const hy of [0.86, 1.18]) {
          trimGeos.push(transformedGeo(new THREE.BoxGeometry(0.05, 0.055, 0.06), sx < 0 ? -0.92 : 0.92, hy, hz));
        }
      }
    }

    const trimMesh = new THREE.Mesh(mergeClean(trimGeos), matteBlackTrimMat);
    trimMesh.castShadow = true;
    g.add(trimMesh);

    // 4. Tinted Cabin Greenhouse Glass (Slanted Windshield, Front/Rear Side Windows, Rear Glass)
    const windshieldGlass = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.66, 0.05), heliGlassMat);
    windshieldGlass.position.set(0, 1.67, -0.7);
    windshieldGlass.rotation.x = -0.34;
    const cabinGlassCore = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.62, 2.52), heliGlassMat);
    cabinGlassCore.position.set(0, 1.65, 0.74);
    g.add(windshieldGlass, cabinGlassCore);

    // 5. Chrome Mercedes 3-Pointed Star Front Grille Emblem & Horizontal Slats
    const slatGeos: THREE.BufferGeometry[] = [
      transformedGeo(new THREE.BoxGeometry(0.88, 0.03, 0.04), 0, 1.19, -2.23),
      transformedGeo(new THREE.BoxGeometry(0.88, 0.03, 0.04), 0, 1.07, -2.23),
      transformedGeo(new THREE.BoxGeometry(0.88, 0.03, 0.04), 0, 0.95, -2.23),
    ];
    const starRing = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.016, 8, 18), chromeSilverMat);
    starRing.position.set(0, 1.07, -2.25);
    const starSpokeTop = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.115, 0.02), chromeSilverMat);
    starSpokeTop.position.set(0, 1.125, -2.25);
    const starSpokeL = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.115, 0.02), chromeSilverMat);
    starSpokeL.position.set(-0.048, 1.042, -2.25);
    starSpokeL.rotation.z = -2.094;
    const starSpokeR = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.115, 0.02), chromeSilverMat);
    starSpokeR.position.set(0.048, 1.042, -2.25);
    starSpokeR.rotation.z = 2.094;
    const grilleSlats = new THREE.Mesh(mergeClean(slatGeos), chromeSilverMat);
    g.add(grilleSlats, starRing, starSpokeTop, starSpokeL, starSpokeR);

    // Front Circular Headlamps + Signature Orange Fender-Top Indicators + Rear Taillights + License Plate
    for (const sx of [-1, 1]) {
      const lampRing = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.05, 14), chromeSilverMat);
      lampRing.rotation.x = Math.PI / 2;
      lampRing.position.set(sx * 0.7, 1.07, -2.23);
      const lampCore = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 14), headlightLensMat);
      lampCore.rotation.x = Math.PI / 2;
      lampCore.position.set(sx * 0.7, 1.07, -2.235);
      const headGlow = makeGlowSprite(0xfef9c3, 0.85, 0.52);
      headGlow.position.set(sx * 0.7, 1.07, -2.35);

      // Iconic G-Wagen fender-top orange blinker pods
      const podBase = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.045, 0.14), matteBlackTrimMat);
      podBase.position.set(sx * 0.78, 1.345, -1.96);
      const podAmber = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.055, 0.11), orangeIndicatorMat);
      podAmber.position.set(sx * 0.78, 1.385, -1.96);

      // Rear taillights
      const tailRed = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.095, 0.06), tailRedMat);
      tailRed.position.set(sx * 0.73, 0.86, 2.17);
      const tailGlow = makeGlowSprite(0xef4444, 0.65, 0.42);
      tailGlow.position.set(sx * 0.73, 0.86, 2.26);

      g.add(lampRing, lampCore, headGlow, podBase, podAmber, tailRed, tailGlow);
    }

    // 6. Roof Blue / Red Police Emergency Strobe Lightbar (pulsed in animateVehicleParts)
    const strobeBlue = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.115, 0.3), strobeBlueMat);
    strobeBlue.name = 'strobeBlue';
    strobeBlue.position.set(-0.4, 2.14, -0.18);
    const strobeBlueGlow = makeGlowSprite(0x3b82f6, 1.35, 0.72);
    strobeBlueGlow.name = 'strobeBlueGlow';
    strobeBlueGlow.position.set(-0.4, 2.17, -0.18);

    const strobeRed = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.115, 0.3), strobeRedMat);
    strobeRed.name = 'strobeRed';
    strobeRed.position.set(0.4, 2.14, -0.18);
    const strobeRedGlow = makeGlowSprite(0xef4444, 1.35, 0.72);
    strobeRedGlow.name = 'strobeRedGlow';
    strobeRedGlow.position.set(0.4, 2.17, -0.18);
    g.add(strobeBlue, strobeBlueGlow, strobeRed, strobeRedGlow);

    // 7. 4 Chunky Faceted Off-Road 4x4 Wheels (Steerable Front + Driven Rolling Wheels) + Tailgate Spare Tire
    const tireGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.26, 12);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.275, 10);
    rimGeo.rotateZ(Math.PI / 2);
    const hubCapGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.295, 8);
    hubCapGeo.rotateZ(Math.PI / 2);
    const spokeGeos: THREE.BufferGeometry[] = [];
    for (let s = 0; s < 5; s++) {
      const ang = (s * Math.PI * 2) / 5;
      spokeGeos.push(
        transformedGeo(new THREE.BoxGeometry(0.285, 0.045, 0.22), 0, Math.sin(ang) * 0.11, Math.cos(ang) * 0.11, -ang)
      );
    }
    const spokesGeo = mergeClean(spokeGeos);

    const wheelCoords: Array<[number, number, string | null]> = [
      [-0.92, -1.42, 'steerFL'],
      [0.92, -1.42, 'steerFR'],
      [-0.92, 1.36, null],
      [0.92, 1.36, null],
    ];
    wheelCoords.forEach(([wx, wz, steerName], idx) => {
      const wGroup = new THREE.Group();
      wGroup.name = `wheel${idx}`;
      const tireMesh = new THREE.Mesh(tireGeo, tireRubberMat);
      tireMesh.castShadow = true;
      const rimMesh = new THREE.Mesh(rimGeo, alloyRimMat);
      const spokesMesh = new THREE.Mesh(spokesGeo, chromeSilverMat);
      const capMesh = new THREE.Mesh(hubCapGeo, chromeSilverMat);
      wGroup.add(tireMesh, rimMesh, spokesMesh, capMesh);

      if (steerName) {
        const steerPivot = new THREE.Group();
        steerPivot.name = steerName;
        steerPivot.position.set(wx, 0.42, wz);
        steerPivot.add(wGroup);
        g.add(steerPivot);
      } else {
        wGroup.position.set(wx, 0.42, wz);
        g.add(wGroup);
      }
    });

    // Rear Tailgate-Mounted Spare Tire + Matte-Black Hub Cover
    const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 12), tireRubberMat);
    spareTire.rotation.x = Math.PI / 2;
    spareTire.position.set(-0.34, 1.12, 2.26);
    spareTire.castShadow = true;
    const spareHub = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.26, 10), matteBlackTrimMat);
    spareHub.rotation.x = Math.PI / 2;
    spareHub.position.set(-0.34, 1.12, 2.26);
    g.add(spareTire, spareHub);

    // 8. Low-Profile Tactical Roof Pintle 7.62mm MG & 40mm Grenade Launcher
    const turretPivot = new THREE.Group();
    turretPivot.name = 'turretPivot';
    turretPivot.position.set(0, 2.1, 0.76);
    const pintleRing = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.08, 10), matteBlackTrimMat);
    const mgBody = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.56), alloyRimMat);
    mgBody.position.set(0, 0.16, -0.14);
    const mgBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.62, 7), alloyRimMat);
    mgBarrel.rotation.x = Math.PI / 2;
    mgBarrel.position.set(0, 0.17, -0.68);
    const riotTube = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.38, 8), matteBlackTrimMat);
    riotTube.rotation.x = Math.PI / 2;
    riotTube.position.set(-0.14, 0.16, -0.25);

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0, 0.17, -1.04);

    const missileMuzzle = new THREE.Object3D();
    missileMuzzle.name = 'missileMuzzle';
    missileMuzzle.position.set(-0.14, 0.16, -0.5);

    turretPivot.add(pintleRing, mgBody, mgBarrel, riotTube, muzzle, missileMuzzle);
    g.add(turretPivot, getShadowDisc(2.95));
    return g;
  }

  // =========================================================================
  // 6. KAMIKAZE RC BOT (Rugged 4x4 Tactical UGV with steerable front wheels)
  // =========================================================================
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.22, 1.32), oliveMat);
  chassis.position.y = 0.28;
  chassis.castShadow = true;

  const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.12), gunmetal);
  bumper.position.set(0, 0.24, -0.68);

  const rollCage = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.22, 0.88), gunmetal);
  rollCage.position.set(0, 0.45, 0.04);

  const c4 = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 0.54), redC4Mat);
  c4.position.set(0, 0.46, -0.06);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.068, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xef4444, emissiveIntensity: 2.4 })
  );
  beacon.position.set(0, 0.62, -0.06);

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.85, 8), gunmetal);
  antenna.position.set(-0.34, 0.7, 0.48);

  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, 0.36, -0.74);

  g.add(chassis, bumper, rollCage, c4, beacon, antenna, muzzle, getShadowDisc(0.92));

  const wheelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.18, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.19, 10);
  rimGeo.rotateZ(Math.PI / 2);

  const wheelPos: Array<[number, number, string | null]> = [
    [-0.52, -0.44, 'steerFL'],
    [0.52, -0.44, 'steerFR'],
    [-0.52, 0.44, null],
    [0.52, 0.44, null],
  ];
  wheelPos.forEach(([wx, wz, steerName], idx) => {
    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(wheelGeo, gunmetal);
    const rim = new THREE.Mesh(rimGeo, oliveMat);
    wheelGroup.add(tire, rim);
    wheelGroup.name = `wheel${idx}`;

    if (steerName) {
      const steerPivot = new THREE.Group();
      steerPivot.name = steerName;
      steerPivot.position.set(wx, 0.22, wz);
      steerPivot.add(wheelGroup);
      g.add(steerPivot);
    } else {
      wheelGroup.position.set(wx, 0.22, wz);
      g.add(wheelGroup);
    }
  });
  return g;
}

function createRobotDogFlankDecal(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, canvas.width, 10);
    ctx.fillRect(0, canvas.height - 10, canvas.width, 10);
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 42px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('B1', 18, 48);
    ctx.fillStyle = '#dc2626';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('PLA · UNITREE', 82, 48);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createRobotDogMesh(): THREE.Group {
  const g = new THREE.Group();

  const metallicShellMat = new THREE.MeshPhysicalMaterial({
    color: 0xb6bec8,
    roughness: 0.28,
    metalness: 0.72,
    clearcoat: 0.38,
  });
  const chassisDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1e242c,
    roughness: 0.46,
    metalness: 0.62,
  });
  const khakiFemurMat = new THREE.MeshStandardMaterial({
    color: 0x7a7659,
    roughness: 0.56,
    metalness: 0.24,
  });
  const blackTibiaMat = new THREE.MeshStandardMaterial({
    color: 0x14171c,
    roughness: 0.52,
    metalness: 0.45,
  });
  const rubberPawMat = new THREE.MeshStandardMaterial({
    color: 0x090b0f,
    roughness: 0.9,
    metalness: 0.05,
  });
  const heatsinkMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.42,
    metalness: 0.78,
  });
  const gunMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    roughness: 0.34,
    metalness: 0.85,
  });
  const sensorLedMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const redTagMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  // Main quadruped body group (allows smooth trot bounce without moving paw shadow)
  const body = new THREE.Group();
  body.name = 'dogBody';
  body.position.y = 0.52;

  // Armored brushed silver top hull & bevelled dark underbelly
  const upperHull = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.96), metallicShellMat);
  upperHull.position.y = 0.05;
  upperHull.castShadow = true;

  const underChassis = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.88), chassisDarkMat);
  underChassis.position.y = -0.06;
  underChassis.castShadow = true;

  // White/Steel Side Flank Panels with B1 / PLA Markings
  const decalMat = new THREE.MeshStandardMaterial({
    map: createRobotDogFlankDecal(),
    roughness: 0.35,
    metalness: 0.3,
  });
  for (const side of [-1, 1]) {
    const flank = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.62), decalMat);
    flank.position.set(side * 0.235, 0.04, 0.02);
    body.add(flank);

    // Side heatsink cooling louver fins
    for (let f = -2; f <= 2; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.03), heatsinkMat);
      fin.position.set(side * 0.245, -0.04, f * 0.09);
      body.add(fin);
    }
  }

  // Front Head Sensor Cluster (Stereo Depth Cam + Top LiDAR Dome + Status Strip)
  const headPod = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.15, 0.14), chassisDarkMat);
  headPod.position.set(0, 0.03, -0.51);
  const visorLens = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.03), sensorLedMat);
  visorLens.position.set(0, 0.04, -0.585);
  const lidarBase = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.07, 14), chassisDarkMat);
  lidarBase.position.set(0, 0.16, -0.34);
  const lidarRing = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.025, 14), sensorLedMat);
  lidarRing.position.set(0, 0.16, -0.34);

  // Rear grab handle & twin comms whips
  const rearPod = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.12), chassisDarkMat);
  rearPod.position.set(0, 0.03, 0.5);
  const rearLed = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.028, 0.025), redTagMat);
  rearLed.position.set(0, 0.04, 0.565);
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.34, 6), chassisDarkMat);
  ant.position.set(-0.14, 0.28, 0.42);
  ant.rotation.x = 0.18;

  // Dorsal Stabilized QBZ-191 Weapon Mount (rotates with aimPitch)
  const turret = new THREE.Group();
  turret.name = 'turret';
  turret.position.set(0, 0.17, 0.04);

  const turretPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.07, 12), chassisDarkMat);
  const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.16), heatsinkMat);
  yoke.position.y = 0.07;

  const rifleReceiver = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.11, 0.58), gunMat);
  rifleReceiver.position.set(0, 0.14, -0.18);
  const rifleBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.38, 10), gunMat);
  rifleBarrel.rotation.x = Math.PI / 2;
  rifleBarrel.position.set(0, 0.15, -0.64);
  const drumMag = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.07, 12), chassisDarkMat);
  drumMag.rotation.z = Math.PI / 2;
  drumMag.position.set(0, 0.06, -0.16);
  const optic = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.055, 0.14), chassisDarkMat);
  optic.position.set(0, 0.22, -0.15);

  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, 0.15, -0.85);

  turret.add(turretPedestal, yoke, rifleReceiver, rifleBarrel, drumMag, optic, muzzle);
  body.add(upperHull, underChassis, headPod, visorLens, lidarBase, lidarRing, rearPod, rearLed, ant, turret);

  // 4 Articulated Quadruped Legs (Khaki femur + Joint motor drum + Black lower tibia + Rubber paw)
  const legDefs: Array<{ name: string; x: number; z: number }> = [
    { name: 'legFL', x: -0.25, z: -0.34 },
    { name: 'legFR', x: 0.25, z: -0.34 },
    { name: 'legRL', x: -0.25, z: 0.34 },
    { name: 'legRR', x: 0.25, z: 0.34 },
  ];
  for (const def of legDefs) {
    const legPivot = new THREE.Group();
    legPivot.name = def.name;
    legPivot.position.set(def.x, -0.02, def.z);

    // Hip actuator servo drum
    const hipServo = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.09, 12), chassisDarkMat);
    hipServo.rotation.z = Math.PI / 2;

    // Angled khaki upper leg (femur)
    const femur = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.27, 0.1), khakiFemurMat);
    femur.position.set(def.x < 0 ? -0.035 : 0.035, -0.13, 0.05);
    femur.rotation.x = 0.32;
    femur.castShadow = true;

    // Knee servo
    const knee = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.095, 10), metallicShellMat);
    knee.rotation.z = Math.PI / 2;
    knee.position.set(def.x < 0 ? -0.035 : 0.035, -0.25, 0.095);

    // Black carbon-fiber lower tibia strut
    const tibia = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.024, 0.29, 8), blackTibiaMat);
    tibia.position.set(def.x < 0 ? -0.035 : 0.035, -0.38, 0.01);
    tibia.rotation.x = -0.28;
    tibia.castShadow = true;

    // Black rubber spherical paw pad
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), rubberPawMat);
    paw.scale.set(1.05, 0.72, 1.15);
    paw.position.set(def.x < 0 ? -0.035 : 0.035, -0.5, -0.035);

    legPivot.add(hipServo, femur, knee, tibia, paw);
    body.add(legPivot);
  }

  g.add(body, getShadowDisc(0.68));
  return g;
}

export function animateRobotDogMesh(
  group: THREE.Group,
  walkPhase: number,
  moving: boolean,
  aimPitch = 0
): void {
  const fl = group.getObjectByName('legFL');
  const fr = group.getObjectByName('legFR');
  const rl = group.getObjectByName('legRL');
  const rr = group.getObjectByName('legRR');
  const body = group.getObjectByName('dogBody');
  const turret = group.getObjectByName('turret');

  // Diagonal quadruped trot gait: FL + RR in phase, FR + RL out of phase
  const strideA = moving ? Math.sin(walkPhase) * 0.48 : 0;
  const strideB = moving ? -Math.sin(walkPhase) * 0.48 : 0;
  if (fl) fl.rotation.x += (strideA - fl.rotation.x) * 0.35;
  if (rr) rr.rotation.x += (strideA - rr.rotation.x) * 0.35;
  if (fr) fr.rotation.x += (strideB - fr.rotation.x) * 0.35;
  if (rl) rl.rotation.x += (strideB - rl.rotation.x) * 0.35;

  if (body) {
    const targetY = 0.52 + (moving ? Math.abs(Math.sin(walkPhase)) * 0.038 : 0);
    body.position.y += (targetY - body.position.y) * 0.3;
  }
  if (turret) {
    const clampedPitch = Math.max(-0.45, Math.min(0.45, aimPitch));
    turret.rotation.x += (clampedPitch - turret.rotation.x) * 0.35;
  }
}

export function createCruiseMissileMesh(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x334155,
    roughness: 0.32,
    metalness: 0.72,
    clearcoat: 0.35,
  });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });
  const finMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.65 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 3.1, 14), bodyMat);
  body.rotation.x = Math.PI / 2;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.78, 14), bodyMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 1.94;
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.226, 0.226, 0.28, 14), stripeMat);
  stripe.rotation.x = Math.PI / 2;
  stripe.position.z = 1.05;

  // Swept mid-body wings
  const wing = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.045, 0.42), finMat);
  wing.position.z = 0.12;

  // Cruciform tail fins
  const finV = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.78, 0.36), finMat);
  finV.position.z = -1.3;
  const finH = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.04, 0.36), finMat);
  finH.position.z = -1.3;

  // Afterburner plume ring
  const exhaust = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.05, 10), glowMat);
  exhaust.rotation.x = -Math.PI / 2;
  exhaust.position.z = -2.02;

  g.add(body, nose, stripe, wing, finV, finH, exhaust);
  return g;
}

export function createNuclearMissileMesh(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    roughness: 0.28,
    metalness: 0.45,
    clearcoat: 0.4,
  });
  const warheadMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.72 });
  const redBandMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfb923c });
  const coreGlowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 5.2, 16), bodyMat);
  body.rotation.x = Math.PI / 2;
  const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.38, 16), redBandMat);
  band1.rotation.x = Math.PI / 2;
  band1.position.z = 1.6;
  const band2 = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.28, 16), redBandMat);
  band2.rotation.x = Math.PI / 2;
  band2.position.z = -1.4;

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.85, 16), warheadMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 3.52;

  const finV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.55, 0.82), warheadMat);
  finV.position.z = -2.15;
  const finH = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.08, 0.82), warheadMat);
  finH.position.z = -2.15;

  const outerPlume = new THREE.Mesh(new THREE.ConeGeometry(0.55, 3.6, 12), glowMat);
  outerPlume.rotation.x = -Math.PI / 2;
  outerPlume.position.z = -4.35;
  const innerPlume = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.4, 10), coreGlowMat);
  innerPlume.rotation.x = -Math.PI / 2;
  innerPlume.position.z = -3.75;

  g.add(body, band1, band2, nose, finV, finH, outerPlume, innerPlume);
  return g;
}

export interface MushroomCloudRig {
  group: THREE.Group;
  flashSphere: THREE.Mesh;
  fireball: THREE.Mesh;
  stem: THREE.Mesh;
  capDome: THREE.Mesh;
  capTorus: THREE.Mesh;
  shockRing: THREE.Mesh;
  flashLight: THREE.PointLight;
  active: boolean;
  startedAt: number;
}

export function createMushroomCloudRig(): MushroomCloudRig {
  const group = new THREE.Group();
  group.visible = false;

  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xfff7ed,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const fireballMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const stemMat = new THREE.MeshBasicMaterial({
    color: 0x9a3412,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
  });
  const capMat = new THREE.MeshBasicMaterial({
    color: 0xea580c,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const torusMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xfdba74,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const flashSphere = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), flashMat);
  const fireball = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 16), fireballMat);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.15, 1, 16, 1, false), stemMat);
  const capDome = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 16), capMat);
  const capTorus = new THREE.Mesh(new THREE.TorusGeometry(1, 0.42, 12, 24), torusMat);
  capTorus.rotation.x = Math.PI / 2;

  const shockRing = new THREE.Mesh(new THREE.RingGeometry(0.84, 1.0, 36), ringMat);
  shockRing.rotation.x = -Math.PI / 2;
  shockRing.position.y = 1.4;

  const flashLight = new THREE.PointLight(0xff7b29, 0, 320, 1.1);
  flashLight.position.set(0, 26, 0);

  group.add(flashSphere, fireball, stem, capDome, capTorus, shockRing, flashLight);
  return {
    group,
    flashSphere,
    fireball,
    stem,
    capDome,
    capTorus,
    shockRing,
    flashLight,
    active: false,
    startedAt: 0,
  };
}

export function animateMushroomCloudRig(rig: MushroomCloudRig, now: number): void {
  if (!rig.active) {
    rig.group.visible = false;
    return;
  }
  const age = Math.max(0, (now - rig.startedAt) / 1000);
  const duration = 9.5;
  if (age >= duration) {
    rig.active = false;
    rig.group.visible = false;
    return;
  }
  rig.group.visible = true;
  const p = age / duration;

  // 1. Prompt blinding flash sphere (0 .. 1.4s)
  const flashP = Math.min(1, age / 1.4);
  const flashScale = 12 + flashP * 75;
  rig.flashSphere.scale.setScalar(flashScale);
  rig.flashSphere.position.y = 10 + flashP * 18;
  (rig.flashSphere.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.95 * (1 - flashP));

  // 2. Ground shockwave expanding across full arena
  const waveP = Math.min(1, age / 2.6);
  rig.shockRing.scale.setScalar(6 + waveP * 255);
  (rig.shockRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.82 * (1 - waveP));

  // 3. Rising nuclear fireball & towering column stem (visible from all map corners)
  const rise = 1 - Math.pow(1 - Math.min(1, age / 4.2), 2.2);
  const fadeOut = p > 0.65 ? Math.max(0, (1 - p) / 0.35) : 1;
  const topY = 14 + rise * 78;

  rig.fireball.position.y = 14 + rise * 42;
  rig.fireball.scale.set(16 + rise * 18, 14 + rise * 20, 16 + rise * 18);
  (rig.fireball.material as THREE.MeshBasicMaterial).opacity = 0.86 * fadeOut * (1 - p * 0.45);

  const stemH = Math.max(4, topY - 4);
  rig.stem.position.y = stemH * 0.5;
  rig.stem.scale.set(7.5 + rise * 5.5, stemH, 7.5 + rise * 5.5);
  (rig.stem.material as THREE.MeshBasicMaterial).opacity = 0.78 * fadeOut;

  // 4. Rolling toroidal mushroom cloud crown
  const capRadius = 14 + rise * 34;
  rig.capDome.position.y = topY + 6;
  rig.capDome.scale.set(capRadius, capRadius * 0.52, capRadius);
  (rig.capDome.material as THREE.MeshBasicMaterial).opacity = 0.85 * fadeOut;

  rig.capTorus.position.y = topY + 2;
  rig.capTorus.scale.setScalar(capRadius * 0.82);
  (rig.capTorus.material as THREE.MeshBasicMaterial).opacity = 0.8 * fadeOut;

  rig.flashLight.intensity = age < 2.2 ? 140 * (1 - age / 2.2) : 25 * fadeOut;
}

export function createCrowFlockMesh(count = 42): THREE.Group {
  const flock = new THREE.Group();
  flock.visible = false;
  const featherMat = new THREE.MeshStandardMaterial({
    color: 0x111317,
    roughness: 0.75,
    metalness: 0.15,
  });
  const beakMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 });
  const bodyGeo = new THREE.ConeGeometry(0.14, 0.78, 6);
  bodyGeo.rotateX(Math.PI / 2);
  const beakGeo = new THREE.ConeGeometry(0.05, 0.22, 5);
  beakGeo.rotateX(Math.PI / 2);
  const wingGeo = new THREE.BoxGeometry(0.68, 0.03, 0.26);
  wingGeo.translate(0.34, 0, 0);
  const wingGeoL = new THREE.BoxGeometry(0.68, 0.03, 0.26);
  wingGeoL.translate(-0.34, 0, 0);

  for (let i = 0; i < count; i++) {
    const bird = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, featherMat);
    const beak = new THREE.Mesh(beakGeo, beakMat);
    beak.position.z = 0.44;
    const wingR = new THREE.Mesh(wingGeo, featherMat);
    wingR.name = 'wingR';
    const wingL = new THREE.Mesh(wingGeoL, featherMat);
    wingL.name = 'wingL';
    bird.add(body, beak, wingR, wingL);
    const scale = 0.9 + (i % 4) * 0.18;
    bird.scale.setScalar(scale);
    bird.userData = {
      orbitR: 22 + ((i * 19.7) % 105),
      alt: 14 + ((i * 7.3) % 34),
      speed: 0.16 + (i % 7) * 0.032,
      dir: i % 2 === 0 ? 1 : -1,
      phase: i * 1.37,
      flapSpeed: 6.2 + (i % 5) * 1.15,
    };
    flock.add(bird);
  }
  return flock;
}

export function animateCrowFlock(flock: THREE.Group, timeSec: number): void {
  if (!flock.visible) return;
  for (const child of flock.children) {
    const u = child.userData as {
      orbitR: number;
      alt: number;
      speed: number;
      dir: number;
      phase: number;
      flapSpeed: number;
    };
    if (!u || typeof u.orbitR !== 'number') continue;
    const ang = u.phase + timeSec * u.speed * u.dir;
    const x = Math.cos(ang) * u.orbitR;
    const z = Math.sin(ang) * u.orbitR;
    const y = u.alt + Math.sin(timeSec * 1.1 + u.phase) * 2.2;
    child.position.set(x, y, z);
    // Point bird along velocity tangent
    const tangentYaw = Math.atan2(-Math.sin(ang) * u.dir, Math.cos(ang) * u.dir);
    child.rotation.y = tangentYaw;
    const flap = Math.sin(timeSec * u.flapSpeed + u.phase * 2.0) * 0.58;
    const wR = child.getObjectByName('wingR');
    const wL = child.getObjectByName('wingL');
    if (wR) wR.rotation.z = flap;
    if (wL) wL.rotation.z = -flap;
  }
}

export function createBlackboxMesh(): THREE.Group {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.46, 0.6),
    new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.36, metalness: 0.68, clearcoat: 0.35 })
  );
  shell.position.y = 0.24;
  shell.castShadow = true;

  const lid = new THREE.Mesh(
    new THREE.BoxGeometry(0.88, 0.09, 0.64),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.72 })
  );
  lid.position.y = 0.48;

  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.055, 0.06),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.8,
      roughness: 0.18,
    })
  );
  strip.position.set(0, 0.36, 0.3);

  const latchL = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.15, 0.045),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.22, metalness: 0.88 })
  );
  latchL.position.set(-0.27, 0.37, 0.31);
  const latchR = latchL.clone();
  latchR.position.x = 0.27;

  g.add(shell, lid, strip, latchL, latchR, getShadowDisc(0.78));
  return g;
}

export function createWhiteboxSanctuaryMesh(maxAnisotropy = 4): THREE.Group {
  const group = new THREE.Group();
  const baseY = groundHeightAt(WHITEBOX_POS.x, WHITEBOX_POS.z);
  group.position.set(WHITEBOX_POS.x, baseY, WHITEBOX_POS.z);

  const udlTex = createUniversityTexturePack(maxAnisotropy);
  const deskWood = new THREE.MeshStandardMaterial({ color: 0xc28e54, roughness: 0.65, metalness: 0.04 });
  const frameSteel = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.25 });
  const laptopChassis = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.38,
    metalness: 0.42,
  });
  const bezelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6, metalness: 0.1 });
  const keyboardMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.62, metalness: 0.12 });
  const trackpadMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.2 });
  const screenMat = new THREE.MeshBasicMaterial({
    map: udlTex.laptopScreenMap,
  });

  // Standard EEDIS Research Desk
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.06, 0.88), deskWood);
  deskTop.position.set(0, 0.78, 0);
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;

  const upperShelf = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.05, 0.32), deskWood);
  upperShelf.position.set(0, 1.18, -0.28);
  for (const lx of [-0.62, 0.62]) {
    for (const lz of [-0.38, 0.38]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.78, 8), frameSteel);
      leg.position.set(lx, 0.39, lz);
      group.add(leg);
    }
    const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.4, 8), frameSteel);
    riser.position.set(lx, 0.98, -0.28);
    group.add(riser);
  }

  // Lab Chair pushed slightly left for clean front approach
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.46), keyboardMat);
  seat.position.set(-0.32, 0.48, 0.72);
  const backRest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.06), keyboardMat);
  backRest.position.set(-0.32, 0.76, 0.92);
  const chairStem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 8), frameSteel);
  chairStem.position.set(-0.32, 0.24, 0.72);

  // Normal Space-Grey Aluminum Laptop sitting cleanly on the EEDIS Desk (no rings, no flag)
  const laptopGroup = new THREE.Group();
  laptopGroup.position.set(0, 0.82, 0.08);
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.022, 0.36), laptopChassis);
  const keysDeck = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.006, 0.19), keyboardMat);
  keysDeck.position.set(0, 0.013, -0.04);
  const trackpad = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.005, 0.095), trackpadMat);
  trackpad.position.set(0, 0.013, 0.105);

  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.012, -0.175);
  lidPivot.rotation.x = -0.3;
  const lidBack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.34, 0.016), laptopChassis);
  lidBack.position.set(0, 0.17, 0);
  const lidBezel = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.32, 0.008), bezelMat);
  lidBezel.position.set(0, 0.17, 0.006);
  const hingeBar = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.42, 8), bezelMat);
  hingeBar.rotation.z = Math.PI / 2;
  hingeBar.position.set(0, 0.004, 0.002);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.285), screenMat);
  screen.position.set(0, 0.172, 0.0115);
  lidPivot.add(lidBack, lidBezel, hingeBar, screen);
  laptopGroup.add(base, keysDeck, trackpad, lidPivot);

  group.add(deskTop, upperShelf, seat, backRest, chairStem, laptopGroup);
  return group;
}

export function createUniversityCampusMesh(
  maxAnisotropy: number,
  isSoftwareGl: boolean
): { campus: THREE.Group; applyCampusFallout: (active: boolean) => void } {
  const campus = new THREE.Group();
  campus.position.set(0, UNIVERSITY_BASE_Y, 0);

  const tex = createUniversityTexturePack(maxAnisotropy);

  const ochreMat = new THREE.MeshStandardMaterial({
    color: 0xf2e4c9,
    map: tex.ochreWallMap,
    ...(!isSoftwareGl ? { bumpMap: tex.stuccoBump, bumpScale: 0.03 } : {}),
    roughness: 0.88,
    metalness: 0.04,
  });
  const creamMat = new THREE.MeshStandardMaterial({
    color: 0xe6dccb,
    map: tex.creamWallMap,
    ...(!isSoftwareGl ? { bumpMap: tex.stuccoBump, bumpScale: 0.025 } : {}),
    roughness: 0.87,
    metalness: 0.03,
  });
  const darkSlateRoofMat = new THREE.MeshStandardMaterial({
    color: 0x2d343e,
    roughness: 0.88,
    metalness: 0.08,
  });
  const breezeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.breezeBlockMap,
    roughness: 0.88,
    metalness: 0.04,
  });
  const courtyardTileMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.courtyardTileMap,
    roughness: 0.82,
    metalness: 0.04,
  });
  const labFloorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.labTileMap,
    roughness: 0.32,
    metalness: 0.08,
  });
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.asphaltRoadMap,
    roughness: 0.9,
    metalness: 0.04,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.curbStripMap,
    roughness: 0.72,
    metalness: 0.05,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xb7b0a2,
    roughness: 0.9,
    metalness: 0.03,
  });
  const earthBermMat = new THREE.MeshStandardMaterial({
    color: 0x8c7056,
    roughness: 0.95,
    metalness: 0.02,
  });
  const marbleMat = new THREE.MeshPhysicalMaterial({
    color: 0xdce2e8,
    roughness: 0.24,
    metalness: 0.08,
    clearcoat: 0.45,
  });
  const royalBlueMat = new THREE.MeshStandardMaterial({
    color: 0x1646a8,
    roughness: 0.34,
    metalness: 0.22,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e252e,
    roughness: 0.44,
    metalness: 0.25,
  });
  const windowGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x16293a,
    roughness: 0.14,
    metalness: 0.24,
    clearcoat: 0.85,
  });
  const clerestoryMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    emissive: 0x93c5fd,
    emissiveIntensity: 0.45,
    roughness: 0.2,
  });
  const labWallMat = new THREE.MeshStandardMaterial({
    color: 0xdde3ea,
    roughness: 0.82,
    metalness: 0.02,
  });
  const roofConcreteMat = new THREE.MeshStandardMaterial({
    color: 0xc8bca6,
    roughness: 0.9,
    metalness: 0.04,
  });
  const greenLawnMat = new THREE.MeshStandardMaterial({
    color: 0x4b8338,
    roughness: 0.92,
    metalness: 0.02,
  });
  const woodDeskMat = new THREE.MeshStandardMaterial({
    color: 0xc68e53,
    roughness: 0.64,
    metalness: 0.05,
  });

  const campusMaterials: Array<{
    mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | THREE.MeshBasicMaterial;
    normalColor: number;
    falloutColor: number;
    normalEmissive?: number;
    normalEmissiveIntensity?: number;
  }> = [
    { mat: ochreMat, normalColor: 0xf2e4c9, falloutColor: 0x5c5750 },
    { mat: creamMat, normalColor: 0xe6dccb, falloutColor: 0x544f49 },
    { mat: darkSlateRoofMat, normalColor: 0x2d343e, falloutColor: 0x2c2927 },
    { mat: breezeMat, normalColor: 0xffffff, falloutColor: 0x58534d },
    { mat: courtyardTileMat, normalColor: 0xffffff, falloutColor: 0x524e48 },
    { mat: labFloorMat, normalColor: 0xffffff, falloutColor: 0x4d4944 },
    { mat: roadMat, normalColor: 0xffffff, falloutColor: 0x44403c },
    { mat: curbMat, normalColor: 0xffffff, falloutColor: 0x504b45 },
    { mat: sidewalkMat, normalColor: 0xb7b0a2, falloutColor: 0x4b4742 },
    { mat: earthBermMat, normalColor: 0x8c7056, falloutColor: 0x44403b },
    { mat: marbleMat, normalColor: 0xdce2e8, falloutColor: 0x595550 },
    { mat: royalBlueMat, normalColor: 0x1646a8, falloutColor: 0x474644 },
    { mat: darkMetalMat, normalColor: 0x1e252e, falloutColor: 0x262423 },
    { mat: windowGlassMat, normalColor: 0x16293a, falloutColor: 0x22201f },
    {
      mat: clerestoryMat,
      normalColor: 0xdbeafe,
      falloutColor: 0x494642,
      normalEmissive: 0x93c5fd,
      normalEmissiveIntensity: 0.45,
    },
    { mat: labWallMat, normalColor: 0xdde3ea, falloutColor: 0x59554f },
    { mat: roofConcreteMat, normalColor: 0xc8bca6, falloutColor: 0x4d4943 },
    { mat: greenLawnMat, normalColor: 0x4b8338, falloutColor: 0x49433b },
    { mat: woodDeskMat, normalColor: 0xc68e53, falloutColor: 0x4c443c },
  ];
  const campusFoliageMeshes: THREE.Mesh[] = [];

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = false,
    receiveShadow = true
  ) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (!isSoftwareGl) {
      m.castShadow = castShadow;
      m.receiveShadow = receiveShadow;
    }
    campus.add(m);
    return m;
  };

  // =========================================================================
  // 1. FULL SATELLITE ROAD NETWORK, HAIRPIN LOOP & CONCRETE PERGOLA SHELTER
  // =========================================================================
  addBox(86, 0.06, 48, 49.5, -0.02, -34, sidewalkMat, false, true);
  // North Boulevard Abou Bakr Essedik (x: 6..95, z: -56..-50)
  addBox(89, 0.05, 6.0, 50.5, 0.015, -53, roadMat, false, true);
  // East Perimeter Rue Hayane Ibn Qais (x: 89.2..94.4, cleanly east of East Amphi)
  addBox(5.2, 0.05, 45, 91.8, 0.015, -34, roadMat, false, true);
  // West Courtyard Access Road between NW/SW clusters & PAIISE bar
  addBox(3.4, 0.05, 29, 20.0, 0.015, -36.5, roadMat, false, true);

  // Southwest Curved Hairpin Loop around earthen slope + white concrete open-grid pergola
  addBox(12.5, 0.05, 3.2, 11.8, 0.016, -21.2, roadMat, false, true);
  addBox(12.5, 0.05, 3.2, 12.2, 0.016, -11.4, roadMat, false, true);
  const hairpinSteps = 9;
  for (let i = 0; i <= hairpinSteps; i++) {
    const theta = -Math.PI * 0.5 + (i / hairpinSteps) * Math.PI;
    const hr = 4.9;
    const seg = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.05, 3.1), roadMat);
    seg.position.set(17.5 + Math.cos(theta) * hr, 0.017, -16.3 + Math.sin(theta) * hr);
    seg.rotation.y = -theta + Math.PI * 0.5;
    seg.receiveShadow = true;
    campus.add(seg);
  }
  // Earthen Red-Brown Hairpin Island Berm + White Open-Grid Concrete Pergola (satellite bottom-left)
  addBox(8.6, 0.36, 6.2, 13.5, 0.18, -16.3, earthBermMat, false, true);
  addBox(4.8, 0.1, 3.2, 10.6, 0.05, -16.3, courtyardTileMat, false, true);
  for (const px of [8.6, 12.6]) {
    for (const pz of [-17.6, -15.0]) {
      addBox(0.24, 2.8, 0.24, px, 1.4, pz, creamMat, !isSoftwareGl, true);
    }
  }
  addBox(4.5, 0.14, 0.24, 10.6, 2.84, -17.6, creamMat, !isSoftwareGl, true);
  addBox(4.5, 0.14, 0.24, 10.6, 2.84, -15.0, creamMat, !isSoftwareGl, true);
  for (let gx = 8.7; gx <= 12.6; gx += 0.65) {
    addBox(0.14, 0.12, 3.1, gx, 2.88, -16.3, creamMat, false, true);
  }

  // Red & White Algerian Curbs along North Boulevard & East Street
  addBox(82, 0.16, 0.32, 49, 0.08, -49.9, curbMat);
  addBox(82, 0.16, 0.32, 49, 0.08, -56.1, curbMat);
  addBox(0.32, 0.16, 40, 89.0, 0.08, -32, curbMat);

  // North Perimeter Fence (z = -57) matching colliders
  const fenceSegments: Array<[number, number]> = [
    [9.0, 23.5],
    [28.5, 41.5],
    [48.5, 63.0],
    [69.0, 87.0],
  ];
  for (const [x1, x2] of fenceSegments) {
    const len = x2 - x1;
    const cx = (x1 + x2) * 0.5;
    addBox(len, 0.65, 0.28, cx, 0.32, -57, creamMat, true, true);
    addBox(len, 1.35, 0.08, cx, 1.32, -57, darkMetalMat, false, false);
    for (let px = x1; px <= x2 + 0.01; px += Math.max(3, len / 3)) {
      addBox(0.36, 2.25, 0.36, px, 1.12, -57, creamMat, true, true);
    }
  }

  // South Retaining Perimeter Concrete Wall (z = -12.5) with Forest Assault Gates matching colliders
  const southWallSegments: Array<[number, number]> = [
    [14.0, 25.0],
    [29.5, 43.0],
    [48.0, 62.5],
    [67.5, 86.0],
  ];
  for (const [x1, x2] of southWallSegments) {
    const len = x2 - x1;
    const cx = (x1 + x2) * 0.5;
    addBox(len, 2.3, 0.42, cx, 1.15, -12.5, creamMat, !isSoftwareGl, true);
    addBox(len + 0.2, 0.18, 0.56, cx, 2.36, -12.5, roofConcreteMat);
    for (let bx = x1 + 0.3; bx <= x2 - 0.2; bx += 4.2) {
      addBox(0.48, 2.42, 0.62, bx, 1.21, -12.5, roofConcreteMat);
    }
  }

  // Whitewashed Boulevard & Courtyard Trees + Ornamental Pink Blossom Trees
  const whiteTrunkMat = new THREE.MeshStandardMaterial({ color: 0xedeae4, roughness: 0.88 });
  const upperBarkMat = new THREE.MeshStandardMaterial({ color: 0x4e3726, roughness: 0.9 });
  const greenLeafMat = new THREE.MeshStandardMaterial({ color: 0x3b7a36, roughness: 0.84 });
  const cypressLeafMat = new THREE.MeshStandardMaterial({ color: 0x2a5c2d, roughness: 0.86 });
  const pinkBlossomMat = new THREE.MeshStandardMaterial({ color: 0xd9468f, roughness: 0.78 });
  campusMaterials.push(
    { mat: whiteTrunkMat, normalColor: 0xedeae4, falloutColor: 0x46423d },
    { mat: upperBarkMat, normalColor: 0x4e3726, falloutColor: 0x26221f },
    { mat: greenLeafMat, normalColor: 0x3b7a36, falloutColor: 0x454039 },
    { mat: cypressLeafMat, normalColor: 0x2a5c2d, falloutColor: 0x3f3b35 },
    { mat: pinkBlossomMat, normalColor: 0xd9468f, falloutColor: 0x48433e }
  );
  const boulevardTreeCoords: Array<[number, number, boolean]> = [
    [14.5, -49.2, false],
    [23.5, -49.2, false],
    [32.2, -49.2, false],
    [56.0, -49.2, true],
    [68.0, -49.2, false],
    [78.5, -48.0, false],
    [88.2, -45.5, false],
    [75.6, -42.5, true],
    [55.6, -24.5, false],
    [33.4, -22.5, false],
    [19.5, -24.0, false],
  ];
  for (const [tx, tz, isPink] of boulevardTreeCoords) {
    const baseTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.4, 8), whiteTrunkMat);
    baseTrunk.position.set(tx, 0.7, tz);
    const topTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.3, 8), upperBarkMat);
    topTrunk.position.set(tx, 2.0, tz);
    const canopy = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.65, 1),
      isPink ? pinkBlossomMat : greenLeafMat
    );
    canopy.scale.set(1.12, 0.85, 1.12);
    canopy.position.set(tx, 3.5, tz);
    campusFoliageMeshes.push(canopy);
    campus.add(baseTrunk, topTrunk, canopy);
  }
  // Slender Mediterranean Cypress Trees flanking Central Plaza (like satellite middle courtyard)
  for (const [cx, cz] of [
    [35.2, -16.8],
    [40.0, -15.5],
    [46.5, -16.2],
    [52.5, -21.5],
  ]) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.4, 6), upperBarkMat);
    trunk.position.set(cx, 0.7, cz);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.95, 4.4, 7), cypressLeafMat);
    crown.position.set(cx, 3.4, cz);
    campusFoliageMeshes.push(crown);
    campus.add(trunk, crown);
  }

  // =========================================================================
  // 2. DÉPARTEMENT D'INFORMATIQUE — SIGNATURE DARK-SLATE ROOF PAVILION
  //    (x: [34, 54], z: [-45, -31], h = 5.6)
  // =========================================================================
  addBox(20, 0.08, 14, 44, 0.04, -38, courtyardTileMat, false, true);
  // Perimeter Cream Roof Coping + Dead-Center Dark Charcoal Membrane Roof + Stepped East Bar
  addBox(20.4, 0.34, 14.4, 44, 5.55, -38, creamMat, !isSoftwareGl, true);
  addBox(19.3, 0.16, 13.3, 44, 5.76, -38, darkSlateRoofMat, false, true);
  addBox(4.8, 0.42, 14.8, 51.6, 5.98, -38, creamMat, !isSoftwareGl, true);
  addBox(4.2, 0.16, 14.1, 51.6, 6.2, -38, darkSlateRoofMat, false, true);

  // North Wall (3.6m portico doorway [43.2..46.8])
  addBox(9.2, 5.6, 0.45, 38.6, 2.8, -45.0, ochreMat, !isSoftwareGl, true);
  addBox(7.2, 5.6, 0.45, 50.4, 2.8, -45.0, ochreMat, !isSoftwareGl, true);
  addBox(3.6, 2.2, 0.45, 45.0, 4.5, -45.0, ochreMat, false, true);

  // South Wall (3.5m courtyard doorway [42.5..46.0])
  addBox(8.5, 5.6, 0.45, 38.25, 2.8, -31.0, ochreMat, !isSoftwareGl, true);
  addBox(8.0, 5.6, 0.45, 50.0, 2.8, -31.0, ochreMat, !isSoftwareGl, true);
  addBox(3.5, 2.2, 0.45, 44.25, 4.5, -31.0, ochreMat, false, true);

  // West Wall ([-40..-36.5]) & East Wall ([-40..-36.5])
  addBox(0.45, 5.6, 5.0, 34.22, 2.8, -42.5, ochreMat, !isSoftwareGl, true);
  addBox(0.45, 5.6, 5.5, 34.22, 2.8, -33.75, ochreMat, !isSoftwareGl, true);
  addBox(0.45, 2.2, 3.5, 34.22, 4.5, -38.25, ochreMat, false, true);

  addBox(0.45, 5.6, 5.0, 53.78, 2.8, -42.5, ochreMat, !isSoftwareGl, true);
  addBox(0.45, 5.6, 5.5, 53.78, 2.8, -33.75, ochreMat, !isSoftwareGl, true);
  addBox(0.45, 2.2, 3.5, 53.78, 4.5, -38.25, ochreMat, false, true);

  // Covered Skybridge Walkway linking CS Dept <-> EEDIS Lab (x: 53.8..57.2, z: -40.5..-36)
  addBox(3.6, 0.25, 4.6, 55.5, 3.45, -38.25, roofConcreteMat, false, true);
  addBox(3.6, 0.06, 4.2, 55.5, 0.03, -38.25, courtyardTileMat, false, true);

  // Facade Pilasters, Window Sills & HVAC Equipment
  for (const px of [34.25, 42.9, 47.05, 53.75]) {
    addBox(0.38, 5.55, 0.56, px, 2.78, -45.12, ochreMat, !isSoftwareGl, true);
  }
  for (const wx of [35.9, 38.7, 41.3, 49.0, 52.1]) {
    addBox(2.15, 1.35, 0.12, wx, 3.0, -45.26, darkMetalMat);
    addBox(1.95, 1.15, 0.15, wx, 3.0, -45.27, windowGlassMat);
    addBox(2.35, 0.12, 0.24, wx, 2.28, -45.3, roofConcreteMat);
    addBox(0.08, 1.18, 0.16, wx, 3.0, -45.3, darkMetalMat);
  }
  for (const bx of [36.0, 39.2]) {
    addBox(2.3, 0.45, 0.12, bx, 0.85, -45.26, darkMetalMat);
    addBox(2.1, 0.32, 0.15, bx, 0.85, -45.27, windowGlassMat);
  }
  addBox(0.75, 0.55, 0.34, 37.3, 3.25, -45.4, labWallMat);
  addBox(1.6, 0.85, 1.25, 38.2, 6.2, -35.5, labWallMat, !isSoftwareGl, true);
  addBox(1.6, 0.85, 1.25, 45.8, 6.2, -40.5, labWallMat, !isSoftwareGl, true);
  addBox(4.2, 0.36, 0.55, 42.8, 6.0, -37.8, darkMetalMat);
  const dishMast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 2.2, 8), darkMetalMat);
  dishMast.position.set(51.6, 7.2, -35.5);
  const dishBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.18, 0.45, 10), labWallMat);
  dishBowl.position.set(51.6, 8.2, -35.5);
  dishBowl.rotation.set(0.68, 0.4, 0);
  campus.add(dishMast, dishBowl);

  // Signboard: قسم الإعلام الآلي
  const signInformaticsMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.signInformaticsMap,
    roughness: 0.38,
  });
  campusMaterials.push({ mat: signInformaticsMat, normalColor: 0xffffff, falloutColor: 0x55504a });
  const signInformatics = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.35), signInformaticsMat);
  signInformatics.position.set(38.0, 4.55, -45.26);
  signInformatics.rotation.y = Math.PI;
  campus.add(signInformatics);

  // Grand White Marble Portico Steps + Blue Fascia Canopy + Iconic Royal Blue Column
  for (let s = 0; s < 5; s++) {
    const stepW = 8.0 - s * 0.22;
    const stepD = 3.2 - s * 0.54;
    addBox(stepW, 0.14, stepD, 45.0, 0.07 + s * 0.14, -46.6 + s * 0.27, marbleMat, false, true);
  }
  addBox(6.8, 0.38, 3.4, 45.0, 4.35, -46.7, creamMat, !isSoftwareGl, true);
  addBox(6.95, 0.16, 3.55, 45.0, 4.46, -46.7, royalBlueMat);
  const bluePillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 3.65, 16), royalBlueMat);
  bluePillar.position.set(45.0, 2.52, -47.6);
  bluePillar.castShadow = !isSoftwareGl;
  campus.add(bluePillar);
  for (const rx of [41.2, 48.8]) {
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 3.1), royalBlueMat);
    railTop.position.set(rx, 1.15, -46.6);
    railTop.rotation.x = 0.22;
    const postF = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.85, 0.07), royalBlueMat);
    postF.position.set(rx, 0.55, -48.0);
    const postB = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.9, 0.07), royalBlueMat);
    postB.position.set(rx, 1.15, -45.3);
    campus.add(railTop, postF, postB);
  }

  // =========================================================================
  // 3. WEST-CENTRAL LONG BAR — PAIISE CAFÉ & WING (x: [21, 31], z: [-45, -23], h = 4.8)
  // =========================================================================
  addBox(10.0, 0.08, 22.0, 26.0, 0.04, -34.0, courtyardTileMat, false, true);
  addBox(10.4, 0.35, 22.4, 26.0, 4.75, -34.0, creamMat, !isSoftwareGl, true);
  addBox(10.55, 0.14, 22.55, 26.0, 4.94, -34.0, darkMetalMat, false, true);
  // Raised North Roof Bay & East Cantilever Canopy Matching Satellite Double-Step Roof
  addBox(10.2, 0.28, 7.5, 26.0, 5.06, -41.2, ochreMat, false, true);
  addBox(3.4, 0.28, 6.2, 32.3, 4.65, -41.5, creamMat, !isSoftwareGl, true);
  addBox(2.8, 0.24, 5.5, 32.1, 4.45, -30.5, creamMat, !isSoftwareGl, true);
  // Main Perimeter Walls matching worldLayout.ts colliders
  addBox(10.0, 4.8, 0.45, 26.0, 2.4, -45.0, creamMat, !isSoftwareGl, true);
  addBox(3.4, 4.8, 0.45, 22.7, 2.4, -23.0, creamMat);
  addBox(3.4, 4.8, 0.45, 29.3, 2.4, -23.0, creamMat);
  addBox(3.2, 1.6, 0.45, 26.0, 4.0, -23.0, creamMat);
  // West wall doorway [-38.0..-34.0]
  addBox(0.45, 4.8, 7.0, 21.25, 2.4, -41.5, creamMat, !isSoftwareGl, true);
  addBox(0.45, 4.8, 11.0, 21.25, 2.4, -28.5, creamMat, !isSoftwareGl, true);
  addBox(0.45, 1.6, 4.0, 21.25, 4.0, -36.0, creamMat);
  // East wall doorway [-37.5..-34.0]
  addBox(0.45, 4.8, 7.5, 30.75, 2.4, -41.25, creamMat, !isSoftwareGl, true);
  addBox(0.45, 4.8, 11.0, 30.75, 2.4, -28.5, creamMat, !isSoftwareGl, true);
  addBox(0.45, 1.6, 3.5, 30.75, 4.0, -35.75, creamMat);

  // PAIISE Café Sign + Glass Windows + Interior Espresso Bar (BLACKBOX-13 at 24.5,-35.5 clear)
  const paiiseSignMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.signPaiiseMap, roughness: 0.6 });
  campusMaterials.push({ mat: paiiseSignMat, normalColor: 0xffffff, falloutColor: 0x534e48 });
  const paiiseSign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.85), paiiseSignMat);
  paiiseSign.position.set(27.8, 2.85, -45.28);
  paiiseSign.rotation.y = Math.PI;
  campus.add(paiiseSign);
  for (const wz of [-41.5, -31.2, -26.5]) {
    addBox(0.12, 1.9, 3.6, 31.02, 2.4, wz, darkMetalMat);
    addBox(0.14, 1.7, 3.4, 31.03, 2.4, wz, windowGlassMat);
  }
  addBox(1.1, 1.05, 4.2, 22.8, 0.52, -41.6, woodDeskMat);

  // =========================================================================
  // 4. NW COURTYARD ADMIN CLUSTER (x: [9.5, 19.0], z: [-51.5, -40.5], h = 4.6)
  // =========================================================================
  addBox(9.5, 0.08, 11.0, 14.25, 0.04, -46.0, courtyardTileMat, false, true);
  // Walls matching colliders (North solid, West solid, East partial + opening, South doorway [13..16])
  addBox(9.5, 4.6, 0.45, 14.25, 2.3, -51.4, ochreMat, !isSoftwareGl, true);
  addBox(0.45, 4.6, 11.0, 9.8, 2.3, -46.0, ochreMat, !isSoftwareGl, true);
  addBox(0.45, 4.6, 7.0, 18.7, 2.3, -48.0, ochreMat, !isSoftwareGl, true);
  addBox(3.5, 4.6, 0.45, 11.25, 2.3, -40.8, ochreMat, !isSoftwareGl, true);
  addBox(3.0, 4.6, 0.45, 17.5, 2.3, -40.8, ochreMat, !isSoftwareGl, true);
  addBox(3.0, 1.5, 0.45, 14.5, 3.85, -40.8, ochreMat);
  // Stepped Courtyard Roof Wings + Inner Open Atrium Cutout (top-left of satellite)
  addBox(9.8, 0.34, 5.2, 14.25, 4.55, -49.0, creamMat, !isSoftwareGl, true);
  addBox(5.2, 0.34, 6.2, 12.1, 4.55, -43.6, creamMat, !isSoftwareGl, true);
  addBox(9.9, 0.14, 5.3, 14.25, 4.74, -49.0, roofConcreteMat);
  addBox(5.3, 0.14, 6.3, 12.1, 4.74, -43.6, roofConcreteMat);
  // Roof Skylight Box & North Exterior Windows
  addBox(1.8, 0.55, 1.8, 16.5, 4.95, -49.0, ochreMat);
  for (const wx of [12.0, 16.2]) {
    addBox(2.2, 1.35, 0.12, wx, 2.6, -51.65, darkMetalMat);
    addBox(2.0, 1.15, 0.14, wx, 2.6, -51.66, windowGlassMat);
  }

  // =========================================================================
  // 5. SW STEPPED CLASSROOM WING ABOVE HAIRPIN (x: [8.5, 19.0], z: [-33.5, -22.5], h = 5.2)
  // =========================================================================
  addBox(10.5, 0.08, 11.0, 13.75, 0.04, -28.0, courtyardTileMat, false, true);
  // Walls matching colliders (East doorway [-29.8..-26.2])
  addBox(10.5, 5.2, 0.45, 13.75, 2.6, -33.4, ochreMat, !isSoftwareGl, true);
  addBox(10.5, 5.2, 0.45, 13.75, 2.6, -22.8, ochreMat, !isSoftwareGl, true);
  addBox(0.45, 5.2, 11.0, 8.8, 2.6, -28.0, ochreMat, !isSoftwareGl, true);
  addBox(0.45, 5.2, 3.7, 18.7, 2.6, -31.65, ochreMat, !isSoftwareGl, true);
  addBox(0.45, 5.2, 3.7, 18.7, 2.6, -24.35, ochreMat, !isSoftwareGl, true);
  addBox(0.45, 1.8, 3.6, 18.7, 4.3, -28.0, ochreMat);
  // Twin Stepped Parapet Roof Bays & Roof Vents (matching long bar above hairpin road)
  addBox(10.8, 0.34, 11.3, 13.75, 5.15, -28.0, creamMat, !isSoftwareGl, true);
  addBox(10.3, 0.16, 10.7, 13.75, 5.36, -28.0, roofConcreteMat);
  addBox(7.2, 0.28, 3.8, 12.2, 5.5, -31.4, ochreMat);
  addBox(1.4, 0.45, 1.4, 15.8, 5.55, -25.6, labWallMat);
  for (const wx of [11.2, 15.6]) {
    addBox(2.4, 1.35, 0.12, wx, 2.8, -22.52, darkMetalMat);
    addBox(2.2, 1.15, 0.14, wx, 2.8, -22.51, windowGlassMat);
  }

  // =========================================================================
  // 6. CENTRAL COURTYARD PLAZA, GARDEN POOL & SOUTH CLASSROOM TERRACE
  // =========================================================================
  addBox(44.0, 0.04, 17.5, 53.5, 0.02, -22.2, courtyardTileMat, false, true);
  // Lush Lawns + Signature Satellite Rectangular Sunken Garden Basin (z: -20.2..-17.0, x: 37..47)
  // Keeping (38, -24) and (42.0, -23.5) BLACKBOX-10 cleanly unobstructed!
  addBox(9.2, 0.12, 4.6, 37.5, 0.06, -26.2, greenLawnMat, false, true);
  addBox(9.2, 0.12, 4.6, 49.5, 0.06, -26.2, greenLawnMat, false, true);
  addBox(10.6, 0.26, 3.4, 42.0, 0.13, -18.6, creamMat, false, true);
  addBox(9.8, 0.28, 2.6, 42.0, 0.15, -18.6, greenLawnMat, false, true);

  // Moucharabieh Perforated Breeze-Block Partition along West Courtyard
  addBox(0.32, 3.4, 7.5, 31.3, 1.7, -23.5, breezeMat, !isSoftwareGl, true);

  // Wrought-Iron Courtyard Benches + Arched Garden Trellises
  for (const [bx, bz] of [
    [35.2, -28.2],
    [40.4, -28.2],
    [48.2, -21.2],
  ]) {
    addBox(1.85, 0.1, 0.56, bx, 0.45, bz, darkMetalMat);
    addBox(1.85, 0.48, 0.08, bx, 0.72, bz - 0.25, darkMetalMat);
    addBox(0.1, 0.45, 0.5, bx - 0.8, 0.22, bz, darkMetalMat);
    addBox(0.1, 0.45, 0.5, bx + 0.8, 0.22, bz, darkMetalMat);
  }
  const archMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.48, metalness: 0.2 });
  campusMaterials.push({ mat: archMat, normalColor: 0xe2e8f0, falloutColor: 0x4f4b46 });
  for (const ax of [34.5, 38.0, 41.5]) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.055, 8, 18, Math.PI), archMat);
    arch.position.set(ax, 2.35, -26.2);
    arch.rotation.y = Math.PI / 2;
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.35, 6), archMat);
    postL.position.set(ax, 1.18, -27.65);
    const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.35, 6), archMat);
    postR.position.set(ax, 1.18, -24.75);
    campus.add(arch, postL, postR);
  }
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.86 });
  const potMat = new THREE.MeshStandardMaterial({ color: 0x9d4edd, roughness: 0.6 });
  campusMaterials.push(
    { mat: tireMat, normalColor: 0x1e293b, falloutColor: 0x2a2725 },
    { mat: potMat, normalColor: 0x9d4edd, falloutColor: 0x4b4642 }
  );
  for (const [px, pz, isPot] of [
    [36.2, -21.2, false],
    [47.8, -21.2, false],
    [32.2, -44.2, true],
    [32.2, -29.8, true],
  ] as Array<[number, number, boolean]>) {
    const vessel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.4, 0.44, 12),
      isPot ? potMat : tireMat
    );
    vessel.position.set(px, 0.22, pz);
    const shrub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.44, 0), greenLeafMat);
    shrub.position.set(px, 0.62, pz);
    campusFoliageMeshes.push(shrub);
    campus.add(vessel, shrub);
  }

  // =========================================================================
  // 7. LABORATOIRE DE RECHERCHE EEDIS (x: [57, 74], z: [-45, -31], h = 4.9)
  // =========================================================================
  addBox(17, 0.08, 14, 65.5, 0.04, -38, labFloorMat, false, true);
  addBox(17.4, 0.35, 14.4, 65.5, 4.85, -38, roofConcreteMat, !isSoftwareGl, true);
  addBox(17.55, 0.14, 14.55, 65.5, 5.05, -38, darkMetalMat, false, true);
  // Satellite-Matched Stepped Double-Bar EEDIS Roof Parapets (NW & SE stepped offsets)
  addBox(11.0, 0.26, 7.2, 62.6, 5.18, -41.4, creamMat, false, true);
  addBox(13.0, 0.26, 6.8, 67.4, 5.18, -34.5, creamMat, false, true);
  addBox(1.5, 0.55, 1.5, 61.5, 5.5, -41.4, labWallMat);
  addBox(1.5, 0.55, 1.5, 69.2, 5.5, -34.5, labWallMat);

  // Crisp White Interior Ceiling Light Fixtures
  for (const lx of [61.5, 69.5]) {
    for (const lz of [-41.0, -35.0]) {
      addBox(2.2, 0.06, 0.45, lx, 4.62, lz, clerestoryMat, false, false);
    }
  }

  // North Wall (doorway [63.5..67.5])
  addBox(6.5, 4.9, 0.45, 60.25, 2.45, -45.0, labWallMat, !isSoftwareGl, true);
  addBox(6.5, 4.9, 0.45, 70.75, 2.45, -45.0, labWallMat, !isSoftwareGl, true);
  addBox(4.0, 1.7, 0.45, 65.5, 4.05, -45.0, labWallMat);

  // South Wall (doorway [63.5..67.5] opening to South Plaza Fan)
  addBox(6.5, 4.9, 0.45, 60.25, 2.45, -31.0, labWallMat, !isSoftwareGl, true);
  addBox(6.5, 4.9, 0.45, 70.75, 2.45, -31.0, labWallMat, !isSoftwareGl, true);
  addBox(4.0, 1.7, 0.45, 65.5, 4.05, -31.0, labWallMat);

  // West Wall (bridge doorway [-40..-36.5])
  addBox(0.45, 4.9, 5.0, 57.22, 2.45, -42.5, labWallMat, !isSoftwareGl, true);
  addBox(0.45, 4.9, 5.5, 57.22, 2.45, -33.75, labWallMat, !isSoftwareGl, true);
  addBox(0.45, 1.7, 3.5, 57.22, 4.05, -38.25, labWallMat);

  // East Wall with Doorway [-39.5..-36.0] matching collider toward East 4-Wedge Amphitheater Plaza
  addBox(0.45, 4.9, 5.5, 73.78, 2.45, -42.25, labWallMat, !isSoftwareGl, true);
  addBox(0.45, 4.9, 5.0, 73.78, 2.45, -33.5, labWallMat, !isSoftwareGl, true);
  addBox(0.45, 1.7, 3.5, 73.78, 4.05, -37.75, labWallMat);

  // Exterior EEDIS Architectural Plinth & Doorway Trim for East/South Facades
  addBox(6.5, 0.48, 0.14, 60.25, 0.24, -30.76, roofConcreteMat);
  addBox(6.5, 0.48, 0.14, 70.75, 0.24, -30.76, roofConcreteMat);
  addBox(0.14, 3.2, 0.52, 63.5, 1.6, -31.0, darkMetalMat);
  addBox(0.14, 3.2, 0.52, 67.5, 1.6, -31.0, darkMetalMat);
  addBox(0.14, 0.48, 5.5, 74.02, 0.24, -42.25, roofConcreteMat);
  addBox(0.14, 0.48, 5.0, 74.02, 0.24, -33.5, roofConcreteMat);

  // Exterior EEDIS Signboard on North Wall
  const signEedisMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.signEedisMap, roughness: 0.35 });
  campusMaterials.push({ mat: signEedisMat, normalColor: 0xffffff, falloutColor: 0x55504a });
  const signEedis = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.25), signEedisMat);
  signEedis.position.set(70.5, 3.9, -45.26);
  signEedis.rotation.y = Math.PI;
  campus.add(signEedis);

  // Blue-Framed Ribbon Clerestory Windows on solid wall spans
  for (const [rz, len] of [
    [-42.2, 3.8],
    [-33.5, 3.6],
  ]) {
    addBox(0.52, 0.92, len, 73.78, 3.95, rz, royalBlueMat);
    addBox(0.56, 0.74, len - 0.2, 73.78, 3.95, rz, clerestoryMat);
  }
  addBox(4.8, 0.92, 0.52, 70.4, 3.95, -45.0, royalBlueMat);
  addBox(4.6, 0.74, 0.56, 70.4, 3.95, -45.0, clerestoryMat);

  // Interior 3-Panel Whiteboard + Wooden Lectern
  const whiteboardMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.whiteboardMap, roughness: 0.25 });
  campusMaterials.push({ mat: whiteboardMat, normalColor: 0xffffff, falloutColor: 0x524e48 });
  const whiteboard = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.55), whiteboardMat);
  whiteboard.position.set(60.4, 2.15, -44.72);
  campus.add(whiteboard);
  addBox(1.1, 0.85, 0.65, 60.4, 0.42, -43.4, woodDeskMat);

  // EEDIS Research Computer Desks (wide aisles preserved around WHITEBOX_POS 70.2,-38.0)
  const monGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  campusMaterials.push({ mat: monGlowMat, normalColor: 0x38bdf8, falloutColor: 0x262422 });
  const deskPositions: Array<[number, number, number]> = [
    [68.0, -43.6, 0],
    [70.2, -43.6, 0],
    [72.2, -43.6, 0],
    [60.0, -32.6, Math.PI],
    [62.2, -32.6, Math.PI],
    [71.8, -32.6, Math.PI],
  ];
  for (const [dx, dz, rotY] of deskPositions) {
    const dg = new THREE.Group();
    dg.position.set(dx, 0, dz);
    dg.rotation.y = rotY;
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.05, 0.68), woodDeskMat);
    top.position.set(0, 0.75, 0);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.44, 0.42), darkMetalMat);
    tower.position.set(0.36, 0.24, 0);
    const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.34, 0.04), darkMetalMat);
    monitor.position.set(-0.08, 0.98, -0.15);
    const monGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26), monGlowMat);
    monGlow.position.set(-0.08, 0.98, -0.125);
    dg.add(top, tower, monitor, monGlow);
    campus.add(dg);
  }

  // =========================================================================
  // 8. FAR-EAST 4-WEDGE RADIAL AMPHITHEATER COMPLEX (x: [75, 89], z: [-42, -14])
  // =========================================================================

  // East Amphitheater Lobby Head-House (x: [77.5, 88.5], z: [-42.0, -35.0], h = 5.2) matching colliders
  addBox(11.0, 0.08, 7.0, 83.0, 0.04, -38.5, courtyardTileMat, false, true);
  addBox(11.4, 0.36, 7.4, 83.0, 5.15, -38.5, roofConcreteMat, !isSoftwareGl, true);
  addBox(11.55, 0.14, 7.55, 83.0, 5.36, -38.5, darkMetalMat, false, true);
  addBox(11.0, 5.2, 0.45, 83.0, 2.6, -42.0, creamMat, !isSoftwareGl, true);
  addBox(4.0, 5.2, 0.45, 79.5, 2.6, -35.0, creamMat, !isSoftwareGl, true);
  addBox(3.5, 5.2, 0.45, 86.75, 2.6, -35.0, creamMat, !isSoftwareGl, true);
  addBox(3.5, 1.8, 0.45, 83.25, 4.3, -35.0, creamMat);
  addBox(0.45, 5.2, 7.0, 88.2, 2.6, -38.5, creamMat, !isSoftwareGl, true);
  // Lobby Upper Glass Strip & South Cantilever Canopy
  addBox(8.6, 1.35, 0.14, 83.0, 3.2, -42.26, windowGlassMat);

  // Monumental 4-Wedge Radial Fan Auditorium Halls (exact signature shape from right side of satellite!)
  const wedgeFans: Array<{ ang: number; len: number; width: number }> = [
    { ang: -0.44, len: 12.6, width: 1.9 },
    { ang: -0.17, len: 13.4, width: 2.0 },
    { ang: 0.1, len: 13.4, width: 2.0 },
    { ang: 0.37, len: 12.6, width: 1.9 },
  ];
  for (const w of wedgeFans) {
    const wg = new THREE.Group();
    wg.position.set(82.4, 0, -34.2);
    wg.rotation.y = -w.ang;
    const shell = new THREE.Mesh(new THREE.BoxGeometry(w.width, 4.1, w.len), creamMat);
    shell.position.set(0, 2.05, w.len * 0.5);
    shell.rotation.x = 0.09;
    shell.castShadow = !isSoftwareGl;
    shell.receiveShadow = true;
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(w.width + 0.25, 0.22, w.len + 0.2), roofConcreteMat);
    roofCap.position.set(0, 4.12, w.len * 0.5);
    roofCap.rotation.x = 0.09;
    const ribDark = new THREE.Mesh(new THREE.BoxGeometry(w.width + 0.32, 0.12, w.len + 0.25), darkMetalMat);
    ribDark.position.set(0, 4.24, w.len * 0.5);
    ribDark.rotation.x = 0.09;
    wg.add(shell, roofCap, ribDark);
    campus.add(wg);
  }

  // Southeast Long Rectangular Concrete Gallery / Shelter Bar (satellite bottom-right)
  addBox(14.5, 2.9, 2.6, 78.2, 1.45, -15.2, creamMat, !isSoftwareGl, true);
  addBox(14.8, 0.22, 2.9, 78.2, 2.96, -15.2, roofConcreteMat, false, true);

  const applyCampusFallout = (active: boolean) => {
    for (const entry of campusMaterials) {
      entry.mat.color.setHex(active ? entry.falloutColor : entry.normalColor);
      if ('emissive' in entry.mat && entry.normalEmissive !== undefined) {
        entry.mat.emissive.setHex(active ? 0x000000 : entry.normalEmissive);
        entry.mat.emissiveIntensity = active ? 0 : (entry.normalEmissiveIntensity ?? 0);
      }
    }
    for (const mesh of campusFoliageMeshes) {
      mesh.visible = !active;
    }
  };

  return { campus, applyCampusFallout };
}

export function buildForestWorld(
  scene: THREE.Scene,
  maxAnisotropy: number,
  isSoftwareGl: boolean
) {
  const { map: groundMap, normalMap: groundNormal, roughnessMap: groundRough } =
    createForestGroundTextures(maxAnisotropy);
  const { map: woodMap, normalMap: woodNormal } = createWoodPlankTexture(maxAnisotropy);
  const { map: stoneMap, normalMap: stoneNormal } = createStoneTexture(maxAnisotropy);
  const barkTex = createBarkTexture(maxAnisotropy);
  const skyTex = createSkyDomeTexture();
  const apocalypticSkyTex = createApocalypticSkyDomeTexture();

  const worldCollidableMeshes: THREE.Object3D[] = [];
  const structureGroups: Array<{ group: THREE.Group; baseY: number }> = [];

  // Daylight Atmospheric Sky Dome (expanded to enclose 840m island & sea horizon)
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(560, 28, 18),
    skyMat
  );
  scene.add(skyDome);

  // Djillali Liabès University — Computer Science & Mathematics Faculty Campus
  const { campus: universityCampus, applyCampusFallout } = createUniversityCampusMesh(
    maxAnisotropy,
    isSoftwareGl
  );
  scene.add(universityCampus);
  worldCollidableMeshes.push(universityCampus);

  // Scale ground texture tiling to match expanded 840m x 840m island + ocean seabed plane
  for (const t of [groundMap, groundNormal, groundRough]) {
    t.repeat.set(54, 54);
  }

  // Multi-Biome Island Terrain: Core Forest -> Deep Heavy Corner Forest -> Golden Sandy Beach -> Seabed
  const terrainSpan = TERRAIN_EXTENT * 2;
  const terrainSegs = isSoftwareGl ? 96 : 160;
  const terrainGeo = new THREE.PlaneGeometry(terrainSpan, terrainSpan, terrainSegs, terrainSegs);
  terrainGeo.rotateX(-Math.PI / 2);
  const pos = terrainGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const smooth01 = (e0: number, e1: number, v: number) => {
    const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    const vy = groundHeightAt(vx, vz);
    pos.setY(i, vy);

    const zone = getIslandZoneInfo(vx, vz);
    // Linear-sRGB biome tinting multiplied over neutral detail groundMap
    let r = 0.095;
    let g = 0.215;
    let b = 0.052;

    // Slight warm earth variation along ridges & dry trenches
    const ridgeTone = Math.max(0, Math.min(1, (vy + 1.5) / 6.5));
    r = lerp(0.082, 0.135, ridgeTone);
    g = lerp(0.185, 0.245, ridgeTone);
    b = lerp(0.044, 0.068, ridgeTone);

    // Deeper evergreen forest floor in extended heavy forest outer ring & island corners
    if (zone.dist > 120) {
      const heavyMix = smooth01(120, 148, zone.dist);
      r = lerp(r, 0.048, heavyMix);
      g = lerp(g, 0.125, heavyMix);
      b = lerp(b, 0.032, heavyMix);
    }

    // Coastal Dune -> Dry Golden Beach Sand -> Wet Surf Sand -> Deep Turquoise Seabed
    if (zone.dToShore < 30) {
      const beachMix = 1 - smooth01(10, 30, zone.dToShore);
      const wetMix = 1 - smooth01(-1.5, 4.5, zone.dToShore);
      const seaMix = 1 - smooth01(-14, -1.5, zone.dToShore);

      let sr = lerp(0.68, 0.34, wetMix);
      let sg = lerp(0.51, 0.24, wetMix);
      let sb = lerp(0.22, 0.10, wetMix);

      sr = lerp(sr, 0.03, seaMix);
      sg = lerp(sg, 0.11, seaMix);
      sb = lerp(sb, 0.16, seaMix);

      r = lerp(r, sr, beachMix);
      g = lerp(g, sg, beachMix);
      b = lerp(b, sb, beachMix);
    }

    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: groundMap,
    normalMap: isSoftwareGl ? null : groundNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: groundRough,
    roughness: 0.94,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);
  worldCollidableMeshes.push(terrainMesh);

  // Open Mediterranean Sea surrounding the entire island + shoreline foam belt (inland vertices buried so zero lakes/rivers appear)
  const oceanGeo = new THREE.PlaneGeometry(1480, 1480, isSoftwareGl ? 36 : 64, isSoftwareGl ? 36 : 64);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanPos = oceanGeo.attributes.position;
  const oceanPhase = new Float32Array(oceanPos.count);
  const oceanInlandMask = new Uint8Array(oceanPos.count);
  for (let i = 0; i < oceanPos.count; i++) {
    const ox = oceanPos.getX(i);
    const oz = oceanPos.getZ(i);
    oceanPhase[i] = ox * 0.055 + oz * 0.045;
    if (getIslandZoneInfo(ox, oz).dToShore > 18) {
      oceanInlandMask[i] = 1;
      oceanPos.setY(i, -12);
    } else {
      oceanPos.setY(i, Math.sin(oceanPhase[i]) * 0.16);
    }
  }
  oceanGeo.computeVertexNormals();
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x0c7490,
    emissive: 0x053344,
    emissiveIntensity: 0.28,
    roughness: 0.2,
    metalness: 0.42,
    flatShading: true,
    transparent: true,
    opacity: 0.88,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = SEA_LEVEL_Y;
  oceanMesh.receiveShadow = true;
  scene.add(oceanMesh);
  worldCollidableMeshes.push(oceanMesh);

  // Crisp Shoreline Surf Foam Ring following the natural island beach curve
  const surfSegs = 128;
  const surfPositions: number[] = [];
  const surfIndices: number[] = [];
  for (let i = 0; i <= surfSegs; i++) {
    const theta = (i / surfSegs) * Math.PI * 2;
    const cx = Math.cos(theta);
    const cz = Math.sin(theta);
    const sr = islandShoreRadiusAt(cx, cz);
    const rIn = sr - 2.6;
    const rOut = sr + 3.2;
    surfPositions.push(cx * rIn, SEA_LEVEL_Y + 0.06, cz * rIn);
    surfPositions.push(cx * rOut, SEA_LEVEL_Y + 0.04, cz * rOut);
    if (i < surfSegs) {
      const base = i * 2;
      surfIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  const surfGeo = new THREE.BufferGeometry();
  surfGeo.setAttribute('position', new THREE.Float32BufferAttribute(surfPositions, 3));
  surfGeo.setIndex(surfIndices);
  surfGeo.computeVertexNormals();
  const surfMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.56,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const surfMesh = new THREE.Mesh(surfGeo, surfMat);
  scene.add(surfMesh);

  let lastWaveUpdate = -10;
  const updateOceanWaves = (timeSec: number) => {
    if (timeSec - lastWaveUpdate < 0.05) return;
    lastWaveUpdate = timeSec;
    for (let i = 0; i < oceanPos.count; i++) {
      if (oceanInlandMask[i]) continue;
      oceanPos.setY(i, Math.sin(oceanPhase[i] + timeSec * 1.45) * 0.16);
    }
    oceanPos.needsUpdate = true;
    surfMat.opacity = (falloutActive ? 0.24 : 0.48) + Math.sin(timeSec * 1.8) * 0.12;
  };

  // Shared Structure Materials (Synty POLYGON flatShading faceted architecture)
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: woodMap,
    normalMap: isSoftwareGl ? null : woodNormal,
    roughness: 0.82,
    metalness: 0.05,
    flatShading: true,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x332821, roughness: 0.88, metalness: 0.08, flatShading: true });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: stoneMap,
    normalMap: isSoftwareGl ? null : stoneNormal,
    roughness: 0.86,
    metalness: 0.08,
    flatShading: true,
  });
  const bunkerMat = new THREE.MeshStandardMaterial({
    color: 0x525a61,
    normalMap: isSoftwareGl ? null : stoneNormal,
    roughness: 0.78,
    metalness: 0.16,
    flatShading: true,
  });
  const windowGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.75,
    roughness: 0.3,
  });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.0,
  });

  for (const s of STRUCTURES) {
    if (s.kind === 'whitebox' || s.kind === 'university') continue;
    const baseY = groundHeightAt(s.x, s.z);
    const sg = new THREE.Group();
    sg.position.set(s.x, baseY, s.z);

    if (s.kind === 'house' || s.kind === 'bunker') {
      const mat = s.kind === 'house' ? woodMat : bunkerMat;
      const hw = s.width * 0.5;
      const hd = s.depth * 0.5;
      const h = s.height;

      const floor = new THREE.Mesh(new THREE.BoxGeometry(s.width, 0.24, s.depth), stoneMat);
      floor.position.y = 0.08;
      floor.receiveShadow = true;

      const backWall = new THREE.Mesh(new THREE.BoxGeometry(s.width, h, 0.45), mat);
      backWall.position.set(0, h * 0.5, -hd + 0.22);
      backWall.castShadow = !isSoftwareGl;
      backWall.receiveShadow = true;

      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.45, h, s.depth), mat);
      leftWall.position.set(-hw + 0.22, h * 0.5, 0);
      leftWall.castShadow = !isSoftwareGl;
      leftWall.receiveShadow = true;

      const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.45, h, s.depth), mat);
      rightWall.position.set(hw - 0.22, h * 0.5, 0);
      rightWall.castShadow = !isSoftwareGl;
      rightWall.receiveShadow = true;

      const jambW = hw - 1.35;
      const frontL = new THREE.Mesh(new THREE.BoxGeometry(jambW, h, 0.45), mat);
      frontL.position.set(-hw + jambW * 0.5, h * 0.5, hd - 0.22);
      const frontR = new THREE.Mesh(new THREE.BoxGeometry(jambW, h, 0.45), mat);
      frontR.position.set(hw - jambW * 0.5, h * 0.5, hd - 0.22);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 0.45), mat);
      lintel.position.set(0, h - 0.55, hd - 0.22);

      for (const cx of [-hw + 0.16, hw - 0.16]) {
        for (const cz of [-hd + 0.16, hd - 0.16]) {
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.62, h + 0.12, 0.62), stoneMat);
          col.position.set(cx, h * 0.5, cz);
          sg.add(col);
        }
      }

      if (s.kind === 'house') {
        const roof = new THREE.Mesh(new THREE.ConeGeometry(s.width * 0.8, 2.45, 4), roofMat);
        roof.rotation.y = Math.PI / 4;
        roof.position.y = h + 1.15;
        roof.castShadow = !isSoftwareGl;

        const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.1, 0.9), stoneMat);
        chimney.position.set(hw * 0.45, h + 1.1, -hd * 0.35);

        for (const side of [-1, 1]) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1.1, 1.35), windowGlowMat);
          win.position.set(side * (hw - 0.18), h * 0.54, 0);
          sg.add(win);
        }
        sg.add(roof, chimney);
      } else {
        const roof = new THREE.Mesh(new THREE.BoxGeometry(s.width + 0.6, 0.55, s.depth + 0.6), bunkerMat);
        roof.position.y = h + 0.26;
        for (const bx of [-hw * 0.72, 0, hw * 0.72]) {
          const battlement = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.48, 0.38), stoneMat);
          battlement.position.set(bx, h + 0.72, hd - 0.1);
          sg.add(battlement);
        }
        const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 2.6, 6), bunkerMat);
        antenna.position.set(hw * 0.6, h + 1.5, -hd * 0.6);
        sg.add(roof, antenna);
      }

      sg.add(floor, backWall, leftWall, rightWall, frontL, frontR, lintel);
    } else if (s.kind === 'cave') {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(4.4, 2.15, 7, 12, Math.PI), stoneMat);
      arch.position.set(0, 0.6, 2.2);
      const backRock = new THREE.Mesh(new THREE.DodecahedronGeometry(4.9, 1), stoneMat);
      backRock.scale.set(1.2, 0.85, 1.1);
      backRock.position.set(0, 2.1, -3.2);
      const sideL = new THREE.Mesh(new THREE.DodecahedronGeometry(3.3, 1), stoneMat);
      sideL.position.set(-4.2, 1.6, 0);
      const sideR = new THREE.Mesh(new THREE.DodecahedronGeometry(3.3, 1), stoneMat);
      sideR.position.set(4.2, 1.6, 0);
      const roof = new THREE.Mesh(new THREE.DodecahedronGeometry(4.6, 1), stoneMat);
      roof.scale.set(1.3, 0.45, 1.3);
      roof.position.set(0, 4.4, -0.5);
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), lanternMat);
      lantern.position.set(0, 2.8, -0.8);
      sg.add(arch, backRock, sideL, sideR, roof, lantern);
    } else if (s.id === 'ruin_north') {
      for (const [px, pz] of [
        [-2.2, -2.2],
        [2.2, -2.2],
        [-2.2, 2.2],
        [2.2, 2.2],
      ]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.42, 7.5, 0.42), woodMat);
        leg.position.set(px, 3.75, pz);
        leg.castShadow = !isSoftwareGl;
        sg.add(leg);
      }
      const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.35, 5.6), woodMat);
      deck.position.y = 7.4;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(4.3, 2.1, 4), roofMat);
      cap.rotation.y = Math.PI / 4;
      cap.position.y = 9.4;
      sg.add(deck, cap);
    } else {
      for (let i = 0; i < 4; i++) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 4.5 - (i % 2) * 1.1, 1.15), stoneMat);
        pillar.position.set((i % 2 === 0 ? -1 : 1) * 2.4, 2.0, (i < 2 ? -1 : 1) * 2.4);
        sg.add(pillar);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.85, 1.2), stoneMat);
      beam.position.set(0, 4.4, -2.4);
      sg.add(beam);
    }

    sg.updateMatrixWorld(true);
    scene.add(sg);
    structureGroups.push({ group: sg, baseY });
    worldCollidableMeshes.push(sg);
  }

  // Dense Synty POLYGON Faceted 4-Tier Pine Forest + Heavy Outer Corner Evergreens (100% synced with colliders)
  const treeSpecs = getForestTreeSpecs();
  const treeCount = treeSpecs.length;
  const trunkBase = transformedGeo(new THREE.CylinderGeometry(0.2, 0.42, 3.6, 7), 0, 1.8, 0);
  const trunkRoot = transformedGeo(new THREE.ConeGeometry(0.56, 1.15, 6), 0, 0.55, 0);
  const trunkGeo = mergeClean([trunkBase, trunkRoot]);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: barkTex,
    roughness: 0.92,
    metalness: 0.02,
    flatShading: true,
  });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);

  const crownLowGeo = new THREE.ConeGeometry(2.4, 3.7, 7);
  crownLowGeo.translate(0, 4.0, 0);
  const crownMidGeo = new THREE.ConeGeometry(1.88, 3.4, 7);
  crownMidGeo.translate(0, 5.7, 0);
  const crownUpperGeo = new THREE.ConeGeometry(1.38, 2.9, 7);
  crownUpperGeo.translate(0, 7.2, 0);
  const crownTopGeo = new THREE.ConeGeometry(0.86, 2.3, 6);
  crownTopGeo.translate(0, 8.6, 0);
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.02,
    flatShading: true,
  });
  const crownsLow = new THREE.InstancedMesh(crownLowGeo, foliageMat, treeCount);
  const crownsMid = new THREE.InstancedMesh(crownMidGeo, foliageMat, treeCount);
  const crownsUpper = new THREE.InstancedMesh(crownUpperGeo, foliageMat, treeCount);
  const crownsTop = new THREE.InstancedMesh(crownTopGeo, foliageMat, treeCount);

  const shrubCount = Math.min(520, treeCount);
  const shrubGeo = new THREE.DodecahedronGeometry(0.74, 0);
  shrubGeo.scale(1.45, 0.72, 1.45);
  shrubGeo.translate(0, 0.4, 0);
  const shrubs = new THREE.InstancedMesh(shrubGeo, foliageMat, shrubCount);

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let idx = 0; idx < treeSpecs.length; idx++) {
    const tr = treeSpecs[idx];
    const ty = groundHeightAt(tr.x, tr.z);
    dummy.position.set(tr.x, ty - 0.12, tr.z);
    dummy.rotation.set(0, tr.rotY, 0);
    dummy.scale.set(tr.scale, tr.scaleY, tr.scale);
    dummy.updateMatrix();

    trunks.setMatrixAt(idx, dummy.matrix);
    crownsLow.setMatrixAt(idx, dummy.matrix);
    crownsMid.setMatrixAt(idx, dummy.matrix);
    crownsUpper.setMatrixAt(idx, dummy.matrix);
    crownsTop.setMatrixAt(idx, dummy.matrix);

    tint.setRGB(tr.isOuterHeavy ? 0.02 : 0.028, tr.greenTone, 0.025);
    crownsLow.setColorAt(idx, tint);
    crownsMid.setColorAt(idx, tint.clone().multiplyScalar(1.12));
    crownsUpper.setColorAt(idx, tint.clone().multiplyScalar(1.22));
    crownsTop.setColorAt(idx, tint.clone().multiplyScalar(1.32));

    if (idx < shrubCount) {
      const sx = tr.x + Math.cos(idx * 1.7) * 1.9;
      const sz = tr.z + Math.sin(idx * 1.7) * 1.9;
      dummy.position.set(sx, groundHeightAt(sx, sz) - 0.05, sz);
      dummy.scale.setScalar(0.8 + (idx % 5) * 0.16);
      dummy.updateMatrix();
      shrubs.setMatrixAt(idx, dummy.matrix);
      shrubs.setColorAt(idx, tint.clone().multiplyScalar(1.16));
    }
  }
  trunks.count = treeCount;
  crownsLow.count = treeCount;
  crownsMid.count = treeCount;
  crownsUpper.count = treeCount;
  crownsTop.count = treeCount;
  shrubs.count = shrubCount;
  for (const im of [trunks, crownsLow, crownsMid, crownsUpper, crownsTop, shrubs]) {
    im.computeBoundingSphere();
    im.matrixAutoUpdate = false;
  }
  scene.add(trunks, crownsLow, crownsMid, crownsUpper, crownsTop, shrubs);
  // All solid trunk & canopy instanced meshes participate in projectile/ray/FPV blocking
  worldCollidableMeshes.push(trunks, crownsLow, crownsMid, crownsUpper);

  // Deterministic Synty POLYGON Faceted Boulders & Fallen Logs (Core + Heavy Forest + Coastal Shore)
  const coverSpecs = getEnvironmentCoverSpecs();
  const boulderSpecs = coverSpecs.filter((c) => c.kind === 'boulder');
  const logSpecs = coverSpecs.filter((c) => c.kind === 'log');

  const rockGeo = new THREE.DodecahedronGeometry(1.18, 0);
  const rocks = new THREE.InstancedMesh(rockGeo, stoneMat, Math.max(1, boulderSpecs.length));
  boulderSpecs.forEach((b, idx) => {
    const ry = groundHeightAt(b.x, b.z);
    dummy.position.set(b.x, ry + b.scaleY * 0.42, b.z);
    dummy.rotation.set(idx * 0.4, b.rotY, idx * 0.2);
    dummy.scale.set(b.scaleX, b.scaleY, b.scaleZ);
    dummy.updateMatrix();
    rocks.setMatrixAt(idx, dummy.matrix);
  });
  rocks.count = boulderSpecs.length;
  rocks.computeBoundingSphere();
  rocks.matrixAutoUpdate = false;
  scene.add(rocks);
  worldCollidableMeshes.push(rocks);

  const logGeo = new THREE.CylinderGeometry(0.42, 0.52, 4.4, 7);
  logGeo.rotateZ(Math.PI / 2);
  const fallenLogs = new THREE.InstancedMesh(logGeo, trunkMat, Math.max(1, logSpecs.length));
  logSpecs.forEach((l, idx) => {
    const ly = groundHeightAt(l.x, l.z);
    dummy.position.set(l.x, ly + 0.34, l.z);
    dummy.rotation.set(0, l.rotY, 0.04);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    fallenLogs.setMatrixAt(idx, dummy.matrix);
  });
  fallenLogs.count = logSpecs.length;
  fallenLogs.computeBoundingSphere();
  fallenLogs.matrixAutoUpdate = false;
  scene.add(fallenLogs);
  worldCollidableMeshes.push(fallenLogs);

  // Synty POLYGON Military Outpost Props (100% synced with shared OutpostPropSpecs colliders)
  const containerTex = createCorrugatedContainerTexture('#3e523e', maxAnisotropy);
  const containerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: containerTex,
    roughness: 0.72,
    metalness: 0.35,
    flatShading: true,
  });
  const barrierMat = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    roughness: 0.88,
    metalness: 0.06,
    flatShading: true,
  });
  const crateMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: createMilitaryCrateTexture(maxAnisotropy),
    roughness: 0.76,
    metalness: 0.16,
    flatShading: true,
  });
  const sandbagMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: createSandbagTexture(maxAnisotropy),
    roughness: 0.92,
    metalness: 0.02,
    flatShading: true,
  });

  const outpostProps = getOutpostPropSpecs();
  const containerList = outpostProps.filter((p) => p.kind === 'container');
  const barrierList = outpostProps.filter((p) => p.kind === 'barrier');
  const crateList = outpostProps.filter((p) => p.kind === 'crate');
  const sandbagList = outpostProps.filter((p) => p.kind === 'sandbag');

  const containerGeo = new THREE.BoxGeometry(2.5, 2.6, 6.0);
  const containers = new THREE.InstancedMesh(containerGeo, containerMat, Math.max(1, containerList.length));
  containerList.forEach((c, idx) => {
    dummy.position.set(c.x, groundHeightAt(c.x, c.z) + 1.3, c.z);
    dummy.rotation.set(0, c.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    containers.setMatrixAt(idx, dummy.matrix);
    tint.setHex(c.tintAlt ? 0xcbd5e1 : 0xffffff);
    containers.setColorAt(idx, tint);
  });
  containers.count = containerList.length;
  containers.castShadow = !isSoftwareGl;
  containers.receiveShadow = true;
  containers.computeBoundingSphere();
  containers.matrixAutoUpdate = false;
  scene.add(containers);
  worldCollidableMeshes.push(containers);

  const barrierShape = new THREE.Shape();
  barrierShape.moveTo(-0.32, 0);
  barrierShape.lineTo(0.32, 0);
  barrierShape.lineTo(0.18, 0.45);
  barrierShape.lineTo(0.11, 1.05);
  barrierShape.lineTo(-0.11, 1.05);
  barrierShape.lineTo(-0.18, 0.45);
  barrierShape.closePath();
  const barrierGeo = new THREE.ExtrudeGeometry(barrierShape, { depth: 2.8, bevelEnabled: false });
  barrierGeo.translate(0, 0, -1.4);

  const barriers = new THREE.InstancedMesh(barrierGeo, barrierMat, Math.max(1, barrierList.length));
  barrierList.forEach((b, idx) => {
    dummy.position.set(b.x, groundHeightAt(b.x, b.z), b.z);
    dummy.rotation.set(0, b.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    barriers.setMatrixAt(idx, dummy.matrix);
  });
  barriers.count = barrierList.length;
  barriers.castShadow = !isSoftwareGl;
  barriers.receiveShadow = true;
  barriers.computeBoundingSphere();
  barriers.matrixAutoUpdate = false;
  scene.add(barriers);
  worldCollidableMeshes.push(barriers);

  const crateGeo = new THREE.BoxGeometry(1.1, 0.85, 1.1);
  const sandbagGeo = new THREE.BoxGeometry(2.2, 0.72, 0.78);
  const ammoCrates = new THREE.InstancedMesh(crateGeo, crateMat, Math.max(1, crateList.length));
  const sandbagWalls = new THREE.InstancedMesh(sandbagGeo, sandbagMat, Math.max(1, sandbagList.length));
  crateList.forEach((cr, idx) => {
    dummy.position.set(cr.x, groundHeightAt(cr.x, cr.z) + 0.425, cr.z);
    dummy.rotation.set(0, cr.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    ammoCrates.setMatrixAt(idx, dummy.matrix);
  });
  sandbagList.forEach((sb, idx) => {
    dummy.position.set(sb.x, groundHeightAt(sb.x, sb.z) + 0.36, sb.z);
    dummy.rotation.set(0, sb.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    sandbagWalls.setMatrixAt(idx, dummy.matrix);
  });
  ammoCrates.count = crateList.length;
  ammoCrates.computeBoundingSphere();
  ammoCrates.matrixAutoUpdate = false;
  sandbagWalls.count = sandbagList.length;
  sandbagWalls.computeBoundingSphere();
  sandbagWalls.matrixAutoUpdate = false;
  scene.add(ammoCrates, sandbagWalls);
  worldCollidableMeshes.push(ammoCrates, sandbagWalls);

  // Ukraine–Russia Frontline War Dugouts & Fortified Firing Trenches (100% synced with getWarDugoutLocalParts)
  const trenchEarthMat = new THREE.MeshStandardMaterial({
    color: 0x4b3a29,
    roughness: 0.94,
    metalness: 0.02,
    flatShading: true,
  });
  const rustedSteelMat = new THREE.MeshStandardMaterial({
    color: 0x3b4248,
    roughness: 0.65,
    metalness: 0.62,
    flatShading: true,
  });
  const camoNetMat = new THREE.MeshStandardMaterial({
    color: 0x3f5132,
    roughness: 0.9,
    metalness: 0.04,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  for (const dg of WAR_DUGOUTS) {
    const baseY = groundHeightAt(dg.x, dg.z);
    const dGroup = new THREE.Group();
    dGroup.position.set(dg.x, baseY, dg.z);
    dGroup.rotation.y = dg.yaw;

    // 1. Central Bunker Timber-Revetted Walls + Duckboard Floor
    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 4.8), woodMat);
    floorDeck.position.set(0, 0.04, 0);
    floorDeck.receiveShadow = true;

    const backTimber = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.55, 0.48), woodMat);
    backTimber.position.set(0, 1.28, -2.5);
    backTimber.castShadow = !isSoftwareGl;
    backTimber.receiveShadow = true;

    const leftTimber = new THREE.Mesh(new THREE.BoxGeometry(0.48, 2.55, 5.4), woodMat);
    leftTimber.position.set(-3.0, 1.28, 0);
    leftTimber.castShadow = !isSoftwareGl;

    const rightTimber = new THREE.Mesh(new THREE.BoxGeometry(0.48, 2.55, 5.4), woodMat);
    rightTimber.position.set(3.0, 1.28, 0);
    rightTimber.castShadow = !isSoftwareGl;

    const frontWallL = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.55, 0.5), sandbagMat);
    frontWallL.position.set(-2.18, 1.28, 2.5);
    const frontWallR = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.55, 0.5), sandbagMat);
    frontWallR.position.set(2.18, 1.28, 2.5);
    const frontLintel = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.6, 0.52), woodMat);
    frontLintel.position.set(0, 2.25, 2.5);

    // 2. Layered Log + Corrugated Steel + Earth Blast Overhead Roof
    const corrugatedRoof = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.16, 5.6), containerMat);
    corrugatedRoof.position.set(0, 2.56, 0);
    for (let li = -2.4; li <= 2.41; li += 0.6) {
      const roofLog = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 6.8, 6), trunkMat);
      roofLog.rotation.z = Math.PI / 2;
      roofLog.position.set(0, 2.82, li);
      dGroup.add(roofLog);
    }
    const earthCap = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.42, 5.9), trenchEarthMat);
    earthCap.position.set(0, 3.12, 0);
    earthCap.castShadow = !isSoftwareGl;
    earthCap.receiveShadow = true;

    // Camo Netting Canopy over approach + Tactical Radio Antenna
    const camoCanopy = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 3.2), camoNetMat);
    camoCanopy.position.set(0, 2.88, 3.6);
    camoCanopy.rotation.x = -Math.PI / 2 + 0.18;
    const radioMast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 2.5, 6), rustedSteelMat);
    radioMast.position.set(-2.4, 4.4, -2.0);

    // Interior field crate & warm lantern
    const innerCrate = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.75, 0.9), crateMat);
    innerCrate.position.set(1.8, 0.42, -1.6);
    const dugoutLantern = new THREE.Mesh(new THREE.SphereGeometry(0.18, 7, 7), lanternMat);
    dugoutLantern.position.set(0, 2.3, -1.5);

    dGroup.add(
      floorDeck,
      backTimber,
      leftTimber,
      rightTimber,
      frontWallL,
      frontWallR,
      frontLintel,
      corrugatedRoof,
      earthCap,
      camoCanopy,
      radioMast,
      innerCrate,
      dugoutLantern
    );

    // 3. Flanking Revetted Firing Trenches (Left & Right Sandbag Parapets + Rear Timber Retaining Walls + Duckboards)
    for (const side of [-1, 1]) {
      const wingCenterX = side * 5.4;
      const duckboard = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.1, 2.4), woodMat);
      duckboard.position.set(wingCenterX, 0.03, 0.6);
      duckboard.receiveShadow = true;

      // Double-stacked sandbag firing parapet facing front (+Z)
      const sandParapetLow = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.68, 0.76), sandbagMat);
      sandParapetLow.position.set(wingCenterX, 0.34, 2.1);
      const sandParapetTop = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.62, 0.68), sandbagMat);
      sandParapetTop.position.set(wingCenterX, 0.98, 2.1);

      const rearWall = new THREE.Mesh(new THREE.BoxGeometry(4.3, 1.32, 0.5), woodMat);
      rearWall.position.set(wingCenterX, 0.66, -0.9);
      const endTraverse = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.32, 3.5), sandbagMat);
      endTraverse.position.set(side * 7.5, 0.66, 0.6);

      // Czech Steel Anti-Tank Hedgehog in front of trench
      const hhX = side * 4.8;
      const hhZ = 4.6;
      for (const [rx, ry, rz] of [
        [0.65, 0, 0.65],
        [-0.65, 0, 0.65],
        [0.65, 0, -0.65],
      ]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.65, 0.16), rustedSteelMat);
        beam.position.set(hhX, 0.68, hhZ);
        beam.rotation.set(rx, ry, rz);
        dGroup.add(beam);
      }

      dGroup.add(duckboard, sandParapetLow, sandParapetTop, rearWall, endTraverse);
    }

    dGroup.updateMatrixWorld(true);
    scene.add(dGroup);
    worldCollidableMeshes.push(dGroup);
  }

  // Frontline Military Trench Networks across all former lake/river basins (100% synced with getMilitaryTrenchLocalParts)
  for (const tr of MILITARY_TRENCH_LINES) {
    const baseY = groundHeightAt(tr.x, tr.z);
    const tGroup = new THREE.Group();
    tGroup.position.set(tr.x, baseY, tr.z);
    tGroup.rotation.y = tr.yaw;

    // 1. Walkable Wooden Duckboard Corridor Floor
    const trenchFloor = new THREE.Mesh(new THREE.BoxGeometry(tr.length - 0.25, 0.1, 2.15), woodMat);
    trenchFloor.position.set(0, 0.04, 0);
    trenchFloor.receiveShadow = true;

    // 2. Front Double-Tiered Sandbag Parapet (+Z) & Exterior Earth Berm
    const frontBagsLow = new THREE.Mesh(new THREE.BoxGeometry(tr.length, 0.64, 0.68), sandbagMat);
    frontBagsLow.position.set(0, 0.32, 1.45);
    frontBagsLow.receiveShadow = true;
    const frontBagsTop = new THREE.Mesh(new THREE.BoxGeometry(tr.length - 0.35, 0.58, 0.56), sandbagMat);
    frontBagsTop.position.set(0, 0.94, 1.45);
    frontBagsTop.castShadow = !isSoftwareGl;
    const frontBerm = new THREE.Mesh(new THREE.BoxGeometry(tr.length + 0.6, 0.52, 0.9), trenchEarthMat);
    frontBerm.position.set(0, 0.18, 2.05);

    // 3. Rear Timber-Log Revetment Wall (-Z) & Vertical Timber Retaining Stakes
    const rearWall = new THREE.Mesh(new THREE.BoxGeometry(tr.length, 1.32, 0.48), woodMat);
    rearWall.position.set(0, 0.64, -1.45);
    rearWall.castShadow = !isSoftwareGl;
    rearWall.receiveShadow = true;
    const rearBerm = new THREE.Mesh(new THREE.BoxGeometry(tr.length + 0.5, 0.48, 0.8), trenchEarthMat);
    rearBerm.position.set(0, 0.16, -2.0);
    for (let sx = -tr.length * 0.42; sx <= tr.length * 0.42 + 0.01; sx += tr.length * 0.28) {
      const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.48, 5), trunkMat);
      stake.position.set(sx, 0.72, -1.18);
      tGroup.add(stake);
    }

    tGroup.add(trenchFloor, frontBagsLow, frontBagsTop, frontBerm, rearWall, rearBerm);

    // 4. Optional Armored Overhead Splinter Canopy (walkable underneath, solid top for aerial drones)
    if (tr.hasCanopy) {
      const cw = tr.length * 0.46;
      const canopySteel = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.16, 3.3), containerMat);
      canopySteel.position.set(0, 2.48, 0);
      const canopyEarth = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.35, 0.36, 3.45), trenchEarthMat);
      canopyEarth.position.set(0, 2.74, 0);
      canopyEarth.castShadow = !isSoftwareGl;
      const canopyCamo = new THREE.Mesh(new THREE.PlaneGeometry(cw + 1.2, 4.1), camoNetMat);
      canopyCamo.position.set(0, 2.95, 0);
      canopyCamo.rotation.x = -Math.PI / 2;

      for (const px of [-cw * 0.45, cw * 0.45]) {
        for (const pz of [-1.35, 1.35]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 2.46, 5), trunkMat);
          post.position.set(px, 1.22, pz);
          tGroup.add(post);
        }
      }
      const crateProps = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.65, 0.75), crateMat);
      crateProps.position.set(0.8, 0.36, -0.78);
      tGroup.add(canopySteel, canopyEarth, canopyCamo, crateProps);
    }

    tGroup.updateMatrixWorld(true);
    scene.add(tGroup);
    worldCollidableMeshes.push(tGroup);
  }

  // Pre-allocated Burned Graveyard Tree Limbs (hidden until WWIII nuclear blast)
  const graveyardBranchCount = 150;
  const graveyardBranchGeo = new THREE.CylinderGeometry(0.05, 0.16, 2.8, 5);
  graveyardBranchGeo.rotateZ(0.88);
  graveyardBranchGeo.translate(0.95, 2.95, 0);
  const graveyardBranchMat = new THREE.MeshStandardMaterial({
    color: 0x1e1612,
    roughness: 0.96,
    metalness: 0.02,
    flatShading: true,
  });
  const graveyardBranches = new THREE.InstancedMesh(
    graveyardBranchGeo,
    graveyardBranchMat,
    graveyardBranchCount * 2
  );
  graveyardBranches.visible = false;
  let gbIdx = 0;
  for (let i = 0; i < Math.min(treeCount, graveyardBranchCount); i++) {
    trunks.getMatrixAt(i, dummy.matrix);
    dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
    for (let b = 0; b < 2; b++) {
      dummy.rotation.y += b * 2.1 + 0.5;
      dummy.updateMatrix();
      graveyardBranches.setMatrixAt(gbIdx++, dummy.matrix);
    }
  }
  graveyardBranches.count = gbIdx;
  graveyardBranches.computeBoundingSphere();
  graveyardBranches.matrixAutoUpdate = false;
  scene.add(graveyardBranches);

  // Pre-allocated Crushed Building Rubble Slabs (University, EEDIS Lab, Houses, Bunkers, Ruins)
  const rubbleCount = 180;
  const rubbleGeo = new THREE.DodecahedronGeometry(1.15, 0);
  const rubbleMat = new THREE.MeshStandardMaterial({
    color: 0x524c46,
    roughness: 0.94,
    metalness: 0.06,
    flatShading: true,
  });
  const rubbleGroup = new THREE.InstancedMesh(rubbleGeo, rubbleMat, rubbleCount);
  rubbleGroup.visible = false;
  let rIdx = 0;
  for (const s of STRUCTURES) {
    if (s.kind === 'whitebox' || s.kind === 'cave') continue;
    const chunks = s.kind === 'university' ? 76 : 9;
    const spreadW = s.width * 0.48;
    const spreadD = s.depth * 0.48;
    const baseY = s.kind === 'university' ? UNIVERSITY_BASE_Y : groundHeightAt(s.x, s.z);
    for (let c = 0; c < chunks && rIdx < rubbleCount; c++) {
      const rx = s.x + Math.sin(rIdx * 3.7) * spreadW;
      const rz = s.z + Math.cos(rIdx * 5.3) * spreadD;
      dummy.position.set(rx, baseY + 0.35, rz);
      dummy.rotation.set(rIdx * 0.7, rIdx * 1.1, rIdx * 0.45);
      dummy.scale.set(0.95 + (rIdx % 4) * 0.45, 0.32 + (rIdx % 3) * 0.14, 0.85 + (rIdx % 5) * 0.35);
      dummy.updateMatrix();
      rubbleGroup.setMatrixAt(rIdx++, dummy.matrix);
    }
  }
  rubbleGroup.count = rIdx;
  rubbleGroup.computeBoundingSphere();
  rubbleGroup.matrixAutoUpdate = false;
  scene.add(rubbleGroup);

  // Pre-allocated WWIII Crows & Ravens Flock + Reusable Mushroom Cloud Rig
  const crowFlock = createCrowFlockMesh(42);
  scene.add(crowFlock);

  const mushroomRig = createMushroomCloudRig();
  scene.add(mushroomRig.group);

  // 20 Hidden Blackboxes (distributed island-wide; dismissed automatically during WWIII)
  const blackboxMeshes = new Map<number, THREE.Group>();
  for (const box of BLACKBOX_CHALLENGES) {
    const bm = createBlackboxMesh();
    bm.position.set(box.x, groundHeightAt(box.x, box.z), box.z);
    scene.add(bm);
    blackboxMeshes.set(box.id, bm);
  }

  let falloutActive = false;
  const applyWorldFallout = (active: boolean) => {
    if (falloutActive === active) return;
    falloutActive = active;

    // 1. Orange-Red Post-Nuclear Sky, Dusty Ash-Scorched Terrain & Dark Polluted Sea
    skyMat.map = active ? apocalypticSkyTex : skyTex;
    skyMat.needsUpdate = true;
    terrainMat.color.setHex(active ? 0x6b5c4d : 0xffffff);
    oceanMat.color.setHex(active ? 0x2f3b38 : 0x0c7490);
    oceanMat.emissive.setHex(active ? 0x1a1510 : 0x053344);

    // 2. Dusty Ghost-Town University Buildings, Outpost Props & Houses/Rocks/Dugouts
    applyCampusFallout(active);
    woodMat.color.setHex(active ? 0x504942 : 0xffffff);
    roofMat.color.setHex(active ? 0x3a3632 : 0x332821);
    stoneMat.color.setHex(active ? 0x524e49 : 0xffffff);
    bunkerMat.color.setHex(active ? 0x45413d : 0x525a61);
    containerMat.color.setHex(active ? 0x4e4943 : 0xffffff);
    barrierMat.color.setHex(active ? 0x55504a : 0x9ca3af);
    crateMat.color.setHex(active ? 0x524c45 : 0xffffff);
    sandbagMat.color.setHex(active ? 0x5a544d : 0xffffff);
    trenchEarthMat.color.setHex(active ? 0x3d3630 : 0x4b3a29);
    camoNetMat.color.setHex(active ? 0x423d37 : 0x3f5132);
    windowGlowMat.color.setHex(active ? 0x3a3733 : 0xfde68a);
    windowGlowMat.emissive.setHex(active ? 0x000000 : 0xf59e0b);
    windowGlowMat.emissiveIntensity = active ? 0 : 0.75;
    lanternMat.color.setHex(active ? 0x3a3733 : 0xf59e0b);
    lanternMat.emissive.setHex(active ? 0x000000 : 0xf59e0b);
    lanternMat.emissiveIntensity = active ? 0 : 2.0;

    // 3. Burned Graveyard Trees replace living forest canopy & shrubs
    crownsLow.visible = !active;
    crownsMid.visible = !active;
    crownsUpper.visible = !active;
    crownsTop.visible = !active;
    shrubs.visible = !active;
    trunks.count = active ? Math.min(treeCount, 130) : treeCount;
    trunkMat.color.setHex(active ? 0x26221e : 0xffffff);
    graveyardBranches.visible = active;

    // 4. Crush all buildings (Djillali Liabes University, EEDIS Lab, houses, bunkers, watchtowers)
    if (active) {
      universityCampus.scale.set(1, 0.055, 1);
      universityCampus.position.y = UNIVERSITY_BASE_Y + 0.04;
      for (const entry of structureGroups) {
        entry.group.scale.set(1.03, 0.075, 1.03);
        entry.group.position.y = entry.baseY + 0.04;
      }
    } else {
      universityCampus.scale.set(1, 1, 1);
      universityCampus.position.y = UNIVERSITY_BASE_Y;
      for (const entry of structureGroups) {
        entry.group.scale.set(1, 1, 1);
        entry.group.position.y = entry.baseY;
      }
    }
    rubbleGroup.visible = active;

    // 5. Dismiss all 20 Blackboxes & summon circling Crows/Ravens
    for (const bm of blackboxMeshes.values()) {
      bm.visible = !active;
    }
    crowFlock.visible = active;
  };

  return {
    blackboxMeshes,
    worldCollidableMeshes,
    skyDome,
    crowFlock,
    mushroomRig,
    applyWorldFallout,
    updateOceanWaves,
  };
}
