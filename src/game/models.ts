import * as THREE from 'three';
import { getPeekStanceSide, isBlindFireStance, SKINS } from './rules.ts';
import type { CountryCode, Gender, PeekStance, VehicleId, WeaponId } from './types.ts';
import {
  createAircraftLiveryTexture,
  createApocalypticSkyDomeTexture,
  createBarkTexture,
  createCamoTexture,
  createContactShadowTexture,
  createForestGroundTextures,
  createPrinceFlagTexture,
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
  groundHeightAt,
  isInsideUniversityClearZone,
  SPAWN_POINTS,
  STRUCTURES,
  UNIVERSITY_BASE_Y,
  WHITEBOX_POS,
} from './worldLayout.ts';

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

  const uniformMat = new THREE.MeshStandardMaterial({
    map: camoTex,
    roughness: 0.85,
    metalness: 0.04,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: skin.secondaryHex,
    roughness: 0.62,
    metalness: 0.22,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: skin.accentHex,
    roughness: 0.52,
    metalness: 0.28,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x1b1917,
    roughness: 0.78,
    metalness: 0.12,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xd1a384,
    roughness: 0.68,
    metalness: 0.02,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.1,
    metalness: 0.85,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const shoulderW = gender === 'female' ? 0.52 : 0.62;
  const torsoW = gender === 'female' ? 0.4 : 0.48;

  // Articulated Hip-Pivoted Legs (Boots + Tactical Trousers + Knee Pads) for smooth walk cycle
  for (const side of [-1, 1]) {
    const legPivot = new THREE.Group();
    legPivot.name = side < 0 ? 'legL' : 'legR';
    legPivot.position.set(side * 0.13, 0.78, 0);

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.088, 0.72, 12), uniformMat);
    leg.position.set(0, -0.33, 0);
    leg.castShadow = true;

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.26), bootMat);
    boot.position.set(0, -0.70, -0.03);
    boot.castShadow = true;

    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 0.06), vestMat);
    kneePad.position.set(0, -0.30, -0.1);
    legPivot.add(leg, boot, kneePad);
    group.add(legPivot);
  }

  // Torso + Modular Plate Carrier + Mag Pouches + Radio Pack
  const torso = new THREE.Mesh(new THREE.BoxGeometry(torsoW, 0.64, 0.28), uniformMat);
  torso.position.y = 1.12;
  torso.castShadow = true;

  const vest = new THREE.Mesh(new THREE.BoxGeometry(torsoW + 0.07, 0.46, 0.34), vestMat);
  vest.position.y = 1.16;
  vest.castShadow = true;

  for (let p = -1; p <= 1; p++) {
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.07), accentMat);
    pouch.position.set(p * 0.12, 1.05, -0.19);
    group.add(pouch);
  }

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.18), accentMat);
  pack.position.set(0, 1.18, 0.23);
  const radioWhip = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.42, 6), bootMat);
  radioWhip.position.set(-0.12, 1.54, 0.26);

  // Arms + Tactical Gloves + Right-Arm National Flag Patch
  const armGeo = new THREE.CylinderGeometry(0.078, 0.068, 0.56, 12);
  const leftArm = new THREE.Mesh(armGeo, uniformMat);
  leftArm.name = 'armL';
  leftArm.position.set(-shoulderW * 0.54, 1.14, -0.06);
  leftArm.rotation.x = -0.35;
  leftArm.userData.restX = -shoulderW * 0.54;

  const rightArm = new THREE.Mesh(armGeo, uniformMat);
  rightArm.name = 'armR';
  rightArm.position.set(shoulderW * 0.54, 1.14, -0.14);
  rightArm.rotation.x = -0.75;
  rightArm.userData.restX = shoulderW * 0.54;

  const flagTex = getCountryFlagTexture(country);
  const flagPatch = new THREE.Mesh(
    new THREE.PlaneGeometry(0.17, 0.115),
    new THREE.MeshStandardMaterial({ map: flagTex, roughness: 0.45, metalness: 0.05 })
  );
  flagPatch.position.set(shoulderW * 0.54 + 0.084, 1.24, -0.08);
  flagPatch.rotation.y = Math.PI / 2;

  // Head + Ballistic Helmet + NVG Mount + Tactical Visor
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 14), skinMat);
  head.position.y = 1.62;
  head.castShadow = true;
  head.userData.hitZone = 'head';

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.198, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6),
    vestMat
  );
  helmet.position.y = 1.65;
  helmet.userData.hitZone = 'head';

  const nvgMount = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.06), bootMat);
  nvgMount.position.set(0, 1.72, -0.19);
  nvgMount.userData.hitZone = 'head';

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.078, 0.08), visorMat);
  visor.position.set(0, 1.63, -0.15);
  visor.userData.hitZone = 'head';

  group.add(
    torso,
    vest,
    pack,
    radioWhip,
    leftArm,
    rightArm,
    flagPatch,
    head,
    helmet,
    nvgMount,
    visor
  );

  if (gender === 'female') {
    const hair = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.025, 0.28, 10),
      new THREE.MeshStandardMaterial({ color: 0x2c1e16, roughness: 0.85 })
    );
    hair.position.set(0, 1.54, 0.18);
    hair.rotation.x = 0.45;
    group.add(hair);
  }

  // Carried Tactical Carbine Silhouette (Sculpted Extrude + Fluted Barrel + Curved Mag + Optic)
  const gunMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e242b,
    roughness: 0.3,
    metalness: 0.86,
    clearcoat: 0.25,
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
    bevelSegments: 2,
  });
  rifleGeo.rotateY(Math.PI / 2);
  const rifleBody = new THREE.Mesh(rifleGeo, gunMat);
  rifleBody.position.set(0.155, 1.13, -0.44);

  const rifleBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.42, 10), gunMat);
  rifleBarrel.rotation.x = Math.PI / 2;
  rifleBarrel.position.set(0.18, 1.15, -0.92);

  const rifleMag = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.15, 0.06), gunMat);
  rifleMag.position.set(0.18, 1.03, -0.45);
  rifleMag.rotation.x = 0.24;

  const rifleScope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 10), gunMat);
  rifleScope.rotation.x = Math.PI / 2;
  rifleScope.position.set(0.18, 1.2, -0.42);

  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0.18, 1.15, -1.14);

  const rifleRig = new THREE.Group();
  rifleRig.name = 'rifleRig';
  rifleRig.add(rifleBody, rifleBarrel, rifleMag, rifleScope, muzzle);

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
  });
  const brushedSteel = new THREE.MeshPhysicalMaterial({
    color: 0x64748b,
    map: gunmetalMap,
    roughness: 0.22,
    metalness: 0.92,
    anisotropy: 0.65,
  });
  const railSteel = new THREE.MeshStandardMaterial({
    color: 0x262d36,
    bumpMap: railBump,
    bumpScale: 0.012,
    roughness: 0.34,
    metalness: 0.82,
  });
  const polymerBlack = new THREE.MeshStandardMaterial({
    color: 0x161a20,
    roughness: 0.72,
    metalness: 0.12,
  });
  const wood = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: walnutMap,
    roughness: 0.62,
    metalness: 0.04,
  });
  const tan = new THREE.MeshPhysicalMaterial({
    color: 0xc2a46f,
    roughness: 0.52,
    metalness: 0.16,
    clearcoat: 0.15,
  });
  const olive = new THREE.MeshStandardMaterial({
    color: 0x45583c,
    roughness: 0.64,
    metalness: 0.14,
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
  const brass = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.24, metalness: 0.9 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x1d2026, roughness: 0.8, metalness: 0.08 });
  const sleeveMat = new THREE.MeshStandardMaterial({ map: camoTex, roughness: 0.84, metalness: 0.05 });

  // Helper to attach shoulder-anchored curved gloved support & trigger hands cleanly anchored past viewport edges
  const addTacticalHands = (supportZ: number, supportY: number, triggerZ: number, triggerY: number) => {
    const knuckleMat = new THREE.MeshStandardMaterial({ color: 0x262b34, roughness: 0.55, metalness: 0.25 });

    // Right trigger hand & curved arm extending smoothly off-screen bottom-right
    const rPalm = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.036, 6, 10), gloveMat);
    rPalm.rotation.x = 0.28;
    rPalm.position.set(0.012, triggerY - 0.004, triggerZ + 0.008);
    const rKnuckle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.016, 0.042), knuckleMat);
    rKnuckle.position.set(0.01, triggerY + 0.018, triggerZ - 0.01);
    const rArmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.014, triggerY - 0.014, triggerZ + 0.025),
      new THREE.Vector3(0.055, triggerY - 0.075, triggerZ + 0.13),
      new THREE.Vector3(0.115, -0.24, 0.28),
    ]);
    const rArm = new THREE.Mesh(new THREE.TubeGeometry(rArmCurve, 12, 0.036, 10, false), sleeveMat);

    // Left support hand & curved arm extending smoothly off-screen bottom-left
    const lPalm = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.042, 6, 10), gloveMat);
    lPalm.rotation.z = Math.PI / 2;
    lPalm.position.set(-0.008, supportY - 0.018, supportZ);
    const lThumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.032, 5, 8), knuckleMat);
    lThumb.rotation.x = Math.PI / 2 - 0.35;
    lThumb.position.set(-0.032, supportY + 0.006, supportZ - 0.006);
    const lArmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.018, supportY - 0.022, supportZ + 0.025),
      new THREE.Vector3(-0.095, supportY - 0.105, supportZ + 0.17),
      new THREE.Vector3(-0.22, -0.22, 0.16),
    ]);
    const lArm = new THREE.Mesh(new THREE.TubeGeometry(lArmCurve, 14, 0.035, 10, false), sleeveMat);

    g.add(rPalm, rKnuckle, rArm, lPalm, lThumb, lArm);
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
      new THREE.CylinderGeometry(0.026, 0.029, 0.34, 12, 1, false, -Math.PI * 0.45, Math.PI * 0.9),
      darkSteel
    );
    dustCover.rotation.x = Math.PI / 2;
    dustCover.rotation.y = Math.PI;
    dustCover.position.set(0, 0.036, 0.01);

    const boltHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.042, 8), brushedSteel);
    boltHandle.rotation.z = -Math.PI / 2;
    boltHandle.position.set(0.044, 0.022, -0.045);

    const rearLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.018, 0.055), darkSteel);
    rearLeaf.position.set(0, 0.056, -0.155);
    g.add(dustCover, boltHandle, rearLeaf);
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

  const gunmetal = new THREE.MeshPhysicalMaterial({
    color: 0x161b22,
    roughness: 0.3,
    metalness: 0.88,
    clearcoat: 0.25,
  });
  const exhaustDark = new THREE.MeshStandardMaterial({
    color: 0x1f242c,
    roughness: 0.26,
    metalness: 0.9,
  });
  const oliveMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b4935,
    roughness: 0.58,
    metalness: 0.28,
    clearcoat: 0.2,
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

    // SINGLE Central F135 Serrated Nozzle + Burner Cone (F-35 signature!)
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.65, 14), exhaustDark);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, 0.04, 3.15);
    const burnerC = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.6, 14), burnerMat);
    burnerC.rotation.x = Math.PI / 2;
    burnerC.position.set(0, 0.04, 4.15);
    burnerC.name = 'burnerC';

    // Underwing Stealth Pylons & Missiles
    for (const wx of [-2.15, 2.15]) {
      const msl = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.75, 10), gunmetal);
      msl.rotation.x = Math.PI / 2;
      msl.position.set(wx, -0.1, 0.65);
      g.add(msl);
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
  // 3. UH-60 BLACK HAWK (Contoured tapered cabin, multi-pane green cockpit glass,
  //    twin T700 turbines, tall swept tail pylon, tricycle wheeled landing gear,
  //    ESSS stub wings with dual M134 miniguns & Hydra-70 rocket pods)
  // =========================================================================
  if (vehicleId === 'blackhawk') {
    const bhTex = createAircraftLiveryTexture('blackhawk', maxAniso);
    const bhMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: bhTex,
      roughness: 0.56,
      metalness: 0.25,
      clearcoat: 0.15,
    });

    const cabinPts = [
      new THREE.Vector2(0.15, -2.5),
      new THREE.Vector2(0.74, -1.75),
      new THREE.Vector2(0.92, -0.6),
      new THREE.Vector2(0.88, 1.4),
      new THREE.Vector2(0.45, 2.2),
    ];
    const body = new THREE.Mesh(new THREE.LatheGeometry(cabinPts, 10), bhMat);
    body.rotation.x = Math.PI / 2;
    body.scale.set(1.0, 1, 0.86);
    body.castShadow = true;

    const windshield = new THREE.Mesh(new THREE.SphereGeometry(0.72, 16, 12), heliGlassMat);
    windshield.scale.set(0.94, 0.72, 1.3);
    windshield.position.set(0, 0.14, -1.78);

    // Twin T700 Turboshaft Engine Nacelles on roof
    for (const sx of [-0.46, 0.46]) {
      const engine = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 2.1, 12), gunmetal);
      engine.rotation.x = Math.PI / 2;
      engine.position.set(sx, 0.86, -0.1);
      g.add(engine);
    }

    // Tapered Tail Boom + Tall Swept Vertical Fin + Low Horizontal Stabilator
    const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.34, 4.1, 10), bhMat);
    tailBoom.rotation.x = Math.PI / 2;
    tailBoom.position.set(0, 0.26, 3.65);

    const pylonShape = new THREE.Shape();
    pylonShape.moveTo(0, 0);
    pylonShape.lineTo(1.05, 0);
    pylonShape.lineTo(0.85, 1.32);
    pylonShape.lineTo(0.28, 1.32);
    pylonShape.closePath();
    const pylonGeo = new THREE.ExtrudeGeometry(pylonShape, { depth: 0.12, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02 });
    pylonGeo.rotateY(Math.PI / 2);
    const tailFin = new THREE.Mesh(pylonGeo, bhMat);
    tailFin.position.set(-0.06, 0.26, 4.95);
    tailFin.rotation.z = -0.15;

    const hStab = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.08, 0.56), bhMat);
    hStab.position.set(0, 0.22, 5.55);

    // ESSS Stub Wings with Dual M134 Miniguns + 19-tube Hydra-70 Rocket Pods
    const stubWing = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.14, 0.62), bhMat);
    stubWing.position.set(0, 0.2, -0.35);
    for (const sx of [-1.55, 1.55]) {
      const gunPod = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.3, 12), gunmetal);
      gunPod.rotation.x = Math.PI / 2;
      gunPod.position.set(sx * 0.72, -0.02, -0.68);
      const rocketPod = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.15, 12), oliveMat);
      rocketPod.rotation.x = Math.PI / 2;
      rocketPod.position.set(sx, -0.04, -0.58);
      g.add(gunPod, rocketPod);
    }

    // Authentic UH-60 Tricycle Wheeled Landing Gear (angled struts + rubber tires)
    const wheelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.16, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const sx of [-1.05, 1.05]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.85, 8), gunmetal);
      strut.position.set(sx * 0.82, -0.65, -0.95);
      strut.rotation.z = sx > 0 ? -0.38 : 0.38;
      const wheel = new THREE.Mesh(wheelGeo, gunmetal);
      wheel.position.set(sx, -0.96, -0.95);
      g.add(strut, wheel);
    }
    const tailStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.65, 8), gunmetal);
    tailStrut.position.set(0, -0.1, 4.95);
    const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 12), gunmetal);
    tailWheel.rotation.z = Math.PI / 2;
    tailWheel.position.set(0, -0.38, 4.95);

    // 4-Blade Main Rotor + Canted 4-Blade Tail Rotor
    const rotorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.45, 12), gunmetal);
    rotorHub.position.y = 1.24;
    const blades = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.055, 0.28), gunmetal);
    blades.position.y = 1.42;
    blades.name = 'rotor';
    const bladesCross = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.055, 8.2), gunmetal);
    bladesCross.position.y = 1.42;
    bladesCross.name = 'rotorCross';
    const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.45, 0.16), gunmetal);
    tailRotor.position.set(0.24, 1.28, 5.75);
    tailRotor.name = 'tailRotor';

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0, -0.05, -2.55);

    const missileMuzzle = new THREE.Object3D();
    missileMuzzle.name = 'missileMuzzle';
    missileMuzzle.position.set(1.55, -0.05, -1.25);

    g.add(
      body,
      windshield,
      tailBoom,
      tailFin,
      hStab,
      stubWing,
      tailStrut,
      tailWheel,
      rotorHub,
      blades,
      bladesCross,
      tailRotor,
      muzzle,
      missileMuzzle
    );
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
  // 5b. T-90 PANZER MAIN BATTLE TANK (Composite Russian hull, Kontakt-5 ERA,
  //     twin track skirts, 12 roadwheels, rotating turret, 125mm smoothbore cannon,
  //     Shtora-1 red IR dazzler eyes, roof 12.7mm Kord HMG & external fuel drums)
  // =========================================================================
  if (vehicleId === 't90') {
    const armorGreen = new THREE.MeshPhysicalMaterial({
      color: 0x3b4a33,
      roughness: 0.62,
      metalness: 0.36,
      clearcoat: 0.16,
    });
    const darkArmor = new THREE.MeshStandardMaterial({
      color: 0x262f23,
      roughness: 0.56,
      metalness: 0.48,
    });
    const trackRubber = new THREE.MeshStandardMaterial({
      color: 0x15181c,
      roughness: 0.88,
      metalness: 0.18,
    });
    const shtoraRed = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });

    // Lower armored hull tub
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.82, 5.45), armorGreen);
    hull.position.set(0, 0.72, 0.05);
    hull.castShadow = true;

    // Sloped front glacis plate + Kontakt-5 ERA bricks
    const glacis = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.24, 1.55), armorGreen);
    glacis.position.set(0, 0.92, -2.35);
    glacis.rotation.x = 0.42;
    glacis.castShadow = true;
    for (let row = 0; row < 2; row++) {
      for (let col = -3; col <= 3; col++) {
        const era = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.42), darkArmor);
        era.position.set(col * 0.33, 0.96 - row * 0.18, -2.15 - row * 0.48);
        era.rotation.x = 0.42;
        g.add(era);
      }
    }

    // Track sponsons, armored rubber side skirts & 12 steel roadwheels
    const roadWheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.36, 14);
    roadWheelGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.39, 10);
    hubGeo.rotateZ(Math.PI / 2);
    for (const sx of [-1.36, 1.36]) {
      const trackBelt = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.74, 5.75), trackRubber);
      trackBelt.position.set(sx, 0.42, 0.05);
      trackBelt.castShadow = true;
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 5.55), darkArmor);
      skirt.position.set(sx + (sx < 0 ? -0.25 : 0.25), 0.78, 0.05);
      g.add(trackBelt, skirt);

      for (let wi = 0; wi < 6; wi++) {
        const wGroup = new THREE.Group();
        wGroup.name = `wheel${(sx < 0 ? 0 : 6) + wi}`;
        wGroup.position.set(sx, 0.36, -2.1 + wi * 0.84);
        wGroup.add(new THREE.Mesh(roadWheelGeo, gunmetal), new THREE.Mesh(hubGeo, armorGreen));
        g.add(wGroup);
      }
    }

    // Rear external fuel drums + engine deck grille
    for (const sx of [-0.62, 0.62]) {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.95, 12), darkArmor);
      drum.rotation.z = Math.PI / 2;
      drum.position.set(sx, 0.96, 2.86);
      g.add(drum);
    }
    for (const hx of [-0.95, 0.95]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.1), headlightMat);
      lamp.position.set(hx, 1.06, -2.72);
      g.add(lamp);
    }

    // Rotating Armored Turret Pivot (tracks aim yaw)
    const turretPivot = new THREE.Group();
    turretPivot.name = 'turretPivot';
    turretPivot.position.set(0, 1.32, -0.15);

    const turretCore = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.42, 0.68, 8), armorGreen);
    turretCore.castShadow = true;
    // Arrowhead Kontakt-5 turret cheeks
    for (const sx of [-0.72, 0.72]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.56, 0.96), darkArmor);
      cheek.position.set(sx, 0.02, -0.95);
      cheek.rotation.y = sx > 0 ? -0.45 : 0.45;
      turretPivot.add(cheek);

      // Signature T-90 Shtora-1 red IR electro-optical jammer eyes
      const dazzler = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.2), shtoraRed);
      dazzler.position.set(sx * 0.78, 0.08, -1.42);
      turretPivot.add(dazzler);
    }

    // 125mm 2A46M-5 Smoothbore Main Gun + Thermal Sleeve + Bore Evacuator
    const barrelPivot = new THREE.Group();
    barrelPivot.name = 'barrelPivot';
    barrelPivot.position.set(0, 0.04, -1.15);
    const mantlet = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.48), darkArmor);
    const cannonTube = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.098, 4.4, 14), armorGreen);
    cannonTube.rotation.x = Math.PI / 2;
    cannonTube.position.set(0, 0, -2.25);
    cannonTube.castShadow = true;
    const evacuator = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.56, 14), darkArmor);
    evacuator.rotation.x = Math.PI / 2;
    evacuator.position.set(0, 0, -2.45);
    const muzzleTip = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.24, 12), gunmetal);
    muzzleTip.rotation.x = Math.PI / 2;
    muzzleTip.position.set(0, 0, -4.45);

    const muzzle = new THREE.Object3D();
    muzzle.name = 'muzzle';
    muzzle.position.set(0.32, 0.05, -0.45);

    const missileMuzzle = new THREE.Object3D();
    missileMuzzle.name = 'missileMuzzle';
    missileMuzzle.position.set(0, 0, -4.65);

    barrelPivot.add(mantlet, cannonTube, evacuator, muzzleTip, muzzle, missileMuzzle);

    // Commander Cupola + Roof 12.7mm Kord HMG
    const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.28, 12), darkArmor);
    cupola.position.set(0.45, 0.46, 0.25);
    const kordBody = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.72), gunmetal);
    kordBody.position.set(0.45, 0.74, -0.02);
    const kordBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.85, 8), gunmetal);
    kordBarrel.rotation.x = Math.PI / 2;
    kordBarrel.position.set(0.45, 0.74, -0.75);

    turretPivot.add(turretCore, barrelPivot, cupola, kordBody, kordBarrel);
    g.add(turretPivot, getShadowDisc(3.8));
    return g;
  }

  // =========================================================================
  // 5c. RUSSIAN NUCLEAR WEAPON HANDLER (MZKT-79221 8x8 TEL Launcher Truck
  //     carrying RS-24 Topol-M Strategic Nuclear ICBM inside hydraulic cradle)
  // =========================================================================
  if (vehicleId === 'nuclear_truck') {
    const telGreen = new THREE.MeshPhysicalMaterial({
      color: 0x354531,
      roughness: 0.64,
      metalness: 0.3,
      clearcoat: 0.14,
    });
    const chassisSteel = new THREE.MeshStandardMaterial({
      color: 0x1c2128,
      roughness: 0.52,
      metalness: 0.7,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x121417,
      roughness: 0.9,
      metalness: 0.1,
    });
    const icbmWhite = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      roughness: 0.34,
      metalness: 0.32,
      clearcoat: 0.35,
    });
    const redHazard = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
    const amberBeacon = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

    // Heavy 9.2m 8x8 TEL Frame Chassis
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.58, 9.2), chassisSteel);
    frame.position.set(0, 1.02, 0.1);
    frame.castShadow = true;

    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.78, 0.48, 0.45), chassisSteel);
    frontBumper.position.set(0, 0.98, -4.65);

    // Split Twin Forward Armored Driver/Commander Cabs flanking front engine bay
    for (const sx of [-0.9, 0.9]) {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.55, 2.35), telGreen);
      cab.position.set(sx, 2.02, -3.35);
      cab.castShadow = true;
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.62, 0.12), heliGlassMat);
      glass.position.set(sx, 2.25, -4.52);
      g.add(cab, glass);
    }
    const centerHood = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.15, 2.2), telGreen);
    centerHood.position.set(0, 1.82, -3.3);
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.18, 10), amberBeacon);
    beacon.position.set(-0.9, 2.88, -3.65);

    // Heavy Rear Engine Cooling Compartment + 4 Hydraulic Outrigger Jacks
    const engineDeck = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.15, 2.45), telGreen);
    engineDeck.position.set(0, 1.84, 3.25);
    engineDeck.castShadow = true;
    for (const jz of [-1.2, 4.1]) {
      for (const sx of [-1.36, 1.36]) {
        const jack = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.05, 8), chassisSteel);
        jack.position.set(sx, 0.65, jz);
        g.add(jack);
      }
    }

    // 8 Giant Off-Road Tires (Front 4 steerable in steerFL / steerFR!)
    const bigTireGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.5, 16);
    bigTireGeo.rotateZ(Math.PI / 2);
    const bigHubGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.54, 12);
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

    // Dorsal Hydraulic Missile Cradle carrying massive Nuclear ICBM
    const cradle = new THREE.Group();
    cradle.name = 'missileCradle';
    cradle.position.set(0, 2.15, 3.7);

    const launcherTube = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 6.2, 16), telGreen);
    launcherTube.rotation.x = Math.PI / 2;
    launcherTube.position.set(0, 0.25, -3.2);
    launcherTube.castShadow = true;

    const icbmBody = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 2.2, 16), icbmWhite);
    icbmBody.rotation.x = Math.PI / 2;
    icbmBody.position.set(0, 0.25, -6.95);
    icbmBody.name = 'icbmWarheadVisual';

    const hazardBand = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.24, 16), redHazard);
    hazardBand.rotation.x = Math.PI / 2;
    hazardBand.position.set(0, 0.25, -7.45);
    hazardBand.name = 'icbmHazardBand';

    const icbmNose = new THREE.Mesh(new THREE.ConeGeometry(0.46, 1.55, 16), chassisSteel);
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

    g.add(frame, frontBumper, centerHood, beacon, engineDeck, cradle, muzzle, missileMuzzle, getShadowDisc(5.6));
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

export function createWhiteboxSanctuaryMesh(maxAnisotropy = 4): {
  group: THREE.Group;
  flagMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  const baseY = groundHeightAt(WHITEBOX_POS.x, WHITEBOX_POS.z);
  group.position.set(WHITEBOX_POS.x, baseY, WHITEBOX_POS.z);

  const udlTex = createUniversityTexturePack(maxAnisotropy);
  const deskWood = new THREE.MeshStandardMaterial({ color: 0xc28e54, roughness: 0.62, metalness: 0.05 });
  const frameSteel = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.25 });
  const laptopChassis = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.16,
    metalness: 0.24,
    clearcoat: 0.7,
  });
  const keyboardMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.15 });
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: udlTex.laptopScreenMap,
    emissive: 0x38bdf8,
    emissiveMap: udlTex.laptopScreenMap,
    emissiveIntensity: 0.95,
    roughness: 0.18,
  });
  const gold = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.75,
    roughness: 0.22,
    metalness: 0.25,
  });
  const platinum = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.24, metalness: 0.25 });

  // Two-tier EEDIS Research Workstation Desk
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

  // Ergonomic Lab Chair pushed slightly left so player approaches cleanly from front
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.46), keyboardMat);
  seat.position.set(-0.32, 0.48, 0.72);
  const backRest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.06), keyboardMat);
  backRest.position.set(-0.32, 0.76, 0.92);
  const chairStem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 8), frameSteel);
  chairStem.position.set(-0.32, 0.24, 0.72);

  // Gleaming Whitebox Laptop sitting centered atop the EEDIS Desk
  const laptopGroup = new THREE.Group();
  laptopGroup.position.set(0, 0.82, 0.08);
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.028, 0.4), laptopChassis);
  const keysDeck = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.008, 0.22), keyboardMat);
  keysDeck.position.set(0, 0.016, -0.04);
  const trackpad = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.006, 0.1), platinum);
  trackpad.position.set(0, 0.016, 0.12);

  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.014, -0.19);
  lidPivot.rotation.x = -0.32;
  const lidBack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.38, 0.022), laptopChassis);
  lidBack.position.set(0, 0.19, 0);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.32), screenMat);
  screen.position.set(0, 0.19, 0.014);
  const goldTrim = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.022, 0.032), gold);
  goldTrim.position.set(0, 0.005, 0);
  lidPivot.add(lidBack, screen, goldTrim);
  laptopGroup.add(base, keysDeck, trackpad, lidPivot);

  // Floating Golden Decryption Ring above Whitebox Laptop
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.035, 10, 28), gold);
  ringMesh.position.set(0, 1.56, 0.06);

  // Victory Flagpole mounted right behind EEDIS East exterior corner so banner rises visibly above campus roof
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 16.5, 12), platinum);
  pole.position.set(1.6, 8.25, -2.1);
  pole.castShadow = true;

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), gold);
  finial.position.set(1.6, 16.6, -2.1);

  const flagTex = createPrinceFlagTexture();
  const flagMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.0, 2.0),
    new THREE.MeshStandardMaterial({
      map: flagTex,
      side: THREE.DoubleSide,
      roughness: 0.45,
      metalness: 0.12,
    })
  );
  flagMesh.position.set(3.6, 2.4, -2.1);

  group.add(
    deskTop,
    upperShelf,
    seat,
    backRest,
    chairStem,
    laptopGroup,
    ringMesh,
    pole,
    finial,
    flagMesh
  );
  return { group, flagMesh, ringMesh };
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
    color: 0x8f887b,
    roughness: 0.9,
    metalness: 0.05,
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
    { mat: breezeMat, normalColor: 0xffffff, falloutColor: 0x58534d },
    { mat: courtyardTileMat, normalColor: 0xffffff, falloutColor: 0x524e48 },
    { mat: labFloorMat, normalColor: 0xffffff, falloutColor: 0x4d4944 },
    { mat: roadMat, normalColor: 0xffffff, falloutColor: 0x44403c },
    { mat: curbMat, normalColor: 0xffffff, falloutColor: 0x504b45 },
    { mat: sidewalkMat, normalColor: 0xb7b0a2, falloutColor: 0x4b4742 },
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
    { mat: roofConcreteMat, normalColor: 0x8f887b, falloutColor: 0x46423d },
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
  // 1. CAMPUS APRON, BOULEVARD ABOU BAKR ESSEDIK & RUE HAYANE IBN QAIS
  // =========================================================================
  addBox(72, 0.06, 46, 48, -0.02, -35, sidewalkMat, false, true);
  // North Boulevard Abou Bakr Essedik (x: 14..82, z: -56..-50)
  addBox(68, 0.05, 6.2, 48, 0.015, -53, roadMat, false, true);
  // East Rue Hayane Ibn Qais (x: 76..82, z: -56..-16)
  addBox(6.2, 0.05, 40, 79, 0.015, -36, roadMat, false, true);
  // West Access Lane beside PAIISE Café
  addBox(5.0, 0.05, 34, 15.8, 0.015, -33, roadMat, false, true);

  // Red & White Painted Algerian Curbs along Boulevard & East Street
  addBox(64, 0.16, 0.32, 46, 0.08, -49.85, curbMat);
  addBox(64, 0.16, 0.32, 46, 0.08, -56.15, curbMat);
  addBox(0.32, 0.16, 36, 75.85, 0.08, -32, curbMat);

  // Perimeter Fence (z = -57) with 3 wide open gates matching colliders
  const fenceSegments: Array<[number, number]> = [
    [14, 23.5],
    [28.5, 41.5],
    [48.5, 63.0],
    [69.0, 82.0],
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

  // Whitewashed Boulevard Trees + Pink-Blooming Ornamental Tree (from unnamed__8)
  const whiteTrunkMat = new THREE.MeshStandardMaterial({ color: 0xedeae4, roughness: 0.88 });
  const upperBarkMat = new THREE.MeshStandardMaterial({ color: 0x4e3726, roughness: 0.9 });
  const greenLeafMat = new THREE.MeshStandardMaterial({ color: 0x3b7a36, roughness: 0.84 });
  const pinkBlossomMat = new THREE.MeshStandardMaterial({ color: 0xd9468f, roughness: 0.78 });
  campusMaterials.push(
    { mat: whiteTrunkMat, normalColor: 0xedeae4, falloutColor: 0x46423d },
    { mat: upperBarkMat, normalColor: 0x4e3726, falloutColor: 0x26221f },
    { mat: greenLeafMat, normalColor: 0x3b7a36, falloutColor: 0x454039 },
    { mat: pinkBlossomMat, normalColor: 0xd9468f, falloutColor: 0x48433e }
  );
  const boulevardTreeCoords: Array<[number, number, boolean]> = [
    [22, -49.2, false],
    [31, -49.2, false],
    [56, -49.2, true], // Pink flowering boulevard tree right outside Informatics/EEDIS!
    [71, -49.2, false],
    [75.0, -42.0, true],
    [75.0, -26.0, false],
  ];
  for (const [tx, tz, isPink] of boulevardTreeCoords) {
    const baseTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.4, 8), whiteTrunkMat);
    baseTrunk.position.set(tx, 0.7, tz);
    const topTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.3, 8), upperBarkMat);
    topTrunk.position.set(tx, 2.0, tz);
    const canopy = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.75, 1),
      isPink ? pinkBlossomMat : greenLeafMat
    );
    canopy.scale.set(1.15, 0.85, 1.15);
    canopy.position.set(tx, 3.6, tz);
    campusFoliageMeshes.push(canopy);
    campus.add(baseTrunk, topTrunk, canopy);
  }

  // =========================================================================
  // 2. DÉPARTEMENT D'INFORMATIQUE (x: [34, 54], z: [-45, -31], h = 5.6)
  // =========================================================================
  addBox(20, 0.08, 14, 44, 0.04, -38, courtyardTileMat, false, true);
  // Roof parapet slab + crisp dark roof trim
  addBox(20.4, 0.35, 14.4, 44, 5.55, -38, ochreMat, !isSoftwareGl, true);
  addBox(20.55, 0.14, 14.55, 44, 5.75, -38, darkMetalMat, false, true);

  // North Wall (split around 3.6m portico doorway [43.2..46.8])
  addBox(9.2, 5.6, 0.45, 38.6, 2.8, -45.0, ochreMat, !isSoftwareGl, true);
  addBox(7.2, 5.6, 0.45, 50.4, 2.8, -45.0, ochreMat, !isSoftwareGl, true);
  addBox(3.6, 2.2, 0.45, 45.0, 4.5, -45.0, ochreMat, false, true);

  // South Wall (split around doorway [42.5..46.0])
  addBox(8.5, 5.6, 0.45, 38.25, 2.8, -31.0, ochreMat, !isSoftwareGl, true);
  addBox(8.0, 5.6, 0.45, 50.0, 2.8, -31.0, ochreMat, !isSoftwareGl, true);
  addBox(3.5, 2.2, 0.45, 44.25, 4.5, -31.0, ochreMat, false, true);

  // West Wall (doorway [-40..-36.5]) & East Wall (doorway [-40..-36.5])
  addBox(0.45, 5.6, 5.0, 34.22, 2.8, -42.5, ochreMat, !isSoftwareGl, true);
  addBox(0.45, 5.6, 5.5, 34.22, 2.8, -33.75, ochreMat, !isSoftwareGl, true);
  addBox(0.45, 2.2, 3.5, 34.22, 4.5, -38.25, ochreMat, false, true);

  addBox(0.45, 5.6, 5.0, 53.78, 2.8, -42.5, ochreMat, !isSoftwareGl, true);
  addBox(0.45, 5.6, 5.5, 53.78, 2.8, -33.75, ochreMat, !isSoftwareGl, true);
  addBox(0.45, 2.2, 3.5, 53.78, 4.5, -38.25, ochreMat, false, true);

  // Covered Skybridge Walkway linking CS Dept <-> EEDIS Lab (x: 53.8..57.2, z: -40.5..-36)
  addBox(3.6, 0.25, 4.6, 55.5, 3.45, -38.25, roofConcreteMat, false, true);
  addBox(3.6, 0.06, 4.2, 55.5, 0.03, -38.25, courtyardTileMat, false, true);

  // North Facade Windows (Upper multi-pane windows + low basement slit windows) & Split AC Unit
  for (const wx of [35.9, 38.7, 41.3, 49.0, 52.1]) {
    addBox(2.15, 1.35, 0.12, wx, 3.0, -45.26, darkMetalMat);
    addBox(1.95, 1.15, 0.15, wx, 3.0, -45.27, windowGlassMat);
  }
  for (const bx of [36.0, 39.2]) {
    addBox(2.3, 0.45, 0.12, bx, 0.85, -45.26, darkMetalMat);
    addBox(2.1, 0.32, 0.15, bx, 0.85, -45.27, windowGlassMat);
  }
  // External split AC condenser unit left of stairs
  addBox(0.75, 0.55, 0.34, 37.3, 3.25, -45.4, labWallMat);

  // Signboard: قسم الإعلام الآلي (North Upper Facade Left)
  const signInformaticsMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.signInformaticsMap,
    roughness: 0.38,
  });
  campusMaterials.push({ mat: signInformaticsMat, normalColor: 0xffffff, falloutColor: 0x55504a });
  const signInformatics = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 1.35),
    signInformaticsMat
  );
  signInformatics.position.set(38.0, 4.55, -45.26);
  signInformatics.rotation.y = Math.PI;
  campus.add(signInformatics);

  // Grand White Marble Portico Steps + Blue Fascia Canopy + Iconic Royal Blue Column
  for (let s = 0; s < 5; s++) {
    const stepW = 8.0 - s * 0.22;
    const stepD = 3.2 - s * 0.54;
    addBox(stepW, 0.14, stepD, 45.0, 0.07 + s * 0.14, -46.6 + s * 0.27, marbleMat, false, true);
  }
  // Portico Canopy + Royal Blue Edge Fascia
  addBox(6.8, 0.38, 3.4, 45.0, 4.35, -46.7, creamMat, !isSoftwareGl, true);
  addBox(6.95, 0.16, 3.55, 45.0, 4.46, -46.7, royalBlueMat);
  // Iconic Royal-Blue Cylindrical Column at x=45, z=-47.6
  const bluePillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 3.65, 16), royalBlueMat);
  bluePillar.position.set(45.0, 2.52, -47.6);
  bluePillar.castShadow = !isSoftwareGl;
  campus.add(bluePillar);
  // Royal Blue Sloped Tubular Handrails flanking the marble stairs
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
  // 3. WEST PAVILION — PAIISE CAFÉ (x: [19, 31], z: [-44, -27], h = 4.6)
  // =========================================================================
  addBox(12, 0.08, 17, 25, 0.04, -35.5, courtyardTileMat, false, true);
  addBox(12.4, 0.35, 17.4, 25, 4.55, -35.5, creamMat, !isSoftwareGl, true);
  addBox(12.55, 0.14, 17.55, 25, 4.74, -35.5, darkMetalMat, false, true);
  addBox(12, 4.6, 0.45, 25, 2.3, -44.0, creamMat, !isSoftwareGl, true);
  addBox(4.2, 4.6, 0.45, 21.1, 2.3, -27.0, creamMat);
  addBox(4.2, 4.6, 0.45, 28.9, 2.3, -27.0, creamMat);
  addBox(3.6, 1.6, 0.45, 25.0, 3.8, -27.0, creamMat);
  // West wall doorway [-38..-34.5]
  addBox(0.45, 4.6, 6.0, 19.22, 2.3, -41.0, creamMat);
  addBox(0.45, 4.6, 7.5, 19.22, 2.3, -30.75, creamMat);
  addBox(0.45, 1.6, 3.5, 19.22, 3.8, -36.25, creamMat);
  // East wall doorway [-37.5..-34]
  addBox(0.45, 4.6, 6.5, 30.78, 2.3, -40.75, creamMat);
  addBox(0.45, 4.6, 7.0, 30.78, 2.3, -30.5, creamMat);
  addBox(0.45, 1.6, 3.5, 30.78, 3.8, -35.75, creamMat);

  // PAIISE Café Corner Sign + Café Counter & Glass Windows
  const paiiseSignMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.signPaiiseMap, roughness: 0.6 });
  campusMaterials.push({ mat: paiiseSignMat, normalColor: 0xffffff, falloutColor: 0x534e48 });
  const paiiseSign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 1.85),
    paiiseSignMat
  );
  paiiseSign.position.set(29.0, 2.75, -44.26);
  paiiseSign.rotation.y = Math.PI;
  campus.add(paiiseSign);
  for (const wz of [-41.2, -31.0]) {
    addBox(0.12, 1.9, 3.8, 31.04, 2.3, wz, darkMetalMat);
    addBox(0.14, 1.7, 3.6, 31.05, 2.3, wz, windowGlassMat);
  }
  // Café Espresso Counter inside PAIISE
  addBox(1.1, 1.05, 4.2, 21.8, 0.52, -40.6, woodDeskMat);

  // =========================================================================
  // 4. LANDSCAPED COURTYARD & 2-STORY SOUTH CLASSROOM WING
  // =========================================================================
  // Tiled Courtyard Plaza + Lush Lawn Strips
  addBox(24, 0.04, 13, 44, 0.02, -24.5, courtyardTileMat, false, true);
  addBox(9.2, 0.14, 6.2, 37.5, 0.07, -23.5, greenLawnMat, false, true);
  addBox(9.2, 0.14, 6.2, 49.5, 0.07, -23.5, greenLawnMat, false, true);

  // Moucharabieh Perforated Breeze-Block Partition along West Courtyard
  addBox(0.32, 3.4, 8.5, 31.3, 1.7, -22.5, breezeMat, !isSoftwareGl, true);

  // Wrought-Iron Courtyard Benches + Painted Tire Planters + White Arched Garden Trellises (unnamed__3)
  for (const [bx, bz] of [
    [35.2, -26.8],
    [40.4, -26.8],
    [47.5, -20.2],
  ]) {
    addBox(1.85, 0.1, 0.56, bx, 0.45, bz, darkMetalMat);
    addBox(1.85, 0.48, 0.08, bx, 0.72, bz - 0.25, darkMetalMat);
    addBox(0.1, 0.45, 0.5, bx - 0.8, 0.22, bz, darkMetalMat);
    addBox(0.1, 0.45, 0.5, bx + 0.8, 0.22, bz, darkMetalMat);
  }
  const archMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.48, metalness: 0.2 });
  campusMaterials.push({ mat: archMat, normalColor: 0xe2e8f0, falloutColor: 0x4f4b46 });
  for (const ax of [34.5, 38.0, 41.5]) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.055, 8, 18, Math.PI), archMat);
    arch.position.set(ax, 2.35, -23.5);
    arch.rotation.y = Math.PI / 2;
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.35, 6), archMat);
    postL.position.set(ax, 1.18, -25.05);
    const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.35, 6), archMat);
    postR.position.set(ax, 1.18, -21.95);
    campus.add(arch, postL, postR);
  }
  // Tire Planters & Purple Café Pots
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.86 });
  const potMat = new THREE.MeshStandardMaterial({ color: 0x9d4edd, roughness: 0.6 });
  campusMaterials.push(
    { mat: tireMat, normalColor: 0x1e293b, falloutColor: 0x2a2725 },
    { mat: potMat, normalColor: 0x9d4edd, falloutColor: 0x4b4642 }
  );
  for (const [px, pz, isPot] of [
    [35.8, -22.2, false],
    [48.2, -24.4, false],
    [31.8, -43.5, true],
    [31.8, -30.2, true],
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

  // 2-Story South Classroom Wing Backdrop (x: [20, 48], z: [-18, -14], h = 6.8)
  addBox(12.0, 6.8, 3.6, 26.0, 3.4, -16.0, creamMat, !isSoftwareGl, true);
  addBox(12.0, 6.8, 3.6, 42.0, 3.4, -16.0, creamMat, !isSoftwareGl, true);
  addBox(4.0, 3.4, 3.6, 34.0, 5.1, -16.0, creamMat, !isSoftwareGl, true);
  for (const wx of [22.5, 26.5, 29.5, 38.5, 42.0, 45.5]) {
    addBox(2.2, 1.35, 0.12, wx, 2.0, -17.85, windowGlassMat);
    addBox(2.2, 1.35, 0.12, wx, 4.9, -17.85, windowGlassMat);
  }

  // =========================================================================
  // 5. LABORATOIRE DE RECHERCHE EEDIS (x: [57, 74], z: [-45, -31], h = 4.9)
  // =========================================================================
  addBox(17, 0.08, 14, 65.5, 0.04, -38, labFloorMat, false, true);
  addBox(17.4, 0.35, 14.4, 65.5, 4.85, -38, roofConcreteMat, !isSoftwareGl, true);
  addBox(17.55, 0.14, 14.55, 65.5, 5.05, -38, darkMetalMat, false, true);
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

  // South Wall (doorway [63.5..67.5] opening to Radial Fan Amphitheater)
  addBox(6.5, 4.9, 0.45, 60.25, 2.45, -31.0, labWallMat, !isSoftwareGl, true);
  addBox(6.5, 4.9, 0.45, 70.75, 2.45, -31.0, labWallMat, !isSoftwareGl, true);
  addBox(4.0, 1.7, 0.45, 65.5, 4.05, -31.0, labWallMat);

  // West Wall (bridge doorway [-40..-36.5]) & East Wall (solid facing Rue Hayane Ibn Qais)
  addBox(0.45, 4.9, 5.0, 57.22, 2.45, -42.5, labWallMat, !isSoftwareGl, true);
  addBox(0.45, 4.9, 5.5, 57.22, 2.45, -33.75, labWallMat, !isSoftwareGl, true);
  addBox(0.45, 1.7, 3.5, 57.22, 4.05, -38.25, labWallMat);
  addBox(0.45, 4.9, 14.0, 73.78, 2.45, -38.0, labWallMat, !isSoftwareGl, true);

  // Exterior EEDIS Laboratory Signboard on North Wall
  const signEedisMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.signEedisMap, roughness: 0.35 });
  campusMaterials.push({ mat: signEedisMat, normalColor: 0xffffff, falloutColor: 0x55504a });
  const signEedis = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.25),
    signEedisMat
  );
  signEedis.position.set(70.5, 3.9, -45.26);
  signEedis.rotation.y = Math.PI;
  campus.add(signEedis);

  // High Blue-Framed Ribbon Clerestory Windows (signature look from unnamed__6)
  for (const rz of [-41.8, -34.2]) {
    addBox(0.52, 0.92, 4.6, 73.78, 3.95, rz, royalBlueMat);
    addBox(0.56, 0.74, 4.4, 73.78, 3.95, rz, clerestoryMat);
  }
  addBox(4.8, 0.92, 0.52, 70.4, 3.95, -45.0, royalBlueMat);
  addBox(4.6, 0.74, 0.56, 70.4, 3.95, -45.0, clerestoryMat);

  // Interior 3-Panel Blue-Framed Whiteboard + Wooden Lectern (North-West EEDIS wall)
  const whiteboardMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.whiteboardMap, roughness: 0.25 });
  campusMaterials.push({ mat: whiteboardMat, normalColor: 0xffffff, falloutColor: 0x524e48 });
  const whiteboard = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 1.55),
    whiteboardMat
  );
  whiteboard.position.set(60.4, 2.15, -44.72);
  campus.add(whiteboard);
  addBox(1.1, 0.85, 0.65, 60.4, 0.42, -43.4, woodDeskMat);

  // Rows of 2-Tier Wooden Computer Desks with Monitors & PCs inside EEDIS Lab (wide central aisles preserved)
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
  // 6. RADIAL FAN AMPHITHEATER SOUTH OF EEDIS LAB (x: [57, 74], z: [-30.5, -16])
  // =========================================================================
  const fanRibAngles = [-0.52, -0.35, -0.17, 0, 0.17, 0.35, 0.52];
  for (const ang of fanRibAngles) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.2, 11.2), roofConcreteMat);
    const cx = 65.5 + Math.sin(ang) * 7.2;
    const cz = -29.2 + Math.cos(ang) * 6.5;
    rib.position.set(cx, 1.1, cz);
    rib.rotation.y = ang;
    rib.rotation.x = 0.08;
    campus.add(rib);
  }
  addBox(14.0, 0.45, 4.2, 65.5, 0.22, -28.0, courtyardTileMat, false, true);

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

  // Daylight Atmospheric Sky Dome (swaps seamlessly to apocalyptic orange-red on WWIII detonation)
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(330, 28, 18),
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

  // PBR Normal-Mapped Forest Terrain extending seamlessly into horizon fog
  const terrainGeo = new THREE.PlaneGeometry(560, 560, isSoftwareGl ? 76 : 120, isSoftwareGl ? 76 : 120);
  terrainGeo.rotateX(-Math.PI / 2);
  const pos = terrainGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    pos.setY(i, groundHeightAt(vx, vz));
  }
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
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

  // Shared Structure Materials
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: woodMap,
    normalMap: isSoftwareGl ? null : woodNormal,
    roughness: 0.82,
    metalness: 0.05,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x332821, roughness: 0.88, metalness: 0.08 });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: stoneMap,
    normalMap: isSoftwareGl ? null : stoneNormal,
    roughness: 0.86,
    metalness: 0.08,
  });
  const bunkerMat = new THREE.MeshStandardMaterial({
    color: 0x525a61,
    normalMap: isSoftwareGl ? null : stoneNormal,
    roughness: 0.8,
    metalness: 0.14,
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
        const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 2.6, 6), bunkerMat);
        antenna.position.set(hw * 0.6, h + 1.5, -hd * 0.6);
        sg.add(roof, antenna);
      }

      sg.add(floor, backWall, leftWall, rightWall, frontL, frontR, lintel);
    } else if (s.kind === 'cave') {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(4.4, 2.15, 10, 16, Math.PI), stoneMat);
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
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), lanternMat);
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

    scene.add(sg);
    structureGroups.push({ group: sg, baseY });
    worldCollidableMeshes.push(sg);
  }

  // Dense Multi-Tier Pine Forest
  const treeCount = 440;
  const trunkGeo = new THREE.CylinderGeometry(0.21, 0.4, 3.6, 8);
  trunkGeo.translate(0, 1.8, 0);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: barkTex,
    roughness: 0.92,
    metalness: 0.02,
  });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);

  const crownLowGeo = new THREE.ConeGeometry(2.35, 3.9, 9);
  crownLowGeo.translate(0, 4.2, 0);
  const crownMidGeo = new THREE.ConeGeometry(1.8, 3.5, 9);
  crownMidGeo.translate(0, 6.0, 0);
  const crownTopGeo = new THREE.ConeGeometry(1.18, 2.9, 9);
  crownTopGeo.translate(0, 7.8, 0);
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, metalness: 0.02 });
  const crownsLow = new THREE.InstancedMesh(crownLowGeo, foliageMat, treeCount);
  const crownsMid = new THREE.InstancedMesh(crownMidGeo, foliageMat, treeCount);
  const crownsTop = new THREE.InstancedMesh(crownTopGeo, foliageMat, treeCount);

  const shrubCount = 280;
  const shrubGeo = new THREE.DodecahedronGeometry(0.74, 0);
  shrubGeo.scale(1.45, 0.72, 1.45);
  shrubGeo.translate(0, 0.4, 0);
  const shrubs = new THREE.InstancedMesh(shrubGeo, foliageMat, shrubCount);

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  let placed = 0;
  let attempt = 0;
  while (placed < treeCount && attempt < 2600) {
    attempt++;
    const angle = attempt * 2.39996;
    const radius = 9 + ((attempt * 17.3) % 146);
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;

    let blocked = isInsideUniversityClearZone(tx, tz, 2.5);
    if (!blocked) {
      for (const sp of SPAWN_POINTS) {
        if (Math.hypot(tx - sp.x, tz - sp.z) < 6.5) {
          blocked = true;
          break;
        }
      }
    }
    if (!blocked) {
      for (const s of STRUCTURES) {
        if (s.kind === 'university' || s.kind === 'whitebox') continue;
        if (Math.hypot(tx - s.x, tz - s.z) < 10.5) {
          blocked = true;
          break;
        }
      }
    }
    if (!blocked) {
      for (const b of BLACKBOX_CHALLENGES) {
        if (Math.hypot(tx - b.x, tz - b.z) < 3.4) {
          blocked = true;
          break;
        }
      }
    }
    if (blocked) continue;

    const ty = groundHeightAt(tx, tz);
    const s = 0.85 + ((attempt * 31) % 38) / 100;
    dummy.position.set(tx, ty - 0.12, tz);
    dummy.rotation.set(0, (attempt * 1.17) % (Math.PI * 2), 0);
    dummy.scale.set(s, s * (0.95 + (attempt % 5) * 0.06), s);
    dummy.updateMatrix();

    trunks.setMatrixAt(placed, dummy.matrix);
    crownsLow.setMatrixAt(placed, dummy.matrix);
    crownsMid.setMatrixAt(placed, dummy.matrix);
    crownsTop.setMatrixAt(placed, dummy.matrix);

    const gVal = 0.095 + ((attempt * 17) % 55) / 1000;
    tint.setRGB(0.028, gVal, 0.026);
    crownsLow.setColorAt(placed, tint);
    crownsMid.setColorAt(placed, tint.clone().multiplyScalar(1.14));
    crownsTop.setColorAt(placed, tint.clone().multiplyScalar(1.26));

    if (placed < shrubCount) {
      const sx = tx + Math.cos(attempt) * 1.9;
      const sz = tz + Math.sin(attempt) * 1.9;
      dummy.position.set(sx, groundHeightAt(sx, sz) - 0.05, sz);
      dummy.scale.setScalar(0.8 + (placed % 5) * 0.16);
      dummy.updateMatrix();
      shrubs.setMatrixAt(placed, dummy.matrix);
      shrubs.setColorAt(placed, tint.clone().multiplyScalar(1.16));
    }
    placed++;
  }
  trunks.count = placed;
  crownsLow.count = placed;
  crownsMid.count = placed;
  crownsTop.count = placed;
  shrubs.count = Math.min(placed, shrubCount);
  trunks.computeBoundingSphere();
  crownsLow.computeBoundingSphere();
  crownsMid.computeBoundingSphere();
  crownsTop.computeBoundingSphere();
  shrubs.computeBoundingSphere();
  scene.add(trunks, crownsLow, crownsMid, crownsTop, shrubs);
  worldCollidableMeshes.push(trunks);

  // Deterministic Tactical Cover Boulders & Fallen Logs
  const coverSpecs = getEnvironmentCoverSpecs();
  const boulderSpecs = coverSpecs.filter((c) => c.kind === 'boulder');
  const logSpecs = coverSpecs.filter((c) => c.kind === 'log');

  const rockGeo = new THREE.DodecahedronGeometry(1.18, 1);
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
  scene.add(rocks);
  worldCollidableMeshes.push(rocks);

  const logGeo = new THREE.CylinderGeometry(0.42, 0.52, 4.4, 8);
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
  scene.add(fallenLogs);
  worldCollidableMeshes.push(fallenLogs);

  // Pre-allocated Burned Graveyard Tree Limbs (hidden until WWIII nuclear blast)
  const graveyardBranchCount = 150;
  const graveyardBranchGeo = new THREE.CylinderGeometry(0.05, 0.16, 2.8, 5);
  graveyardBranchGeo.rotateZ(0.88);
  graveyardBranchGeo.translate(0.95, 2.95, 0);
  const graveyardBranchMat = new THREE.MeshStandardMaterial({
    color: 0x1e1612,
    roughness: 0.96,
    metalness: 0.02,
  });
  const graveyardBranches = new THREE.InstancedMesh(
    graveyardBranchGeo,
    graveyardBranchMat,
    graveyardBranchCount * 2
  );
  graveyardBranches.visible = false;
  let gbIdx = 0;
  for (let i = 0; i < Math.min(placed, graveyardBranchCount); i++) {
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
  scene.add(graveyardBranches);

  // Pre-allocated Crushed Building Rubble Slabs (University, EEDIS Lab, Houses, Bunkers, Ruins)
  const rubbleCount = 180;
  const rubbleGeo = new THREE.DodecahedronGeometry(1.15, 0);
  const rubbleMat = new THREE.MeshStandardMaterial({
    color: 0x524c46,
    roughness: 0.94,
    metalness: 0.06,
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
  scene.add(rubbleGroup);

  // Pre-allocated WWIII Crows & Ravens Flock + Reusable Mushroom Cloud Rig
  const crowFlock = createCrowFlockMesh(42);
  scene.add(crowFlock);

  const mushroomRig = createMushroomCloudRig();
  scene.add(mushroomRig.group);

  // 20 Hidden Blackboxes (dismissed automatically during WWIII)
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

    // 1. Orange-Red Post-Nuclear Sky & Dusty Ash-Scorched Terrain
    skyMat.map = active ? apocalypticSkyTex : skyTex;
    skyMat.needsUpdate = true;
    terrainMat.color.setHex(active ? 0x5c5045 : 0xffffff);

    // 2. Dusty Ghost-Town University Buildings, Roads, Curbs, Signs, Windows & Courtyard + Houses/Rocks
    applyCampusFallout(active);
    woodMat.color.setHex(active ? 0x504942 : 0xffffff);
    roofMat.color.setHex(active ? 0x3a3632 : 0x332821);
    stoneMat.color.setHex(active ? 0x524e49 : 0xffffff);
    bunkerMat.color.setHex(active ? 0x45413d : 0x525a61);
    windowGlowMat.color.setHex(active ? 0x3a3733 : 0xfde68a);
    windowGlowMat.emissive.setHex(active ? 0x000000 : 0xf59e0b);
    windowGlowMat.emissiveIntensity = active ? 0 : 0.75;
    lanternMat.color.setHex(active ? 0x3a3733 : 0xf59e0b);
    lanternMat.emissive.setHex(active ? 0x000000 : 0xf59e0b);
    lanternMat.emissiveIntensity = active ? 0 : 2.0;

    // 3. Burned Graveyard Trees replace living forest canopy & shrubs
    crownsLow.visible = !active;
    crownsMid.visible = !active;
    crownsTop.visible = !active;
    shrubs.visible = !active;
    trunks.count = active ? Math.min(placed, 130) : placed;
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
  };
}
