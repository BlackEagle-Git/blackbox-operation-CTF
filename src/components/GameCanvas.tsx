import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  animateCrowFlock,
  animateMushroomCloudRig,
  animateOperativeWalk,
  animateRobotDogMesh,
  buildForestWorld,
  createCruiseMissileMesh,
  createEvilEyeProjectileMesh,
  createFragGrenadeProjectileMesh,
  createFrozenCrystalShell,
  createLandmineMesh,
  createNameplateSprite,
  createNuclearMissileMesh,
  createOperativeMesh,
  createPotatoProjectileMesh,
  createRobotDogMesh,
  createSmokeGrenadeProjectileMesh,
  createVehicleMesh,
  createWeaponViewModel,
  createWhiteboxSanctuaryMesh,
} from '../game/models.ts';
import {
  AA_HOMING_SPEED,
  AA_HOMING_TURN_RATE_RAD,
  AA_PROXIMITY_FUZE_RADIUS,
  acquireAaTarget,
  ARMOR_MAX,
  canEatPotatoHeal,
  canUseBlindFireCornerCamera,
  canVehicleAerialRoll,
  canVehicleDeployFlares,
  canVehicleIndependentTurret,
  canWeaponBlindFirePeek,
  CHINA_ROBOT_DOG_DURATION_MS,
  CHINA_ROBOT_DOG_FIRE_RATE_MS,
  CHINA_ROBOT_DOG_MAX_HP,
  computeSu30BombReleaseVelocity,
  computeVehicleCrushDamage,
  COUNTRY_SPECIAL_COOLDOWN_MS,
  createInitialPeekState,
  doesEntityTriggerMine,
  EVIL_EYES_COOLDOWN_MS,
  EVIL_EYES_RANGE,
  EVIL_EYES_SPEED,
  FLARE_COOLDOWN_MS,
  FLARE_DURATION_MS,
  getCountryWeapons,
  getDefaultWeaponForCountry,
  getPeekStanceSide,
  getScopeZoomSpec,
  getVehicleChaseCameraOffset,
  getWeaponBallistics,
  getWeaponInitialAmmo,
  getWeaponInitialReserve,
  getWeaponMaxReserve,
  isAerialVehicle,
  isBlindFireStance,
  isBomberVehicle,
  isGrenadeThrowable,
  isHomingAaWeapon,
  isMineArmed,
  isOperativeLoud,
  isSniperWeapon,
  isThirdPersonVehicle,
  isWeaponAllowedForCountry,
  MINE_BLAST_RADIUS,
  normalizePeekStance,
  PEEK_DOUBLE_TAP_WINDOW_MS,
  POTATO_EAT_COOLDOWN_MS,
  sanitizePeekStanceForWeapon,
  stepAaHomingVelocity,
  stepPeekStateOnTap,
  SU30_BOMB_GRAVITY,
  UK_FPV_MAX_DURATION_MS,
  UK_FPV_SPEED,
  USA_UAV_RADIUS,
  VEHICLES,
  WEAPON_ORDER,
  WEAPONS,
  WWIII_NUKE_FLIGHT_MS,
} from '../game/rules.ts';
import { stepRemoteRobotDog } from '../game/serverlessArena.ts';
import { BLACKBOX_CHALLENGES } from '../game/cipherChallenges.ts';
import {
  getRubbleColliders,
  getStructureColliders,
  groundHeightAt,
  resolveEntityWorldCollision3D,
  resolvePlayerWorldCollision,
  SEA_LEVEL_Y,
  WHITEBOX_POS,
  WORLD_AIRSPACE_RADIUS,
  WORLD_MAX_LAND_RADIUS,
} from '../game/worldLayout.ts';
import { soundEngine, type RemoteVehicleSource } from '../game/audio.ts';
import {
  createInitialVehicleState,
  stepVehiclePhysics,
  type VehiclePhysicsState,
} from '../game/vehiclePhysics.ts';
import type {
  BlackboxChallengePublic,
  CountryCode,
  ExplosionStyle,
  GamePhase,
  Gender,
  NetworkCompanion,
  NetworkFpvDrone,
  NetworkMine,
  NetworkPickup,
  NetworkPlayer,
  PeekStance,
  VehicleAmmoVisualStyle,
  VehicleId,
  WeaponId,
  WwiiiState,
} from '../game/types.ts';

export type RemoteVisualEvent =
  | {
      kind: 'fire';
      playerId: string;
      weaponId: WeaponId;
      vehicleId: VehicleId;
      ammoVisualStyle?: VehicleAmmoVisualStyle;
      fromDog?: boolean;
      isSecondary?: boolean;
      isBomb?: boolean;
      projectileSpeed?: number;
      homingTargetId?: string;
      ox: number;
      oy: number;
      oz: number;
      dx: number;
      dy: number;
      dz: number;
    }
  | {
      kind: 'flares_deployed';
      playerId: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      flaresUntil: number;
    }
  | {
      kind: 'explosion';
      x: number;
      y: number;
      z: number;
      radius: number;
      style?: ExplosionStyle;
    }
  | {
      kind: 'evil_eyes_cast';
      casterId: string;
      casterGender?: Gender;
      ox: number;
      oy: number;
      oz: number;
      dx: number;
      dy: number;
      dz: number;
    }
  | {
      kind: 'player_frozen';
      targetId: string;
      casterId: string;
      frozenUntil: number;
    }
  | {
      kind: 'supply_collected';
      supplyType: NetworkPickup['type'];
      refillAll?: boolean;
    }
  | {
      kind: 'f35_airstrike';
      callerId: string;
      tx: number;
      ty: number;
      tz: number;
      approachYaw: number;
    }
  | {
      kind: 'cruise_missile_strike';
      callerId: string;
      tx: number;
      ty: number;
      tz: number;
    }
  | {
      kind: 'dog_started';
      dog: NetworkCompanion;
    }
  | {
      kind: 'dog_ended';
      reason: string;
    }
  | {
      kind: 'fpv_started';
      drone: NetworkFpvDrone;
    }
  | {
      kind: 'fpv_ended';
      reason: string;
    }
  | {
      kind: 'nuclear_launched';
      launcherId: string;
      originX: number;
      originY: number;
      originZ: number;
      impactX: number;
      impactY: number;
      impactZ: number;
      launchAt: number;
      impactAt: number;
    }
  | {
      kind: 'nuclear_detonated';
      impactX: number;
      impactY: number;
      impactZ: number;
      detonatedAt: number;
    }
  | {
      kind: 'wwiii_reset';
    };

export interface HudLiveSnapshot {
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  ammo: number;
  reserve: number;
  magSize: number;
  reloading: boolean;
  weaponId: WeaponId;
  vehicleId: VehicleId;
  country: CountryCode;
  stamina: number;
  speed: number;
  airspeed: number;
  altitude: number;
  throttlePct: number;
  afterburner: boolean;
  missileAmmo: number;
  missileMax: number;
  missileReloadPct: number;
  x: number;
  z: number;
  yaw: number;
  turretYaw: number;
  nearbyBlackbox: BlackboxChallengePublic | null;
  nearWhitebox: boolean;
  hitmarkerAt: number;
  adsZoom: boolean;
  scopeZoomStep: number;
  scopeMagLabel: string;
  scopeRangeMeters: number | null;
  holdingBreath: boolean;
  crouched: boolean;
  flashlightOn: boolean;
  isStealthed: boolean;
  frozenSec: number;
  evilEyeCooldownSec: number;
  specialCooldownSec: number;
  incomingEvilEye: boolean;
  tacMode: 'none' | 'usa_uav' | 'russia_sat' | 'admin_nuke_sat';
  satX: number;
  satZ: number;
  satZoom: number;
  fpvActive: boolean;
  fpvRemainingSec: number;
  fpvSpeed: number;
  fpvAltitude: number;
  companionActive: boolean;
  companionHp: number;
  companionMaxHp: number;
  companionSec: number;
  dogActive: boolean;
  dogHp: number;
  dogMaxHp: number;
  dogSec: number;
  dyingActive: boolean;
  peekMode: PeekStance;
  weaponCamActive: boolean;
  flareReadySec: number;
  flaresActive: boolean;
  aaLockTargetName: string | null;
  aaMissileIncoming: boolean;
  fps: number;
}

export interface TouchInputState {
  moveX: number;
  moveY: number;
  lookDx: number;
  lookDy: number;
  firing: boolean;
  secondaryFirePressed?: boolean;
  flarePressed?: boolean;
  jumpPressed: boolean;
  interactPressed: boolean;
  adsTogglePressed?: boolean;
  eatPotatoPressed?: boolean;
  cycleScopePressed?: boolean;
  crouchTogglePressed?: boolean;
  flashlightTogglePressed?: boolean;
  evilEyesPressed?: boolean;
  specialPressed?: boolean;
  tacTargetClick?: { clientX: number; clientY: number } | null;
  tacCancelPressed?: boolean;
  satPanX?: number;
  satPanY?: number;
  satStepX?: number;
  satStepZ?: number;
  satZoomDelta?: number;
  satResetPressed?: boolean;
  fpvDetonatePressed?: boolean;
  fpvAbortPressed?: boolean;
  dogRecallPressed?: boolean;
}

interface GameCanvasProps {
  phase: GamePhase;
  respawning?: boolean;
  localPlayerId: string | null;
  localVehicleId: VehicleId;
  localWeaponId: WeaponId;
  localCountry?: CountryCode;
  localGender?: Gender;
  remotePlayersRef: React.MutableRefObject<NetworkPlayer[]>;
  minesRef: React.MutableRefObject<NetworkMine[]>;
  pickupsRef: React.MutableRefObject<NetworkPickup[]>;
  companionsRef: React.MutableRefObject<NetworkCompanion[]>;
  fpvDronesRef: React.MutableRefObject<NetworkFpvDrone[]>;
  netEventsRef: React.MutableRefObject<RemoteVisualEvent[]>;
  matchWinnerActive: boolean;
  modalOpen: boolean;
  touchInputRef: React.MutableRefObject<TouchInputState>;
  pendingSpawnRef: React.MutableRefObject<{ x: number; y: number; z: number; yaw: number; isRespawn?: boolean } | null>;
  onHudUpdate: (snap: HudLiveSnapshot) => void;
  onWeaponChange: (w: WeaponId) => void;
  onInteractBlackbox: (box: BlackboxChallengePublic) => void;
  onInteractWhitebox: () => void;
  onSendMove: (
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    weaponId: WeaponId,
    crouched: boolean,
    peekMode: PeekStance,
    isLoud: boolean,
    vx: number,
    vy: number,
    vz: number,
    bankRoll: number,
    turretYaw?: number
  ) => void;
  onSendFire: (payload: {
    weaponId: WeaponId;
    ammoVisualStyle?: VehicleAmmoVisualStyle;
    fromDog?: boolean;
    isSecondary?: boolean;
    isBomb?: boolean;
    projectileSpeed?: number;
    homingTargetId?: string;
    ox: number;
    oy: number;
    oz: number;
    dx: number;
    dy: number;
    dz: number;
    hitPlayerId?: string;
  }) => void;
  onDeployFlares?: (flaresUntil: number) => void;
  onEatPotato?: () => void;
  onSendFireHit: (
    weaponId: WeaponId,
    hitPlayerId: string,
    isSecondary?: boolean,
    hitCompanionId?: string,
    fromDog?: boolean,
    isHeadshot?: boolean
  ) => void;
  onSendExplosion: (
    x: number,
    y: number,
    z: number,
    radius: number,
    weaponId: WeaponId,
    isSecondary?: boolean,
    style?: ExplosionStyle
  ) => void;
  onPlaceMine: (x: number, z: number) => void;
  onDetonateMine: (
    mineId: string,
    x: number,
    y: number,
    z: number,
    destroyedByWeapon?: boolean
  ) => void;
  onCastEvilEyes: (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) => void;
  onSendEvilEyesHit: (targetId: string) => void;
  onCallUsaAirstrike: (tx: number, tz: number) => void;
  onCallRussiaCruiseMissile: (tx: number, tz: number) => void;
  onSummonChinaDog: () => void;
  onMoveChinaDog: (
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    moving: boolean
  ) => void;
  onFireChinaDog: (payload: {
    ox: number;
    oy: number;
    oz: number;
    dx: number;
    dy: number;
    dz: number;
    hitPlayerId?: string;
  }) => void;
  onEndChinaDog: () => void;
  onLaunchUkFpv: () => void;
  onMoveUkFpv: (x: number, y: number, z: number, yaw: number, pitch: number) => void;
  onDetonateUkFpv: (x: number, y: number, z: number, aborted?: boolean) => void;
  onCollectSupply: (pickupId: string) => void;
  onPauseRequest: () => void;
  wwiiiState?: WwiiiState;
  onLaunchNukeTarget?: (tx: number, tz: number) => void;
  onSendVehicleRam?: (targetPlayerId: string, speed: number, alignment: number) => void;
}

// Reusable scratch math objects outside animation loop (Zero-GC)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _centerNdc = new THREE.Vector2(0, 0);
const _raycaster = new THREE.Raycaster();
const _dummy = new THREE.Object3D();
const _colorTmp = new THREE.Color();
const _shellSpawnPos = new THREE.Vector3();
const _hitPoint = new THREE.Vector3();
const _rangeTargets: THREE.Object3D[] = [];
const SUN_SHADOW_HALF = 66;
const SUN_SHADOW_MAP_RES = 1536;
const SUN_SHADOW_TEXEL = (SUN_SHADOW_HALF * 2) / SUN_SHADOW_MAP_RES;
const SUN_OFFSET_X = 55;
const SUN_OFFSET_Y = 78;
const SUN_OFFSET_Z = -62;

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  color: number;
}

interface BrassShell {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  life: number;
}

interface ActiveProjectile {
  mesh: THREE.Object3D;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  life: number;
  weaponId: WeaponId;
  splashRadius: number;
  isLocalOwned: boolean;
  isMissile?: boolean;
  isBomb?: boolean;
  isGrenade?: boolean;
  isSecondary?: boolean;
  fromDog?: boolean;
  homingTargetId?: string;
  homingDecoyed?: boolean;
  explosionStyle?: ExplosionStyle;
}

interface ActiveExplosion {
  poolIdx: number;
  lightIdx: number;
  group: THREE.Group;
  core: THREE.Mesh;
  fireball: THREE.Mesh;
  ring: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  fireballMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  baseCoreR: number;
  baseFbR: number;
  baseRingR: number;
  peakLightIntensity: number;
  life: number;
  maxLife: number;
  radius: number;
}

interface EvilEyeOrb {
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  distTraveled: number;
  casterId: string;
  isLocalOwned: boolean;
}

export function GameCanvas(props: GameCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // 1. Software WebGL detection
    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const initW = container.clientWidth || window.innerWidth;
    const initH = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.setPixelRatio(isSoftwareGl ? 0.75 : Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(initW, initH);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const fogColor = new THREE.Color(0x9ab8cf);
    scene.background = fogColor;
    scene.fog = new THREE.FogExp2(0x9ab8cf, 0.0032);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(72, initW / initH, 0.1, 780);
    camera.rotation.order = 'YXZ';

    // Weapon-mounted corner camera (USA & Russia exclusive PiP feed during blind-fire)
    const weaponCam = new THREE.PerspectiveCamera(62, 1, 0.08, 240);
    weaponCam.rotation.order = 'YXZ';

    // Crisp POLYGON Outdoor Lighting Rig (Warm Sun Key + Sky Fill + Cool Rim, player-centered texel-snapped shadows)
    const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.62);
    sunLight.position.set(SUN_OFFSET_X, SUN_OFFSET_Y, SUN_OFFSET_Z);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(
      isSoftwareGl ? 512 : SUN_SHADOW_MAP_RES,
      isSoftwareGl ? 512 : SUN_SHADOW_MAP_RES
    );
    sunLight.shadow.camera.left = -SUN_SHADOW_HALF;
    sunLight.shadow.camera.right = SUN_SHADOW_HALF;
    sunLight.shadow.camera.top = SUN_SHADOW_HALF;
    sunLight.shadow.camera.bottom = -SUN_SHADOW_HALF;
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 215;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);
    scene.add(sunLight.target);
    let lastSunSnapX = NaN;
    let lastSunSnapZ = NaN;

    const hemi = new THREE.HemisphereLight(0xaad5f7, 0x2c3b24, 0.68);
    scene.add(hemi);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.36);
    rimLight.position.set(-70, 50, 80);
    scene.add(rimLight);

    const renderScene = (renderWeaponCam = false) => {
      renderer.render(scene, camera);

      if (renderWeaponCam && lastW > 0 && lastH > 0) {
        const feedEl = document.getElementById('weapon-corner-cam-feed');
        const canvasRect = renderer.domElement.getBoundingClientRect();
        let pipLeft = canvasRect.width - 16 - (canvasRect.width < 640 ? 144 : 188);
        let pipTop = 84;
        let pipW = canvasRect.width < 640 ? 144 : 188;
        let pipH = pipW;
        if (feedEl && canvasRect.width > 0 && canvasRect.height > 0) {
          const fr = feedEl.getBoundingClientRect();
          if (fr.width > 12 && fr.height > 12) {
            pipLeft = fr.left - canvasRect.left;
            pipTop = fr.top - canvasRect.top;
            pipW = fr.width;
            pipH = fr.height;
          }
        }
        const vx = Math.max(0, Math.round(pipLeft));
        const vy = Math.max(0, Math.round(canvasRect.height - (pipTop + pipH)));
        const vw = Math.max(2, Math.round(pipW));
        const vh = Math.max(2, Math.round(pipH));

        const prevVmVis = currentWeaponVm ? currentWeaponVm.visible : false;
        if (currentWeaponVm) currentWeaponVm.visible = false;
        weaponCam.aspect = vw / vh;
        weaponCam.updateProjectionMatrix();

        const prevAutoClear = renderer.autoClear;
        const prevRenderTarget = renderer.getRenderTarget();
        renderer.setRenderTarget(null);
        renderer.autoClear = false;
        renderer.setScissorTest(true);
        renderer.setViewport(vx, vy, vw, vh);
        renderer.setScissor(vx, vy, vw, vh);
        renderer.clearDepth();
        renderer.render(scene, weaponCam);
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, lastW, lastH);
        renderer.autoClear = prevAutoClear;
        renderer.setRenderTarget(prevRenderTarget);
        if (currentWeaponVm) currentWeaponVm.visible = prevVmVis;
      }
    };

    // Build Upgraded World + Landmarks + Collidable Meshes for Real Ballistics
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const {
      worldCollidableMeshes,
      skyDome,
      crowFlock,
      mushroomRig,
      applyWorldFallout,
      updateOceanWaves,
    } = buildForestWorld(scene, maxAniso, isSoftwareGl);
    const whiteboxGroup = createWhiteboxSanctuaryMesh(maxAniso);
    scene.add(whiteboxGroup);
    worldCollidableMeshes.push(whiteboxGroup);

    const colliders = getStructureColliders();
    const rubbleColliders = getRubbleColliders();
    const getActiveColliders = () => (propsRef.current.wwiiiState?.active ? rubbleColliders : colliders);

    // Pre-allocated Nuclear ICBM Mesh & Flight/Camera State (Zero-GC)
    const nukeFlightMesh = createNuclearMissileMesh();
    nukeFlightMesh.visible = false;
    scene.add(nukeFlightMesh);
    const nukeFlightState = {
      active: false,
      launcherId: '',
      ox: 0,
      oy: 4,
      oz: 0,
      tx: 0,
      ty: 0,
      tz: 0,
      launchAt: 0,
      impactAt: 0,
    };
    const nukeCamPos = new THREE.Vector3();
    let snapNukeCamera = true;
    const lastRamAtMap = new Map<string, number>();
    let lastCrowSoundAt = 0;

    // Dynamic Muzzle Flash PointLight + Multi-Fin Star Flash Mesh
    const muzzleLight = new THREE.PointLight(0xffb84d, 0, 22, 2);
    scene.add(muzzleLight);
    let muzzleFlashUntil = 0;

    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });
    const muzzleFlashMesh = new THREE.Group();
    const starA = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), flashMat);
    starA.scale.set(0.65, 0.65, 2.2);
    const starB = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), flashMat);
    starB.scale.set(2.1, 0.45, 0.55);
    const starC = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), flashMat);
    starC.scale.set(0.45, 2.1, 0.55);
    muzzleFlashMesh.add(starA, starB, starC);
    muzzleFlashMesh.visible = false;
    scene.add(muzzleFlashMesh);

    // First-person Viewmodel Pivot & Tactical Helmet Flashlight
    const viewModelPivot = new THREE.Group();
    camera.add(viewModelPivot);

    const flashlight = new THREE.SpotLight(0xfff1d6, 0, 52, Math.PI / 5.2, 0.55, 1.35);
    flashlight.position.set(0.14, -0.08, -0.1);
    const flashlightTarget = new THREE.Object3D();
    flashlightTarget.position.set(0, -0.15, -18);
    camera.add(flashlight);
    camera.add(flashlightTarget);
    flashlight.target = flashlightTarget;

    scene.add(camera);

    let currentWeaponVmId: WeaponId | null = null;
    let currentWeaponVmCountry: CountryCode | null = null;
    let currentWeaponVm: THREE.Group | null = null;
    const ensureViewModel = (wId: WeaponId, vId: VehicleId, hideForScope: boolean, country: CountryCode = 'usa') => {
      if (isThirdPersonVehicle(vId)) {
        if (currentWeaponVm) currentWeaponVm.visible = false;
        return;
      }
      if (currentWeaponVmId !== wId || currentWeaponVmCountry !== country) {
        if (currentWeaponVm) viewModelPivot.remove(currentWeaponVm);
        currentWeaponVm = createWeaponViewModel(wId, country);
        viewModelPivot.add(currentWeaponVm);
        currentWeaponVmId = wId;
        currentWeaponVmCountry = country;
      }
      if (currentWeaponVm) currentWeaponVm.visible = !hideForScope;
    };

    // Third-Person Local Vehicle Mesh (shown for ALL Admin vehicles!)
    let activeLocalVehicleId: VehicleId = 'none';
    let localVehicleGroup: THREE.Group | null = null;
    let snapChaseCamera = true;
    const chaseCamPos = new THREE.Vector3(0, 18, 26);

    const ensureLocalVehicleMesh = (vId: VehicleId, show: boolean) => {
      if (!show || !isThirdPersonVehicle(vId)) {
        if (localVehicleGroup) localVehicleGroup.visible = false;
        if (activeLocalVehicleId !== 'none') {
          activeLocalVehicleId = 'none';
          snapChaseCamera = true;
        }
        return;
      }
      if (activeLocalVehicleId !== vId || !localVehicleGroup) {
        if (localVehicleGroup) scene.remove(localVehicleGroup);
        localVehicleGroup = createVehicleMesh(vId);
        scene.add(localVehicleGroup);
        activeLocalVehicleId = vId;
        snapChaseCamera = true;
      }
      localVehicleGroup.visible = true;
    };

    // Third-Person Remote PLA 3D Robot Dog Mesh (China Special)
    let localDogGroup: THREE.Group | null = null;
    let snapDogCamera = true;
    const dogCamPos = new THREE.Vector3(0, 3, 18);
    const ensureLocalDogMesh = (show: boolean) => {
      if (!show) {
        if (localDogGroup) localDogGroup.visible = false;
        return;
      }
      if (!localDogGroup) {
        localDogGroup = createRobotDogMesh();
        scene.add(localDogGroup);
        snapDogCamera = true;
      }
      localDogGroup.visible = true;
    };

    // Pooled Particle Ring Buffer (Zero-GC InstancedMesh with per-instance colors)
    const PARTICLE_CAP = 420;
    const particleGeo = new THREE.DodecahedronGeometry(0.16, 0);
    const particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const particleInstanced = new THREE.InstancedMesh(particleGeo, particleMat, PARTICLE_CAP);
    particleInstanced.frustumCulled = false;
    scene.add(particleInstanced);
    const particles: Particle[] = Array.from({ length: PARTICLE_CAP }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1,
      scale: 0,
      color: 0xf59e0b,
    }));
    let particleCursor = 0;

    function spawnParticles(
      x: number,
      y: number,
      z: number,
      count: number,
      speed: number,
      colorHex: number,
      baseScale = 1,
      lifeScale = 1
    ) {
      for (let i = 0; i < count; i++) {
        const p = particles[particleCursor];
        particleCursor = (particleCursor + 1) % PARTICLE_CAP;
        p.active = true;
        p.x = x;
        p.y = y;
        p.z = z;
        p.vx = (Math.random() - 0.5) * speed;
        p.vy = Math.random() * speed * 0.85 + 1.4;
        p.vz = (Math.random() - 0.5) * speed;
        p.life = 0;
        p.maxLife = (0.28 + Math.random() * 0.38) * lifeScale;
        p.scale = baseScale * (0.65 + Math.random() * 0.9);
        p.color = colorHex;
      }
    }

    // Pre-allocated Zero-Lag Multi-Stage Explosion Pool + Permanent PointLights (zero shader recompilation mid-combat)
    const EXPLOSION_POOL_SIZE = 8;
    const EXPLOSION_LIGHT_COUNT = 2;
    const expCoreGeo = new THREE.SphereGeometry(1, 14, 10);
    const expFireballGeo = new THREE.DodecahedronGeometry(1, 1);
    const expRingGeo = new THREE.TorusGeometry(1, 0.08, 8, 28);
    const explosionLights = Array.from({ length: EXPLOSION_LIGHT_COUNT }, () => {
      const l = new THREE.PointLight(0xff9e2c, 0, 48, 1.6);
      scene.add(l);
      return l;
    });
    let expLightCursor = 0;

    const explosionPool = Array.from({ length: EXPLOSION_POOL_SIZE }, () => {
      const group = new THREE.Group();
      group.visible = false;
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xfffbeb,
        transparent: true,
        opacity: 0.98,
        depthWrite: false,
      });
      const core = new THREE.Mesh(expCoreGeo, coreMat);
      const fireballMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
      });
      const fireball = new THREE.Mesh(expFireballGeo, fireballMat);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(expRingGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      group.add(core, fireball, ring);
      scene.add(group);
      return {
        inUse: false,
        group,
        core,
        fireball,
        ring,
        coreMat,
        fireballMat,
        ringMat,
      };
    });

    const activeExplosions: ActiveExplosion[] = [];
    const evilEyeOrbs: EvilEyeOrb[] = [];

    function spawnMultiStageExplosion(
      x: number,
      y: number,
      z: number,
      radius: number,
      style: ExplosionStyle = 'standard'
    ) {
      const isElectricBlue = style === 'electric_blue';
      const blastScale = Math.max(0.75, radius / 7);
      let poolIdx = explosionPool.findIndex((slot) => !slot.inUse);
      if (poolIdx === -1) {
        const recycled = activeExplosions.shift();
        poolIdx = recycled ? recycled.poolIdx : 0;
      }
      const slot = explosionPool[poolIdx];
      slot.inUse = true;
      slot.group.position.set(x, y, z);
      slot.group.visible = true;

      const baseCoreR = Math.max(1.2, radius * 0.2);
      const baseFbR = Math.max(1.8, radius * 0.28);
      const baseRingR = Math.max(1.4, radius * 0.22);

      slot.coreMat.color.setHex(isElectricBlue ? 0xe0f2fe : 0xfffbeb);
      slot.fireballMat.color.setHex(isElectricBlue ? 0x0ea5e9 : 0xf97316);
      slot.ringMat.color.setHex(isElectricBlue ? 0x38bdf8 : 0xfef08a);

      slot.core.scale.setScalar(baseCoreR * 1.4);
      slot.coreMat.opacity = 0.98;
      slot.fireball.scale.setScalar(baseFbR * 0.7);
      slot.fireballMat.opacity = 0.86;
      slot.ring.scale.set(baseRingR * 0.6, baseRingR * 0.6, Math.max(0.6, blastScale));
      slot.ringMat.opacity = 0.78;

      const lightIdx = expLightCursor % EXPLOSION_LIGHT_COUNT;
      expLightCursor = (expLightCursor + 1) % EXPLOSION_LIGHT_COUNT;
      const peakLightIntensity = Math.min(isElectricBlue ? 34 : 26, (isElectricBlue ? 9.5 : 7) * blastScale);
      const light = explosionLights[lightIdx];
      light.color.setHex(isElectricBlue ? 0x38bdf8 : 0xff9e2c);
      light.position.set(x, y + 0.5, z);
      light.distance = Math.max(24, radius * 3.5);
      light.intensity = peakLightIntensity;

      activeExplosions.push({
        poolIdx,
        lightIdx,
        group: slot.group,
        core: slot.core,
        fireball: slot.fireball,
        ring: slot.ring,
        coreMat: slot.coreMat,
        fireballMat: slot.fireballMat,
        ringMat: slot.ringMat,
        baseCoreR,
        baseFbR,
        baseRingR,
        peakLightIntensity,
        life: 0,
        maxLife: Math.min(isElectricBlue ? 1.65 : 1.45, 0.58 + blastScale * 0.2),
        radius,
      });

      const emberCount = Math.min(44, Math.round(14 * blastScale));
      const smokeCount = Math.min(28, Math.round(10 * blastScale));
      if (isElectricBlue) {
        spawnParticles(x, y + 0.4, z, emberCount, 17 * Math.min(2.4, blastScale), 0x38bdf8, 1.35 * Math.min(2.4, blastScale), 1.4);
        spawnParticles(x, y + 0.8, z, smokeCount, 10 * Math.min(2.2, blastScale), 0x1d4ed8, 2.0 * Math.min(2.5, blastScale), 1.85);
        spawnParticles(x, y + 0.25, z, Math.round(emberCount * 0.6), 21 * Math.min(2.4, blastScale), 0xe0f2fe, 0.85 * Math.min(1.9, blastScale), 0.95);
      } else {
        spawnParticles(x, y + 0.4, z, emberCount, 14 * Math.min(2.2, blastScale), 0xf97316, 1.3 * Math.min(2.4, blastScale), 1.35);
        spawnParticles(x, y + 0.8, z, smokeCount, 8 * Math.min(2.0, blastScale), 0x334155, 2.2 * Math.min(2.6, blastScale), 2.1);
        spawnParticles(x, y + 0.25, z, Math.round(emberCount * 0.45), 18 * Math.min(2.2, blastScale), 0xfef08a, 0.75 * Math.min(1.8, blastScale), 0.9);
      }
    }

    // Pooled Volumetric 3D Tactical Smoke Screens (concealment clouds synced across match)
    const SMOKE_POOL_SIZE = 8;
    const SMOKE_PUFFS_PER_CLOUD = 16;
    const SMOKE_CLOUD_DURATION_SEC = 12.8;
    const smokePuffGeo = new THREE.IcosahedronGeometry(1, 1);
    const smokeCanisterMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.55 });
    const smokeCanisterGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.24, 10);

    interface SmokePuffSlot {
      mesh: THREE.Mesh;
      mat: THREE.MeshStandardMaterial;
      dirX: number;
      baseY: number;
      dirZ: number;
      distRatio: number;
      baseScale: number;
      phase: number;
    }

    const smokeCloudPool = Array.from({ length: SMOKE_POOL_SIZE }, () => {
      const group = new THREE.Group();
      group.visible = false;
      const canister = new THREE.Mesh(smokeCanisterGeo, smokeCanisterMat);
      canister.rotation.z = Math.PI / 2;
      canister.position.y = 0.08;
      group.add(canister);

      const puffs: SmokePuffSlot[] = [];
      for (let i = 0; i < SMOKE_PUFFS_PER_CLOUD; i++) {
        const ringLayer = i < 4 ? 0 : i < 11 ? 1 : 2;
        const angle = (i * 2.39996) % (Math.PI * 2);
        const distRatio = ringLayer === 0 ? 0.14 + (i % 2) * 0.12 : ringLayer === 1 ? 0.52 + (i % 3) * 0.08 : 0.76 + (i % 2) * 0.1;
        const baseY = ringLayer === 0 ? 2.6 + (i % 2) * 0.9 : ringLayer === 1 ? 1.55 + (i % 3) * 0.45 : 0.95 + (i % 2) * 0.35;
        const baseScale = ringLayer === 0 ? 2.95 : ringLayer === 1 ? 2.45 : 2.05;
        const shade = i % 3 === 0 ? 0xe2e8f0 : i % 3 === 1 ? 0xcbd5e1 : 0xdbe4ee;
        const mat = new THREE.MeshStandardMaterial({
          color: shade,
          roughness: 0.98,
          metalness: 0.0,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(smokePuffGeo, mat);
        group.add(mesh);
        puffs.push({
          mesh,
          mat,
          dirX: Math.cos(angle),
          baseY,
          dirZ: Math.sin(angle),
          distRatio,
          baseScale,
          phase: i * 0.73,
        });
      }
      scene.add(group);
      return {
        inUse: false,
        group,
        puffs,
      };
    });

    const activeSmokeClouds: Array<{
      poolIdx: number;
      life: number;
      maxLife: number;
      radius: number;
    }> = [];

    function spawnSmokeCloud(x: number, y: number, z: number, radius = 9.0) {
      let poolIdx = smokeCloudPool.findIndex((s) => !s.inUse);
      if (poolIdx === -1) {
        const recycled = activeSmokeClouds.shift();
        poolIdx = recycled ? recycled.poolIdx : 0;
      }
      const slot = smokeCloudPool[poolIdx];
      slot.inUse = true;
      slot.group.position.set(x, y, z);
      slot.group.visible = true;
      for (const puff of slot.puffs) {
        puff.mesh.position.set(puff.dirX * 0.25, 0.3, puff.dirZ * 0.25);
        puff.mesh.scale.setScalar(0.35);
        puff.mat.opacity = 0.05;
      }
      activeSmokeClouds.push({
        poolIdx,
        life: 0,
        maxLife: SMOKE_CLOUD_DURATION_SEC,
        radius: Math.max(6.5, Math.min(11.5, radius)),
      });
      spawnParticles(x, y + 0.35, z, 14, 5.5, 0xe2e8f0, 1.35, 1.6);
    }

    // Pooled Ejected Brass Shell Casings (Zero-GC InstancedMesh)
    const SHELL_CAP = 48;
    const shellGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.048, 6);
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.25, metalness: 0.9 });
    const shellInstanced = new THREE.InstancedMesh(shellGeo, shellMat, SHELL_CAP);
    shellInstanced.frustumCulled = false;
    scene.add(shellInstanced);
    const shells: BrassShell[] = Array.from({ length: SHELL_CAP }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      life: 0,
    }));
    let shellCursor = 0;

    function ejectBrassShell(origin: THREE.Vector3, rightDir: THREE.Vector3) {
      const sh = shells[shellCursor];
      shellCursor = (shellCursor + 1) % SHELL_CAP;
      sh.active = true;
      sh.x = origin.x;
      sh.y = origin.y;
      sh.z = origin.z;
      sh.vx = rightDir.x * (2.6 + Math.random() * 1.4);
      sh.vy = 2.4 + Math.random() * 1.1;
      sh.vz = rightDir.z * (2.6 + Math.random() * 1.4);
      sh.rx = Math.random() * 3;
      sh.ry = Math.random() * 3;
      sh.life = 1.6;
    }

    // Visual entity caches for remote players, mines, pickups, companions, drones & strikes
    interface RemoteMeshEntry {
      group: THREE.Group;
      signature: string;
      hitFlashUntil: number;
      walkPhase: number;
      prevX: number;
      prevZ: number;
      prevAlive: boolean;
      deathStartedAt: number;
      nameplateName: string;
      nameplateCountry: CountryCode;
    }
    const remoteMeshes = new Map<string, RemoteMeshEntry>();
    const companionMeshes = new Map<string, { group: THREE.Group; walkPhase: number }>();
    const fpvDroneMeshes = new Map<string, THREE.Group>();
    const fpvDroneVel = new Map<string, { x: number; y: number; z: number; vx: number; vy: number; vz: number }>();
    const remoteAudioSources: RemoteVehicleSource[] = [];
    const activeAirStrikes: Array<{
      mesh: THREE.Group;
      startX: number;
      startZ: number;
      endX: number;
      endZ: number;
      altY: number;
      progress: number;
      duration: number;
      strafed: boolean;
      tx: number;
      ty: number;
      tz: number;
    }> = [];
    const activeCruiseMissiles: Array<{
      mesh: THREE.Group;
      startY: number;
      tx: number;
      ty: number;
      tz: number;
      progress: number;
      duration: number;
    }> = [];
    const mineMeshes = new Map<string, THREE.Group>();
    const pickupMeshes = new Map<string, THREE.Group>();
    const activeProjectiles: ActiveProjectile[] = [];

    const lerpAngle = (a: number, b: number, t: number): number => {
      const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
      return a + diff * t;
    };

    // Shared Tracer & Missile Geometries + Cached Materials (Zero GPU allocations per shot)
    const tracerUnitGeo = new THREE.CylinderGeometry(1, 1, 1, 6);
    tracerUnitGeo.rotateX(Math.PI / 2);
    const tracerMatCache = new Map<number, THREE.MeshBasicMaterial>();
    const getTracerMat = (colorHex: number) => {
      let m = tracerMatCache.get(colorHex);
      if (!m) {
        m = new THREE.MeshBasicMaterial({ color: colorHex });
        tracerMatCache.set(colorHex, m);
      }
      return m;
    };

    const missileBodyGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.55, 8);
    missileBodyGeo.rotateX(Math.PI / 2);
    const missileNoseGeo = new THREE.ConeGeometry(0.11, 0.42, 8);
    missileNoseGeo.rotateX(Math.PI / 2);
    const missileFlameGeo = new THREE.ConeGeometry(0.14, 0.9, 8);
    missileFlameGeo.rotateX(-Math.PI / 2);
    const missileBodyMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.55 });
    const missileNoseMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3, metalness: 0.4 });
    const missileFlameMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const missileSu57NoseMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25, metalness: 0.5 });
    const missileSu57FlameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    // Shared Gravity Bomb Geometries & Materials (Su-30 Bomber FAB-500 Payload, Zero Rocket Flame)
    const bombBodyGeo = new THREE.CylinderGeometry(0.18, 0.14, 1.4, 10);
    bombBodyGeo.rotateX(Math.PI / 2);
    const bombNoseGeo = new THREE.SphereGeometry(0.18, 10, 8);
    const bombBandGeo = new THREE.CylinderGeometry(0.186, 0.186, 0.14, 10);
    bombBandGeo.rotateX(Math.PI / 2);
    const bombFinHGeo = new THREE.BoxGeometry(0.56, 0.035, 0.36);
    const bombFinVGeo = new THREE.BoxGeometry(0.035, 0.56, 0.36);
    const bombBodyMat = new THREE.MeshStandardMaterial({ color: 0x364135, roughness: 0.5, metalness: 0.45 });
    const bombBandMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.35, metalness: 0.3 });

    function spawnFlareVolleyParticles(x: number, y: number, z: number, yaw: number) {
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const backX = Math.sin(yaw);
      const backZ = Math.cos(yaw);
      for (const side of [-1, 1]) {
        const fx = x + rightX * side * 1.4 + backX * 1.2;
        const fy = y - 0.6;
        const fz = z + rightZ * side * 1.4 + backZ * 1.2;
        spawnParticles(fx, fy, fz, 5, 9.5, 0xfef08a, 0.95, 1.35);
        spawnParticles(fx, fy, fz, 4, 6.5, 0xf97316, 0.78, 1.1);
        spawnParticles(fx, fy - 0.2, fz, 4, 4.5, 0xf1f5f9, 1.15, 1.8);
      }
    }

    function spawnBallisticProjectile(params: {
      ox: number;
      oy: number;
      oz: number;
      dx: number;
      dy: number;
      dz: number;
      weaponId: WeaponId;
      vehicleId: VehicleId;
      ammoVisualStyle?: VehicleAmmoVisualStyle;
      fromDog?: boolean;
      explosionStyle?: ExplosionStyle;
      isLocalOwned: boolean;
      isSecondary?: boolean;
      isBomb?: boolean;
      projectileSpeed?: number;
      homingTargetId?: string;
    }) {
      const ballistics = getWeaponBallistics(params.weaponId);
      const isVehicleShot = params.vehicleId !== 'none';
      const vSpec = VEHICLES[params.vehicleId];
      const visualStyle: VehicleAmmoVisualStyle | undefined = isVehicleShot
        ? params.ammoVisualStyle || vSpec.ammoVisualStyle
        : undefined;
      const isBomb = Boolean(params.isBomb) || (params.vehicleId === 'su30' && Boolean(params.isSecondary));
      const isHomingAa = !isVehicleShot && !isBomb && isHomingAaWeapon(params.weaponId);
      const isMissile =
        !isBomb &&
        (Boolean(params.isSecondary) ||
          (!isVehicleShot &&
            (params.weaponId === 'rpg' ||
              params.weaponId === 'pf89' ||
              params.weaponId === 'nlaw' ||
              isHomingAa)));
      const isPotato = !isVehicleShot && params.weaponId === 'potato';
      const isGrenade = !isVehicleShot && isGrenadeThrowable(params.weaponId);

      const speed = isBomb
        ? params.projectileSpeed ?? 26
        : isHomingAa
          ? AA_HOMING_SPEED
          : isVehicleShot
            ? params.isSecondary
              ? 106
              : visualStyle === 'rifle'
                ? 176
                : 204
            : params.fromDog
              ? 182
              : ballistics.muzzleSpeed;
      const gravity = isBomb
        ? SU30_BOMB_GRAVITY
        : isHomingAa && params.homingTargetId
          ? 0
          : isVehicleShot
            ? params.isSecondary
              ? 0.35
              : visualStyle === 'rifle'
                ? 4.2
                : 1.2
            : ballistics.gravity;
      const tracerColor = isVehicleShot
        ? params.isSecondary
          ? visualStyle === 'su57'
            ? 0x38bdf8
            : visualStyle === 'russian'
              ? 0xf43f5e
              : 0xfbbf24
          : visualStyle === 'su57'
            ? 0x67e8f9
            : visualStyle === 'russian'
              ? 0xfb7185
              : visualStyle === 'rifle'
                ? 0xfde047
                : 0xf97316
        : ballistics.tracerColor;
      const tracerLen = isVehicleShot
        ? params.isSecondary
          ? 2.2
          : visualStyle === 'rifle'
            ? 1.95
            : 2.85
        : ballistics.tracerLength;
      const tracerRad = isVehicleShot
        ? params.isSecondary
          ? 0.12
          : visualStyle === 'rifle'
            ? 0.028
            : 0.058
        : ballistics.tracerRadius;
      // Primary cannons on non-kamikaze vehicles have splashRadius === 0 (never explode!)
      const splashRadius = isVehicleShot
        ? params.isSecondary
          ? vSpec.missileSplashRadius
          : vSpec.splashRadius
        : params.fromDog
          ? 0
          : WEAPONS[params.weaponId].splashRadius;
      const explosionStyle: ExplosionStyle =
        params.weaponId === 'smoke' && !isVehicleShot
          ? 'smoke'
          : params.explosionStyle ||
            (isVehicleShot && params.isSecondary ? vSpec.explosionStyle || 'standard' : 'standard');

      let mesh: THREE.Object3D;
      if (isPotato) {
        mesh = createPotatoProjectileMesh();
      } else if (isGrenade) {
        mesh =
          params.weaponId === 'smoke'
            ? createSmokeGrenadeProjectileMesh()
            : createFragGrenadeProjectileMesh();
      } else if (isBomb) {
        const bGroup = new THREE.Group();
        const body = new THREE.Mesh(bombBodyGeo, bombBodyMat);
        const nose = new THREE.Mesh(bombNoseGeo, bombBodyMat);
        nose.position.z = 0.68;
        const band = new THREE.Mesh(bombBandGeo, bombBandMat);
        band.position.z = 0.42;
        const finH = new THREE.Mesh(bombFinHGeo, bombBodyMat);
        finH.position.z = -0.62;
        const finV = new THREE.Mesh(bombFinVGeo, bombBodyMat);
        finV.position.z = -0.62;
        bGroup.add(body, nose, band, finH, finV);
        mesh = bGroup;
      } else if (isMissile) {
        const mGroup = new THREE.Group();
        const isSu57Msl = isVehicleShot && visualStyle === 'su57';
        const body = new THREE.Mesh(missileBodyGeo, missileBodyMat);
        const nose = new THREE.Mesh(missileNoseGeo, isSu57Msl ? missileSu57NoseMat : missileNoseMat);
        nose.position.z = 0.96;
        const flame = new THREE.Mesh(missileFlameGeo, isSu57Msl ? missileSu57FlameMat : missileFlameMat);
        flame.position.z = -1.18;
        mGroup.add(body, nose, flame);
        mesh = mGroup;
      } else {
        const tracerMesh = new THREE.Mesh(tracerUnitGeo, getTracerMat(tracerColor));
        tracerMesh.scale.set(tracerRad, tracerRad, tracerLen);
        mesh = tracerMesh;
      }
      mesh.position.set(params.ox, params.oy, params.oz);
      _v2.set(params.dx, params.dy, params.dz).normalize();
      mesh.lookAt(params.ox + _v2.x, params.oy + _v2.y, params.oz + _v2.z);
      scene.add(mesh);

      activeProjectiles.push({
        mesh,
        x: params.ox,
        y: params.oy,
        z: params.oz,
        vx: _v2.x * speed,
        vy: _v2.y * speed,
        vz: _v2.z * speed,
        gravity,
        life: isGrenade
          ? params.weaponId === 'smoke'
            ? 1.15
            : 1.55
          : isBomb
            ? 8.5
            : params.homingTargetId
              ? 7.5
              : splashRadius > 0
                ? 4.2
                : isPotato
                  ? 3.5
                  : 1.8,
        weaponId: params.weaponId,
        splashRadius,
        isLocalOwned: params.isLocalOwned,
        isMissile,
        isBomb,
        isGrenade,
        isSecondary: params.isSecondary,
        fromDog: params.fromDog,
        homingTargetId: params.homingTargetId,
        explosionStyle,
      });
    }

    const createPickupMesh = (type: NetworkPickup['type']) => {
      const g = new THREE.Group();
      if (type === 'medkit') {
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(0.68, 0.36, 0.48),
          new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.1 })
        );
        box.position.y = 0.25;
        const cross1 = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.04, 0.09),
          new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.85 })
        );
        cross1.position.y = 0.45;
        const cross2 = new THREE.Mesh(
          new THREE.BoxGeometry(0.09, 0.04, 0.28),
          new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.85 })
        );
        cross2.position.y = 0.45;
        g.add(box, cross1, cross2);
      } else if (type === 'armor') {
        // Military Supply Package + Stylized Kevlar Plate Vest + Brass Ammo Band
        const crate = new THREE.Mesh(
          new THREE.BoxGeometry(0.84, 0.38, 0.58),
          new THREE.MeshStandardMaterial({ color: 0x26323d, roughness: 0.52, metalness: 0.38 })
        );
        crate.position.y = 0.2;
        const glowBand = new THREE.Mesh(
          new THREE.BoxGeometry(0.87, 0.075, 0.61),
          new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.25 })
        );
        glowBand.position.y = 0.26;
        const ammoStrip = new THREE.Mesh(
          new THREE.BoxGeometry(0.86, 0.045, 0.6),
          new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.28, metalness: 0.78 })
        );
        ammoStrip.position.y = 0.14;

        // Tactical Kevlar Plate Carrier Silhouette mounted atop package
        const vestMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.46, metalness: 0.32 });
        const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.46, 0.16), vestMat);
        chestPlate.position.y = 0.74;
        const armorCrest = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.22, 0.18),
          new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.9 })
        );
        armorCrest.position.y = 0.75;
        for (const sx of [-0.14, 0.14]) {
          const strap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.16), vestMat);
          strap.position.set(sx, 1.0, 0);
          g.add(strap);
        }
        g.add(crate, glowBand, ammoStrip, chestPlate, armorCrest);
      } else if (type === 'ammo') {
        const crate = new THREE.Mesh(
          new THREE.BoxGeometry(0.82, 0.44, 0.56),
          new THREE.MeshStandardMaterial({ color: 0x3b4d34, roughness: 0.58, metalness: 0.28 })
        );
        crate.position.y = 0.22;
        const band = new THREE.Mesh(
          new THREE.BoxGeometry(0.84, 0.09, 0.58),
          new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.95, roughness: 0.26, metalness: 0.72 })
        );
        band.position.y = 0.29;
        // Twin rifle mags + glowing brass bullet cartridges + mini landmine atop ammo crate
        for (const mx of [-0.22, -0.06]) {
          const magTop = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, 0.22, 0.14),
            new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.75 })
          );
          magTop.position.set(mx, 0.53, -0.06);
          g.add(magTop);
        }
        const brassMat = new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          emissive: 0xb45309,
          emissiveIntensity: 0.65,
          roughness: 0.25,
          metalness: 0.85,
        });
        for (const bx of [-0.14, -0.05, 0.04]) {
          const round = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.16, 8), brassMat);
          round.position.set(bx, 0.52, 0.12);
          g.add(round);
        }
        const mineBadge = new THREE.Mesh(
          new THREE.CylinderGeometry(0.13, 0.14, 0.05, 12),
          new THREE.MeshStandardMaterial({ color: 0x45583c, roughness: 0.5, metalness: 0.3 })
        );
        mineBadge.position.set(0.21, 0.46, 0);
        g.add(crate, band, mineBadge);
      } else {
        for (let i = 0; i < 4; i++) {
          const log = new THREE.Mesh(
            new THREE.CylinderGeometry(0.1, 0.1, 1.1, 8),
            new THREE.MeshStandardMaterial({ color: 0x4a3222, roughness: 0.9 })
          );
          log.rotation.z = Math.PI / 2;
          log.rotation.y = (i * Math.PI) / 4;
          log.position.y = 0.12;
          g.add(log);
        }
        const flame = new THREE.Mesh(
          new THREE.ConeGeometry(0.35, 0.75, 8),
          new THREE.MeshStandardMaterial({
            color: 0xf97316,
            emissive: 0xf59e0b,
            emissiveIntensity: 2.0,
            roughness: 0.2,
          })
        );
        flame.position.y = 0.45;
        flame.name = 'flame';
        g.add(flame);
      }
      return g;
    };

    // Player Local Simulation State
    const sim = {
      x: 0,
      y: groundHeightAt(0, 14),
      z: 14,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      bankRoll: 0,
      turretYaw: 0,
      dyingStartedAt: 0,
      grounded: true,
      coyoteTimer: 0,
      jumpBuffer: 0,
      stamina: 100,
      ammoMap: Object.fromEntries(WEAPON_ORDER.map((w) => [w, getWeaponInitialAmmo(w)])) as Record<
        WeaponId,
        number
      >,
      reserveMap: Object.fromEntries(WEAPON_ORDER.map((w) => [w, getWeaponInitialReserve(w)])) as Record<
        WeaponId,
        number
      >,
      reloadingUntil: 0,
      lastShotAt: 0,
      lastPotatoEatAt: 0,
      potatoBiteUntil: 0,
      recoilPitch: 0,
      recoilKickZ: 0,
      trauma: 0,
      hitstop: 0,
      walkDist: 0,
      nextStepDist: 2.0,
      ads: false,
      scopeZoomStep: 0,
      scopeRangeMeters: null as number | null,
      crouched: false,
      eyeHeight: 1.65,
      flashlightOn: false,
      currentSpeed: 0,
      isSprinting: false,
      holdingBreath: false,
      hitmarkerAt: 0,
      lastNetSync: 0,
      lastHudSync: 0,
      lastSupplyClaimAt: 0,
      flyoverAngle: 0,
      missileAmmo: 0,
      missileNextRechargeAt: 0,
      lastVehicleStateId: 'none' as VehicleId,
      mouseTurnImpulse: 0,
      mouseTurretDelta: 0,
      localEvilEyeReadyAt: 0,
      localSpecialReadyAt: 0,
      flaresUntil: 0,
      flareReadyAt: 0,
      flareBurstUntil: 0,
      lastAaLockId: '',
      lastAaLockBeepAt: 0,
      localFrozenUntil: 0,
      isFrozen: false,
      tacMode: 'none' as 'none' | 'usa_uav' | 'russia_sat' | 'admin_nuke_sat',
      satX: 0,
      satZ: 0,
      satHeight: 255,
      fpvActive: false,
      fpvX: 0,
      fpvY: 2,
      fpvZ: 14,
      fpvYaw: 0,
      fpvPitch: 0,
      fpvRoll: 0,
      fpvSpeed: 0,
      fpvStartedAt: 0,
      fpvExpiresAt: 0,
      fpvLastSync: 0,
      dogActive: false,
      dogX: 0,
      dogY: groundHeightAt(0, 14),
      dogZ: 14,
      dogVy: 0,
      dogYaw: 0,
      dogPitch: 0,
      dogMoving: false,
      dogWalkPhase: 0,
      dogLastShotAt: 0,
      dogLastSync: 0,
      dogStartedAt: 0,
      dogExpiresAt: 0,
      peekInput: createInitialPeekState(),
      peekOffsetX: 0,
      peekOffsetY: 0,
      peekRoll: 0,
      vmPeekRoll: 0,
      fps: 0,
    };

    const clearPeekState = () => {
      sim.peekInput = createInitialPeekState();
    };

    const resetWeaponInventory = () => {
      for (const w of WEAPON_ORDER) {
        sim.ammoMap[w] = getWeaponInitialAmmo(w);
        sim.reserveMap[w] = getWeaponInitialReserve(w);
      }
      sim.reloadingUntil = 0;
    };

    const refillWeaponInventory = () => {
      for (const w of WEAPON_ORDER) {
        if (w === 'mine') continue; // Mines are strictly 1 per life and never refilled by ammo crates
        sim.ammoMap[w] = WEAPONS[w].magSize;
        sim.reserveMap[w] = getWeaponMaxReserve(w);
      }
      sim.reloadingUntil = 0;
    };

    const needsSupplyPickup = (
      pickupType: NetworkPickup['type'],
      country: CountryCode,
      selfPlayer: NetworkPlayer | undefined
    ) => {
      if (pickupType === 'armor') {
        return selfPlayer ? (selfPlayer.armor || 0) < (selfPlayer.maxArmor || ARMOR_MAX) : false;
      }
      if (pickupType === 'medkit') {
        return selfPlayer ? selfPlayer.hp < selfPlayer.maxHp : false;
      }
      if (pickupType === 'ammo') {
        for (const w of getCountryWeapons(country)) {
          const spec = WEAPONS[w];
          if (w === 'mine' || spec.infiniteAmmo) continue;
          if (sim.ammoMap[w] < spec.magSize || sim.reserveMap[w] < getWeaponMaxReserve(w)) {
            return true;
          }
        }
        return false;
      }
      return false;
    };

    const vehicleState: VehiclePhysicsState = createInitialVehicleState('none', 0, sim.y, 14, 0);

    const syncVehicleStateOnSwap = (vId: VehicleId) => {
      if (sim.lastVehicleStateId !== vId) {
        const next = createInitialVehicleState(vId, sim.x, sim.y, sim.z, sim.yaw);
        Object.assign(vehicleState, next);
        sim.bankRoll = 0;
        sim.turretYaw = 0;
        sim.mouseTurretDelta = 0;
        sim.missileAmmo = VEHICLES[vId].missileCapacity;
        sim.missileNextRechargeAt = 0;
        sim.lastVehicleStateId = vId;
        clearPeekState();
      }
    };

    const keys = new Set<string>();
    let mouseDown = false;
    let draggingLook = false;
    let lastMouseX = 0;
    let lastMouseY = 0;
    let lastPointerLockExitAt = 0;
    let wasPointerLocked = document.pointerLockElement === renderer.domElement;

    const onPointerLockChange = () => {
      const isLocked = document.pointerLockElement === renderer.domElement;
      if (wasPointerLocked && !isLocked) {
        lastPointerLockExitAt = performance.now();
      }
      wasPointerLocked = isLocked;
    };

    const requestSafePointerLock = () => {
      if (document.pointerLockElement === renderer.domElement) return;
      if (performance.now() - lastPointerLockExitAt < 1400) return;
      try {
        const maybePromise = renderer.domElement.requestPointerLock?.() as unknown;
        if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
          (maybePromise as Promise<void>).catch(() => {
            lastPointerLockExitAt = performance.now();
          });
        }
      } catch {
        // Ignore in headless or restricted environments
      }
    };

    const cycleScopeZoom = (dir = 1) => {
      sim.scopeZoomStep = (sim.scopeZoomStep + dir + 3) % 3;
      soundEngine.playScopeZoom(sim.scopeZoomStep);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (propsRef.current.modalOpen) return;
      const code = e.code;
      if (propsRef.current.phase === 'playing') {
        const inVehicle = isThirdPersonVehicle(propsRef.current.localVehicleId);
        if (code === 'Escape' || code === 'KeyP') {
          if (sim.tacMode !== 'none') {
            sim.tacMode = 'none';
            sim.lastHudSync = 0;
            return;
          }
          if (sim.fpvActive && code === 'Escape') {
            detonateUkFpv(true);
            return;
          }
          if (sim.dogActive && code === 'Escape') {
            recallChinaDog();
            return;
          }
          document.exitPointerLock?.();
          propsRef.current.onPauseRequest();
          return;
        }
        if (sim.isFrozen || propsRef.current.respawning) return;
        const curVehicleId = propsRef.current.localVehicleId;
        const onFootPeekReady = !inVehicle && !sim.fpvActive && !sim.dogActive && sim.tacMode === 'none';
        const aerialRollReady =
          inVehicle &&
          canVehicleAerialRoll(curVehicleId) &&
          !sim.fpvActive &&
          !sim.dogActive &&
          sim.tacMode === 'none';
        const turretPeekReady =
          inVehicle &&
          canVehicleIndependentTurret(curVehicleId) &&
          !sim.fpvActive &&
          !sim.dogActive &&
          sim.tacMode === 'none';
        if (code === 'Space') {
          sim.jumpBuffer = 0.12;
        }
        if (code === 'KeyE' && !e.repeat && !sim.dogActive) {
          const nearWb = Math.hypot(sim.x - WHITEBOX_POS.x, sim.z - WHITEBOX_POS.z) < 5.5;
          const nearBox = Boolean(getNearbyBlackbox());
          if (nearWb || nearBox) {
            handleInteract();
          } else if (onFootPeekReady || aerialRollReady) {
            const allowBlind = aerialRollReady
              ? true
              : canWeaponBlindFirePeek(propsRef.current.localWeaponId);
            sim.peekInput = stepPeekStateOnTap(
              sim.peekInput,
              'right',
              performance.now(),
              PEEK_DOUBLE_TAP_WINDOW_MS,
              allowBlind
            );
            if (isBlindFireStance(sim.peekInput.stance)) {
              sim.ads = false;
            }
            sim.lastHudSync = 0;
          } else if (turretPeekReady) {
            const tapNow = performance.now();
            const isDoubleRight =
              sim.peekInput.lastTapSide === 'right' &&
              sim.peekInput.lastTapAt > 0 &&
              tapNow - sim.peekInput.lastTapAt <= PEEK_DOUBLE_TAP_WINDOW_MS;
            vehicleState.turretYaw -= isDoubleRight ? 0.56 : 0.16;
            sim.turretYaw = vehicleState.turretYaw;
            sim.peekInput = {
              stance: 'none',
              lastTapSide: isDoubleRight ? null : 'right',
              lastTapAt: isDoubleRight ? 0 : tapNow,
            };
            sim.lastHudSync = 0;
          } else {
            handleInteract();
          }
        }
        if (code === 'KeyQ' && !e.repeat) {
          if (onFootPeekReady || aerialRollReady) {
            const allowBlind = aerialRollReady
              ? true
              : canWeaponBlindFirePeek(propsRef.current.localWeaponId);
            sim.peekInput = stepPeekStateOnTap(
              sim.peekInput,
              'left',
              performance.now(),
              PEEK_DOUBLE_TAP_WINDOW_MS,
              allowBlind
            );
            if (isBlindFireStance(sim.peekInput.stance)) {
              sim.ads = false;
            }
            sim.lastHudSync = 0;
          } else if (turretPeekReady) {
            const tapNow = performance.now();
            const isDoubleLeft =
              sim.peekInput.lastTapSide === 'left' &&
              sim.peekInput.lastTapAt > 0 &&
              tapNow - sim.peekInput.lastTapAt <= PEEK_DOUBLE_TAP_WINDOW_MS;
            vehicleState.turretYaw += isDoubleLeft ? 0.56 : 0.16;
            sim.turretYaw = vehicleState.turretYaw;
            sim.peekInput = {
              stance: 'none',
              lastTapSide: isDoubleLeft ? null : 'left',
              lastTapAt: isDoubleLeft ? 0 : tapNow,
            };
            sim.lastHudSync = 0;
          }
        }
        if (code === 'KeyG' && !e.repeat) {
          if (inVehicle) {
            tryFireSecondaryMissile();
          } else if (sim.fpvActive) {
            detonateUkFpv(false);
          } else if (sim.dogActive) {
            recallChinaDog();
          } else {
            tryActivateCountrySpecial();
          }
        }
        if (code === 'KeyR') {
          startReload();
        }
        if (sim.tacMode === 'russia_sat' || sim.tacMode === 'admin_nuke_sat') {
          if (code === 'Equal' || code === 'NumpadAdd') {
            sim.satHeight = Math.max(50, sim.satHeight - 28);
            sim.lastHudSync = 0;
          } else if (code === 'Minus' || code === 'NumpadSubtract') {
            sim.satHeight = Math.min(350, sim.satHeight + 28);
            sim.lastHudSync = 0;
          } else if (code === 'Digit0' || code === 'Home') {
            sim.satX = 0;
            sim.satZ = 0;
            sim.satHeight = 255;
            sim.lastHudSync = 0;
          }
        }
        if (code === 'KeyZ' && sim.ads && !inVehicle) {
          cycleScopeZoom(1);
        }
        if (code === 'KeyC' && !inVehicle && !e.repeat) {
          sim.crouched = !sim.crouched;
        }
        if (code === 'KeyF' && !e.repeat) {
          if (inVehicle) {
            deployLocalFlares();
          } else {
            sim.flashlightOn = !sim.flashlightOn;
            soundEngine.playFlashlightClick();
          }
        }
        if (code.startsWith('Digit')) {
          const digit = Number(code.replace('Digit', ''));
          const idx = digit === 0 ? 9 : digit - 1;
          const countryArsenal = getCountryWeapons(propsRef.current.localCountry || 'usa');
          if (countryArsenal[idx]) {
            propsRef.current.onWeaponChange(countryArsenal[idx]);
          }
        }
      }
      keys.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };

    const onBlur = () => {
      keys.clear();
      mouseDown = false;
      draggingLook = false;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (propsRef.current.phase !== 'playing' || propsRef.current.modalOpen) return;
      if ((e.target as HTMLElement | null)?.closest('button')) return;
      if (sim.isFrozen || propsRef.current.respawning) return;
      if (sim.tacMode !== 'none') {
        if (e.button === 2) {
          sim.tacMode = 'none';
          sim.lastHudSync = 0;
        }
        return;
      }
      if (sim.fpvActive) {
        if (e.button === 0) {
          detonateUkFpv(false);
        }
        return;
      }
      if (sim.dogActive) {
        if (e.target !== renderer.domElement) return;
        if (e.button === 0) {
          mouseDown = true;
          draggingLook = true;
          lastMouseX = e.clientX;
          lastMouseY = e.clientY;
          requestSafePointerLock();
          tryShootRobotDog();
        }
        return;
      }
      if (e.button === 2) {
        if (isThirdPersonVehicle(propsRef.current.localVehicleId)) {
          tryFireSecondaryMissile();
        } else {
          const curCountry = propsRef.current.localCountry || 'usa';
          const curWeaponId = isWeaponAllowedForCountry(curCountry, propsRef.current.localWeaponId)
            ? propsRef.current.localWeaponId
            : getDefaultWeaponForCountry(curCountry);
          if (
            canEatPotatoHeal({
              country: curCountry,
              vehicleId: propsRef.current.localVehicleId,
              weaponId: curWeaponId,
              alive: !propsRef.current.respawning,
              frozen: sim.isFrozen,
            })
          ) {
            tryEatPotato();
            return;
          }
          if (isBlindFireStance(sim.peekInput.stance)) {
            clearPeekState();
            sim.lastHudSync = 0;
          }
          sim.ads = true;
        }
        return;
      }
      if (e.target !== renderer.domElement) return;
      if (e.button === 0) {
        mouseDown = true;
        draggingLook = true;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        requestSafePointerLock();
        tryShoot(true);
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 2) {
        sim.ads = false;
      }
      if (e.button === 0) {
        mouseDown = false;
        draggingLook = false;
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (
        propsRef.current.phase !== 'playing' ||
        propsRef.current.modalOpen ||
        sim.isFrozen ||
        propsRef.current.respawning
      ) {
        return;
      }
      if (sim.tacMode !== 'none') return;
      const sens = 0.0024 * Math.max(0.14, camera.fov / 72);
      const applyDelta = (dx: number, dy: number) => {
        if (sim.fpvActive) {
          sim.fpvYaw -= dx * 0.0028;
          sim.fpvPitch = THREE.MathUtils.clamp(sim.fpvPitch - dy * 0.0028, -1.35, 1.35);
          sim.fpvRoll = THREE.MathUtils.clamp(sim.fpvRoll - dx * 0.008, -0.65, 0.65);
          return;
        }
        if (sim.dogActive) {
          sim.dogYaw -= dx * 0.0024;
          sim.dogPitch = THREE.MathUtils.clamp(sim.dogPitch - dy * 0.0024, -0.75, 0.75);
          return;
        }
        const vId = propsRef.current.localVehicleId;
        const vSpec = VEHICLES[vId];
        if (vSpec.category === 'jet') {
          // Fixed-wing jets translate mouse movement into smooth yaw turn + coordinated roll bank & nose pitch!
          const yawDelta = -dx * sens * 0.72;
          vehicleState.yaw += yawDelta;
          vehicleState.pitch = THREE.MathUtils.clamp(vehicleState.pitch - dy * sens * 0.85, -1.18, 1.18);
          sim.yaw = vehicleState.yaw;
          sim.pitch = vehicleState.pitch;
          sim.mouseTurnImpulse = THREE.MathUtils.clamp(sim.mouseTurnImpulse - dx * 0.015, -1.6, 1.6);
        } else if (canVehicleIndependentTurret(vId)) {
          // T-90 tank rotates ONLY its turret head horizontally on mouse move; hull yaw turns via A/D!
          sim.mouseTurretDelta += -dx * sens;
          sim.pitch = THREE.MathUtils.clamp(sim.pitch - dy * sens, -0.25, 0.62);
          vehicleState.pitch = sim.pitch;
        } else {
          sim.yaw -= dx * sens;
          sim.pitch = THREE.MathUtils.clamp(sim.pitch - dy * sens, -1.45, 1.45);
          vehicleState.yaw = sim.yaw;
          vehicleState.pitch = sim.pitch;
        }
      };

      if (document.pointerLockElement === renderer.domElement) {
        if (Math.abs(e.movementX) > 120 || Math.abs(e.movementY) > 120) return;
        applyDelta(e.movementX, e.movementY);
      } else if (draggingLook) {
        const dx = e.clientX - lastMouseX;
        const dy = e.clientY - lastMouseY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        if (Math.abs(dx) > 120 || Math.abs(dy) > 120) return;
        applyDelta(dx, dy);
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (propsRef.current.phase !== 'playing' || propsRef.current.modalOpen || sim.isFrozen) return;
      if (sim.tacMode === 'russia_sat' || sim.tacMode === 'admin_nuke_sat') {
        const delta = e.deltaY < 0 ? -24 : 24;
        sim.satHeight = THREE.MathUtils.clamp(sim.satHeight + delta, 50, 350);
        sim.lastHudSync = 0;
        return;
      }
      const wId = propsRef.current.localWeaponId;
      // When actively looking through a sniper scope, scroll wheel steps optical zoom (6x <-> 12x <-> 18x)
      if (sim.ads && isSniperWeapon(wId) && !isThirdPersonVehicle(propsRef.current.localVehicleId)) {
        cycleScopeZoom(e.deltaY < 0 ? 1 : -1);
        return;
      }
      const countryArsenal = getCountryWeapons(propsRef.current.localCountry || 'usa');
      const idx = Math.max(0, countryArsenal.indexOf(wId));
      const next = (idx + (e.deltaY > 0 ? 1 : -1) + countryArsenal.length) % countryArsenal.length;
      propsRef.current.onWeaponChange(countryArsenal[next]);
    };

    const onContextMenu = (e: MouseEvent) => {
      if (propsRef.current.phase === 'playing') e.preventDefault();
    };

    function startReload() {
      const wId = propsRef.current.localWeaponId;
      const spec = WEAPONS[wId];
      if (
        spec.infiniteAmmo ||
        sim.ammoMap[wId] >= spec.magSize ||
        sim.reserveMap[wId] <= 0 ||
        sim.reloadingUntil > performance.now()
      ) {
        return;
      }
      sim.reloadingUntil = performance.now() + spec.reloadMs;
      soundEngine.playReloadClick();
      setTimeout(() => {
        const needed = Math.max(0, spec.magSize - sim.ammoMap[wId]);
        const take = Math.min(needed, sim.reserveMap[wId]);
        sim.ammoMap[wId] += take;
        sim.reserveMap[wId] -= take;
        sim.reloadingUntil = 0;
      }, spec.reloadMs);
    }

    function getNearbyBlackbox(): BlackboxChallengePublic | null {
      if (propsRef.current.wwiiiState?.active) return null;
      let best: BlackboxChallengePublic | null = null;
      let bestDist = 4.2;
      for (const box of BLACKBOX_CHALLENGES) {
        const d = Math.hypot(sim.x - box.x, sim.z - box.z);
        if (d < bestDist) {
          bestDist = d;
          best = box;
        }
      }
      return best;
    }

    function handleInteract() {
      if (propsRef.current.wwiiiState?.active) return;
      const nearWb = Math.hypot(sim.x - WHITEBOX_POS.x, sim.z - WHITEBOX_POS.z) < 5.5;
      if (nearWb) {
        propsRef.current.onInteractWhitebox();
        return;
      }
      const box = getNearbyBlackbox();
      if (box) {
        document.exitPointerLock?.();
        propsRef.current.onInteractBlackbox(box);
      }
    }

    function computeCrosshairAimPoint(maxRange: number, outTarget: THREE.Vector3) {
      _raycaster.setFromCamera(_centerNdc, camera);
      _raycaster.far = maxRange;

      const checkObjs: THREE.Object3D[] = [...worldCollidableMeshes];
      for (const [pid, entry] of remoteMeshes.entries()) {
        if (pid === propsRef.current.localPlayerId || !entry.group.visible) continue;
        checkObjs.push(entry.group);
      }
      const hits = _raycaster.intersectObjects(checkObjs, true);
      if (hits.length > 0 && hits[0].distance > 1.2) {
        outTarget.copy(hits[0].point);
      } else {
        camera.getWorldDirection(_forward);
        outTarget.copy(camera.position).addScaledVector(_forward, maxRange);
      }
    }

    function triggerMuzzleFlash(pos: THREE.Vector3, heavy = false) {
      muzzleLight.position.copy(pos);
      muzzleLight.intensity = heavy ? 8.5 : 5.8;
      muzzleFlashMesh.position.copy(pos);
      muzzleFlashMesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      muzzleFlashMesh.scale.setScalar(heavy ? 1.65 : 1.0);
      muzzleFlashMesh.visible = true;
      muzzleFlashUntil = performance.now() + (heavy ? 75 : 55);
      // Muzzle sparks + swirling gunsmoke puffs
      spawnParticles(pos.x, pos.y, pos.z, heavy ? 5 : 3, heavy ? 5.5 : 3.6, 0xfef08a, heavy ? 0.42 : 0.25, 0.55);
      spawnParticles(pos.x, pos.y + 0.04, pos.z, heavy ? 4 : 2, 1.8, 0x94a3b8, heavy ? 0.55 : 0.34, 1.25);
    }

    function spawnEvilEyeOrb(params: {
      ox: number;
      oy: number;
      oz: number;
      dx: number;
      dy: number;
      dz: number;
      casterId: string;
      isLocalOwned: boolean;
    }) {
      const mesh = createEvilEyeProjectileMesh();
      mesh.position.set(params.ox, params.oy, params.oz);
      _v2.set(params.dx, params.dy, params.dz).normalize();
      mesh.lookAt(params.ox + _v2.x, params.oy + _v2.y, params.oz + _v2.z);
      scene.add(mesh);
      evilEyeOrbs.push({
        mesh,
        x: params.ox,
        y: params.oy,
        z: params.oz,
        vx: _v2.x * EVIL_EYES_SPEED,
        vy: _v2.y * EVIL_EYES_SPEED,
        vz: _v2.z * EVIL_EYES_SPEED,
        distTraveled: 0,
        casterId: params.casterId,
        isLocalOwned: params.isLocalOwned,
      });
    }

    function spawnF35AirstrikeVisual(tx: number, ty: number, tz: number, approachYaw: number) {
      const f35 = createVehicleMesh('f35');
      f35.scale.setScalar(0.95);
      const dirX = Math.sin(approachYaw);
      const dirZ = Math.cos(approachYaw);
      const startX = tx - dirX * 105;
      const startZ = tz - dirZ * 105;
      const endX = tx + dirX * 105;
      const endZ = tz + dirZ * 105;
      const altY = Math.max(ty + 28, 34);
      f35.position.set(startX, altY, startZ);
      f35.lookAt(endX, altY, endZ);
      scene.add(f35);
      soundEngine.playJetAirstrikeFlyby();
      activeAirStrikes.push({
        mesh: f35,
        startX,
        startZ,
        endX,
        endZ,
        altY,
        progress: 0,
        duration: 2.35,
        strafed: false,
        tx,
        ty,
        tz,
      });
    }

    function spawnCruiseMissileVisual(tx: number, ty: number, tz: number) {
      const missile = createCruiseMissileMesh();
      const startY = Math.max(ty + 115, 130);
      missile.position.set(tx, startY, tz);
      missile.lookAt(tx, ty, tz);
      scene.add(missile);
      soundEngine.playCruiseMissileIncoming();
      activeCruiseMissiles.push({
        mesh: missile,
        startY,
        tx,
        ty,
        tz,
        progress: 0,
        duration: 1.55,
      });
    }

    function handleTacStrikeClick(clientX: number, clientY: number) {
      const mode = sim.tacMode;
      if (mode === 'none') return;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ndcY = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;

      camera.updateMatrixWorld();
      _raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
      _raycaster.far = 680;
      const hits = _raycaster.intersectObjects(worldCollidableMeshes, true);
      let tx = sim.x;
      let tz = sim.z;
      if (hits.length > 0) {
        tx = hits[0].point.x;
        tz = hits[0].point.z;
      } else if (Math.abs(_raycaster.ray.direction.y) > 0.001) {
        const t = -_raycaster.ray.origin.y / _raycaster.ray.direction.y;
        if (t > 0) {
          tx = _raycaster.ray.origin.x + _raycaster.ray.direction.x * t;
          tz = _raycaster.ray.origin.z + _raycaster.ray.direction.z * t;
        }
      }

      if (mode === 'usa_uav') {
        const dx = tx - sim.x;
        const dz = tz - sim.z;
        const d = Math.hypot(dx, dz);
        if (d > USA_UAV_RADIUS) {
          tx = sim.x + (dx / d) * USA_UAV_RADIUS;
          tz = sim.z + (dz / d) * USA_UAV_RADIUS;
        }
      } else {
        const d = Math.hypot(tx, tz);
        if (d > WORLD_MAX_LAND_RADIUS) {
          tx = (tx / d) * WORLD_MAX_LAND_RADIUS;
          tz = (tz / d) * WORLD_MAX_LAND_RADIUS;
        }
      }

      if (mode === 'admin_nuke_sat') {
        const d = Math.hypot(tx, tz);
        if (d > WORLD_MAX_LAND_RADIUS) {
          tx = (tx / d) * WORLD_MAX_LAND_RADIUS;
          tz = (tz / d) * WORLD_MAX_LAND_RADIUS;
        }
        const nowLaunch = Date.now();
        nukeFlightState.active = true;
        nukeFlightState.launcherId = propsRef.current.localPlayerId || 'admin';
        nukeFlightState.ox = vehicleState.x;
        nukeFlightState.oy = vehicleState.y + 3.5;
        nukeFlightState.oz = vehicleState.z;
        nukeFlightState.tx = tx;
        nukeFlightState.ty = groundHeightAt(tx, tz);
        nukeFlightState.tz = tz;
        nukeFlightState.launchAt = nowLaunch;
        nukeFlightState.impactAt = nowLaunch + WWIII_NUKE_FLIGHT_MS;
        snapNukeCamera = true;
        soundEngine.playNuclearLaunch();

        sim.tacMode = 'none';
        sim.missileAmmo = 0;
        sim.lastHudSync = 0;
        propsRef.current.onLaunchNukeTarget?.(tx, tz);
        return;
      }

      sim.localSpecialReadyAt = Date.now() + COUNTRY_SPECIAL_COOLDOWN_MS;
      sim.tacMode = 'none';
      sim.lastHudSync = 0;

      if (mode === 'usa_uav') {
        propsRef.current.onCallUsaAirstrike(tx, tz);
      } else {
        propsRef.current.onCallRussiaCruiseMissile(tx, tz);
      }
    }

    function detonateUkFpv(aborted = false) {
      if (!sim.fpvActive) return;
      sim.fpvActive = false;
      sim.lastHudSync = 0;
      if (!aborted) {
        soundEngine.playExplosion(1.6);
        spawnMultiStageExplosion(
          sim.fpvX,
          Math.max(SEA_LEVEL_Y + 0.35, groundHeightAt(sim.fpvX, sim.fpvZ) + 0.35, sim.fpvY),
          sim.fpvZ,
          13
        );
      }
      propsRef.current.onDetonateUkFpv(sim.fpvX, sim.fpvY, sim.fpvZ, aborted);
    }

    function tryCastEvilEyes() {
      const {
        localCountry = 'usa',
        localGender = 'male',
        localVehicleId,
        localPlayerId,
        remotePlayersRef,
      } = propsRef.current;
      if (localCountry !== 'algeria' || isThirdPersonVehicle(localVehicleId) || sim.isFrozen) return;
      const selfPlayer = remotePlayersRef.current.find((p) => p.id === localPlayerId);
      const readyAt = Math.max(sim.localEvilEyeReadyAt, selfPlayer?.evilEyeReadyAt || 0);
      const nowMs = Date.now();
      if (nowMs < readyAt) return;

      sim.localEvilEyeReadyAt = nowMs + EVIL_EYES_COOLDOWN_MS;
      sim.lastHudSync = 0;
      soundEngine.playEvilEyesCast(selfPlayer?.gender || localGender, 1);
      sim.trauma = Math.min(1, sim.trauma + 0.2);

      camera.getWorldDirection(_forward);
      _v1.copy(camera.position).addScaledVector(_forward, 1.15);
      computeCrosshairAimPoint(EVIL_EYES_RANGE, _v3);
      _v2.subVectors(_v3, _v1).normalize();

      spawnParticles(_v1.x, _v1.y - 0.15, _v1.z, 6, 4.2, 0xbae6fd, 0.16, 0.45);
      spawnEvilEyeOrb({
        ox: _v1.x,
        oy: _v1.y,
        oz: _v1.z,
        dx: _v2.x,
        dy: _v2.y,
        dz: _v2.z,
        casterId: localPlayerId || 'local',
        isLocalOwned: true,
      });
      propsRef.current.onCastEvilEyes(_v1.x, _v1.y, _v1.z, _v2.x, _v2.y, _v2.z);
    }

    function recallChinaDog() {
      if (!sim.dogActive) return;
      sim.dogActive = false;
      sim.lastHudSync = 0;
      ensureLocalDogMesh(false);
      propsRef.current.onEndChinaDog();
    }

    function tryShootRobotDog() {
      if (!sim.dogActive || sim.isFrozen || propsRef.current.respawning) return;
      const now = performance.now();
      if (now - sim.dogLastShotAt < CHINA_ROBOT_DOG_FIRE_RATE_MS) return;
      sim.dogLastShotAt = now;
      soundEngine.playWeaponFire('qbz191', 'none');

      const muzzleAnchor = localDogGroup?.getObjectByName('muzzle');
      if (muzzleAnchor) {
        muzzleAnchor.getWorldPosition(_v1);
      } else {
        _v1.set(sim.dogX - Math.sin(sim.dogYaw) * 0.6, sim.dogY + 0.72, sim.dogZ - Math.cos(sim.dogYaw) * 0.6);
      }

      computeCrosshairAimPoint(180, _v3);
      _v2.subVectors(_v3, _v1).normalize();
      triggerMuzzleFlash(_v1, false);
      spawnBallisticProjectile({
        ox: _v1.x,
        oy: _v1.y,
        oz: _v1.z,
        dx: _v2.x,
        dy: _v2.y,
        dz: _v2.z,
        weaponId: 'qbz191',
        vehicleId: 'none',
        fromDog: true,
        isLocalOwned: true,
      });

      propsRef.current.onFireChinaDog({
        ox: _v1.x,
        oy: _v1.y,
        oz: _v1.z,
        dx: _v2.x,
        dy: _v2.y,
        dz: _v2.z,
      });
    }

    function tryActivateCountrySpecial() {
      const { localCountry = 'usa', localVehicleId, localPlayerId, remotePlayersRef } = propsRef.current;
      if (isThirdPersonVehicle(localVehicleId) || sim.isFrozen || propsRef.current.respawning) return;
      if (localCountry === 'algeria') {
        tryCastEvilEyes();
        return;
      }
      if (sim.fpvActive) {
        detonateUkFpv(false);
        return;
      }
      if (sim.dogActive) {
        recallChinaDog();
        return;
      }

      const selfPlayer = remotePlayersRef.current.find((p) => p.id === localPlayerId);
      const readyAt = Math.max(sim.localSpecialReadyAt, selfPlayer?.specialReadyAt || 0);
      const nowMs = Date.now();
      if (nowMs < readyAt) return;

      if (localCountry === 'usa') {
        sim.tacMode = sim.tacMode === 'usa_uav' ? 'none' : 'usa_uav';
        if (sim.tacMode !== 'none') {
          sim.ads = false;
          document.exitPointerLock?.();
          soundEngine.playTacTabletOpen();
        }
        sim.lastHudSync = 0;
        return;
      }

      if (localCountry === 'russia') {
        sim.tacMode = sim.tacMode === 'russia_sat' ? 'none' : 'russia_sat';
        if (sim.tacMode !== 'none') {
          sim.satX = 0;
          sim.satZ = 0;
          sim.satHeight = 255;
          propsRef.current.touchInputRef.current.satPanX = 0;
          propsRef.current.touchInputRef.current.satPanY = 0;
          propsRef.current.touchInputRef.current.satStepX = 0;
          propsRef.current.touchInputRef.current.satStepZ = 0;
          propsRef.current.touchInputRef.current.satZoomDelta = 0;
          propsRef.current.touchInputRef.current.satResetPressed = false;
          sim.ads = false;
          document.exitPointerLock?.();
          soundEngine.playTacTabletOpen();
        }
        sim.lastHudSync = 0;
        return;
      }

      if (localCountry === 'china') {
        sim.localSpecialReadyAt = nowMs + COUNTRY_SPECIAL_COOLDOWN_MS;
        sim.crouched = true;
        sim.ads = false;
        const fwdX = -Math.sin(sim.yaw);
        const fwdZ = -Math.cos(sim.yaw);
        const resolved = resolvePlayerWorldCollision(sim.x + fwdX * 2.2, sim.z + fwdZ * 2.2, 0.56, getActiveColliders(), sim.y);
        sim.dogActive = true;
        sim.dogX = resolved.x;
        sim.dogZ = resolved.z;
        sim.dogY = groundHeightAt(resolved.x, resolved.z);
        sim.dogVy = 0;
        sim.dogYaw = sim.yaw;
        sim.dogPitch = 0;
        sim.dogMoving = false;
        sim.dogWalkPhase = 0;
        sim.dogStartedAt = nowMs;
        sim.dogExpiresAt = nowMs + CHINA_ROBOT_DOG_DURATION_MS;
        sim.lastHudSync = 0;
        snapDogCamera = true;
        soundEngine.playHumanoidDeploy();
        propsRef.current.onSummonChinaDog();
        return;
      }

      if (localCountry === 'uk') {
        sim.localSpecialReadyAt = nowMs + COUNTRY_SPECIAL_COOLDOWN_MS;
        sim.crouched = true;
        sim.ads = false;
        sim.fpvActive = true;
        sim.fpvX = sim.x;
        sim.fpvY = groundHeightAt(sim.x, sim.z) + 6.2;
        sim.fpvZ = sim.z;
        sim.fpvYaw = sim.yaw;
        sim.fpvPitch = 0.05;
        sim.fpvRoll = 0;
        sim.fpvSpeed = UK_FPV_SPEED * 0.62;
        sim.fpvStartedAt = nowMs;
        sim.fpvExpiresAt = nowMs + UK_FPV_MAX_DURATION_MS;
        sim.lastHudSync = 0;
        soundEngine.playFpvDroneArm();
        propsRef.current.onLaunchUkFpv();
      }
    }

    function deployLocalFlares() {
      const { localVehicleId, respawning, localPlayerId } = propsRef.current;
      if (!canVehicleDeployFlares(localVehicleId) || sim.isFrozen || respawning) return;
      const nowMs = Date.now();
      if (nowMs < sim.flareReadyAt) return;
      sim.flaresUntil = nowMs + FLARE_DURATION_MS;
      sim.flareReadyAt = nowMs + FLARE_COOLDOWN_MS;
      sim.flareBurstUntil = nowMs + 650;
      const selfPl = propsRef.current.remotePlayersRef.current.find((p) => p.id === localPlayerId);
      if (selfPl) selfPl.flaresUntil = sim.flaresUntil;
      soundEngine.playFlareDeploy(1.0);
      spawnFlareVolleyParticles(vehicleState.x, vehicleState.y, vehicleState.z, vehicleState.yaw);
      sim.lastHudSync = 0;
      propsRef.current.onDeployFlares?.(sim.flaresUntil);
    }

    function gatherAaCandidates() {
      const localId = propsRef.current.localPlayerId;
      const out: Array<{
        id: string;
        vehicleId: VehicleId;
        x: number;
        y: number;
        z: number;
        vx: number;
        vy: number;
        vz: number;
        alive: boolean;
      }> = [];
      for (const rp of propsRef.current.remotePlayersRef.current) {
        if (rp.id === localId || !rp.alive || !isAerialVehicle(rp.vehicleId)) continue;
        const rm = remoteMeshes.get(rp.id);
        out.push({
          id: rp.id,
          vehicleId: rp.vehicleId,
          x: rm ? rm.group.position.x : rp.x,
          y: (rm ? rm.group.position.y : rp.y) + 0.5,
          z: rm ? rm.group.position.z : rp.z,
          vx: rp.vx || 0,
          vy: rp.vy || 0,
          vz: rp.vz || 0,
          alive: true,
        });
      }
      for (const dr of propsRef.current.fpvDronesRef.current) {
        if (dr.ownerId === localId) continue;
        const dm = fpvDroneMeshes.get(dr.id);
        const dv = fpvDroneVel.get(dr.id);
        out.push({
          id: dr.id,
          vehicleId: 'kamikaze_drone',
          x: dm ? dm.position.x : dr.x,
          y: dm ? dm.position.y : dr.y,
          z: dm ? dm.position.z : dr.z,
          vx: dv?.vx || 0,
          vy: dv?.vy || 0,
          vz: dv?.vz || 0,
          alive: true,
        });
      }
      return out;
    }

    function tryFireSecondaryMissile() {
      const { localVehicleId } = propsRef.current;
      if (!isThirdPersonVehicle(localVehicleId) || sim.isFrozen || propsRef.current.respawning) return;
      const vSpec = VEHICLES[localVehicleId];
      if (vSpec.isKamikaze) {
        tryShoot(true);
        return;
      }
      if (localVehicleId === 'nuclear_truck') {
        if (propsRef.current.wwiiiState?.active || propsRef.current.wwiiiState?.launching || sim.missileAmmo <= 0) {
          return;
        }
        sim.tacMode = 'admin_nuke_sat';
        sim.satX = 0;
        sim.satZ = 0;
        sim.satHeight = 255;
        propsRef.current.touchInputRef.current.satPanX = 0;
        propsRef.current.touchInputRef.current.satPanY = 0;
        propsRef.current.touchInputRef.current.satStepX = 0;
        propsRef.current.touchInputRef.current.satStepZ = 0;
        propsRef.current.touchInputRef.current.satZoomDelta = 0;
        propsRef.current.touchInputRef.current.satResetPressed = false;
        sim.ads = false;
        document.exitPointerLock?.();
        soundEngine.playTacTabletOpen();
        sim.lastHudSync = 0;
        return;
      }
      if (vSpec.missileCapacity <= 0 || sim.missileAmmo <= 0) return;

      const now = performance.now();
      sim.missileAmmo -= 1;
      if (sim.missileNextRechargeAt === 0) {
        sim.missileNextRechargeAt = now + vSpec.missileCooldownMs;
      }
      sim.lastShotAt = now;
      sim.lastHudSync = 0;

      if (isBomberVehicle(localVehicleId)) {
        // Su-30 Flanker drops gravity-falling bombs from belly bomb bay (does NOT launch missiles)
        soundEngine.playBombDrop();
        sim.trauma = Math.min(1, sim.trauma + 0.25);
        const releaseY = Math.max(groundHeightAt(sim.x, sim.z) + 0.85, sim.y - 1.35);
        _v1.set(sim.x, releaseY, sim.z);
        const bombVel = computeSu30BombReleaseVelocity(
          sim.vx,
          sim.vy,
          sim.vz,
          -Math.sin(vehicleState.yaw),
          -Math.cos(vehicleState.yaw)
        );
        const bombSpeed = Math.hypot(bombVel.vx, bombVel.vy, bombVel.vz) || 26;
        _v2.set(bombVel.vx / bombSpeed, bombVel.vy / bombSpeed, bombVel.vz / bombSpeed);

        spawnBallisticProjectile({
          ox: _v1.x,
          oy: _v1.y,
          oz: _v1.z,
          dx: _v2.x,
          dy: _v2.y,
          dz: _v2.z,
          weaponId: 'aa',
          vehicleId: localVehicleId,
          ammoVisualStyle: vSpec.ammoVisualStyle,
          explosionStyle: vSpec.explosionStyle,
          isLocalOwned: true,
          isSecondary: true,
          isBomb: true,
          projectileSpeed: bombSpeed,
        });

        propsRef.current.onSendFire({
          weaponId: 'aa',
          ammoVisualStyle: vSpec.ammoVisualStyle,
          isSecondary: true,
          isBomb: true,
          projectileSpeed: bombSpeed,
          ox: _v1.x,
          oy: _v1.y,
          oz: _v1.z,
          dx: _v2.x,
          dy: _v2.y,
          dz: _v2.z,
        });
        return;
      }

      if (localVehicleId === 't90' || localVehicleId === 'gendarmerie_4x4') {
        soundEngine.playTankCannon();
      } else {
        soundEngine.playMissileLaunch();
      }
      sim.trauma = Math.min(1, sim.trauma + 0.44);

      const mAnchor =
        localVehicleGroup?.getObjectByName('missileMuzzle') ||
        localVehicleGroup?.getObjectByName('muzzle');
      if (mAnchor) {
        mAnchor.getWorldPosition(_v1);
      } else {
        camera.getWorldDirection(_forward);
        _v1.set(sim.x, sim.y - 0.3, sim.z).addScaledVector(_forward, 2.4);
      }

      computeCrosshairAimPoint(320, _v3);
      _v2.subVectors(_v3, _v1).normalize();

      triggerMuzzleFlash(_v1, true);
      spawnParticles(_v1.x, _v1.y, _v1.z, 12, 7, vSpec.explosionStyle === 'electric_blue' ? 0x38bdf8 : 0xf1f5f9, 1.15, 1.2);
      spawnBallisticProjectile({
        ox: _v1.x,
        oy: _v1.y,
        oz: _v1.z,
        dx: _v2.x,
        dy: _v2.y,
        dz: _v2.z,
        weaponId: 'aa',
        vehicleId: localVehicleId,
        ammoVisualStyle: vSpec.ammoVisualStyle,
        explosionStyle: vSpec.explosionStyle,
        isLocalOwned: true,
        isSecondary: true,
      });

      propsRef.current.onSendFire({
        weaponId: 'aa',
        ammoVisualStyle: vSpec.ammoVisualStyle,
        isSecondary: true,
        ox: _v1.x,
        oy: _v1.y,
        oz: _v1.z,
        dx: _v2.x,
        dy: _v2.y,
        dz: _v2.z,
      });
    }

    function tryShoot(isInitialClick: boolean) {
      if (sim.isFrozen || propsRef.current.respawning) return;
      if (sim.dogActive) {
        tryShootRobotDog();
        return;
      }
      const { localWeaponId, localVehicleId, localCountry = 'usa' } = propsRef.current;
      const now = performance.now();

      if (isThirdPersonVehicle(localVehicleId)) {
        const vSpec = VEHICLES[localVehicleId];
        if (now - sim.lastShotAt < vSpec.fireRateMs) return;
        sim.lastShotAt = now;
        soundEngine.playWeaponFire(localWeaponId, localVehicleId);
        sim.trauma = Math.min(1, sim.trauma + 0.24);

        if (vSpec.isKamikaze) {
          spawnMultiStageExplosion(sim.x, sim.y + 0.5, sim.z, vSpec.splashRadius, vSpec.explosionStyle || 'standard');
          propsRef.current.onSendExplosion(
            sim.x,
            sim.y,
            sim.z,
            vSpec.splashRadius,
            'rpg',
            false,
            vSpec.explosionStyle || 'standard'
          );
          return;
        }

        const muzzleAnchor = localVehicleGroup?.getObjectByName('muzzle');
        if (muzzleAnchor) {
          muzzleAnchor.getWorldPosition(_v1);
        } else {
          camera.getWorldDirection(_forward);
          _v1.set(sim.x, sim.y, sim.z).addScaledVector(_forward, 2.2);
        }

        computeCrosshairAimPoint(270, _v3);
        _v2.subVectors(_v3, _v1).normalize();

        triggerMuzzleFlash(_v1, vSpec.ammoVisualStyle !== 'rifle');
        spawnBallisticProjectile({
          ox: _v1.x,
          oy: _v1.y,
          oz: _v1.z,
          dx: _v2.x,
          dy: _v2.y,
          dz: _v2.z,
          weaponId: vSpec.ammoVisualStyle === 'rifle' ? 'm4' : 'rpg',
          vehicleId: localVehicleId,
          ammoVisualStyle: vSpec.ammoVisualStyle,
          explosionStyle: vSpec.explosionStyle,
          isLocalOwned: true,
          isSecondary: false,
        });

        propsRef.current.onSendFire({
          weaponId: vSpec.ammoVisualStyle === 'rifle' ? 'm4' : 'rpg',
          ammoVisualStyle: vSpec.ammoVisualStyle,
          isSecondary: false,
          ox: _v1.x,
          oy: _v1.y,
          oz: _v1.z,
          dx: _v2.x,
          dy: _v2.y,
          dz: _v2.z,
        });
        return;
      }

      const activeWeaponId = isWeaponAllowedForCountry(localCountry, localWeaponId)
        ? localWeaponId
        : getDefaultWeaponForCountry(localCountry);
      const spec = WEAPONS[activeWeaponId];
      const semiAuto =
        isSniperWeapon(activeWeaponId) ||
        activeWeaponId === 'shotgun' ||
        activeWeaponId === 'saiga12' ||
        activeWeaponId === 'm1014' ||
        activeWeaponId === 'qbs09' ||
        activeWeaponId === 'l128a1' ||
        activeWeaponId === 'rpg' ||
        activeWeaponId === 'pf89' ||
        activeWeaponId === 'nlaw' ||
        activeWeaponId === 'aa' ||
        activeWeaponId === 'igla' ||
        activeWeaponId === 'qw2' ||
        activeWeaponId === 'starstreak' ||
        activeWeaponId === 'mine' ||
        activeWeaponId === 'potato' ||
        activeWeaponId === 'smoke' ||
        activeWeaponId === 'grenade';

      if (!isInitialClick && semiAuto) {
        return;
      }
      if (!spec.infiniteAmmo && now < sim.reloadingUntil) return;
      if (now - sim.lastShotAt < spec.fireRateMs) return;
      if (!spec.infiniteAmmo && sim.ammoMap[activeWeaponId] <= 0) {
        if (sim.reserveMap[activeWeaponId] > 0) {
          startReload();
        }
        return;
      }

      sim.lastShotAt = now;
      if (!spec.infiniteAmmo) {
        sim.ammoMap[activeWeaponId] -= 1;
      }
      soundEngine.playWeaponFire(activeWeaponId, 'none');

      const crouchFactor = sim.crouched || keys.has('ControlLeft') ? 0.58 : 1;
      const adsFactor = sim.ads ? (isSniperWeapon(activeWeaponId) ? 0.05 : 0.38) : 1;
      const isThrowableItem = activeWeaponId === 'potato' || isGrenadeThrowable(activeWeaponId);
      const isHeavyGun = isSniperWeapon(activeWeaponId) || (!isThrowableItem && spec.splashRadius > 0);
      const recoilWeight =
        (activeWeaponId === 'barrett' || (!isThrowableItem && spec.splashRadius > 0)
          ? 0.055
          : isSniperWeapon(activeWeaponId)
          ? 0.045
          : isThrowableItem
          ? 0.012
          : 0.015) * crouchFactor;
      sim.recoilPitch += recoilWeight;
      sim.recoilKickZ = Math.min(0.14, sim.recoilKickZ + 0.072);
      sim.trauma = Math.min(1, sim.trauma + (!isThrowableItem && spec.splashRadius > 0 ? 0.44 : isThrowableItem ? 0.06 : 0.17));

      if (activeWeaponId === 'mine') {
        camera.getWorldDirection(_forward);
        const rawMx = sim.x + _forward.x * 2.25;
        const rawMz = sim.z + _forward.z * 2.25;
        const resolvedMine = resolvePlayerWorldCollision(rawMx, rawMz, 0.35, getActiveColliders());
        propsRef.current.onPlaceMine(resolvedMine.x, resolvedMine.z);
        spawnParticles(
          resolvedMine.x,
          groundHeightAt(resolvedMine.x, resolvedMine.z) + 0.2,
          resolvedMine.z,
          5,
          3,
          0xef4444,
          0.45
        );
        return;
      }

      camera.updateMatrixWorld(true);
      currentWeaponVm?.updateMatrixWorld(true);
      const isBlindFiring = isBlindFireStance(
        sanitizePeekStanceForWeapon(sim.peekInput.stance, activeWeaponId)
      );
      const muzzleAnchor = currentWeaponVm?.getObjectByName('muzzle');
      if (muzzleAnchor && currentWeaponVm?.visible) {
        muzzleAnchor.getWorldPosition(_v1);
      } else {
        camera.getWorldDirection(_forward);
        _v1.copy(camera.position).addScaledVector(_forward, 0.9);
      }

      if (isBlindFiring) {
        // Blind-fire shoots downrange from the extended weapon muzzle around the corner (never through the cover wall in front of the tucked face)
        _forward.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
        _raycaster.set(_v1, _forward);
        _raycaster.far = spec.range;
        const blindObjs: THREE.Object3D[] = [...worldCollidableMeshes];
        for (const [pid, entry] of remoteMeshes.entries()) {
          if (pid === propsRef.current.localPlayerId || !entry.group.visible) continue;
          blindObjs.push(entry.group);
        }
        const blindHits = _raycaster.intersectObjects(blindObjs, true);
        if (blindHits.length > 0 && blindHits[0].distance > 0.35) {
          _v3.copy(blindHits[0].point);
        } else {
          _v3.copy(_v1).addScaledVector(_forward, spec.range);
        }
      } else {
        computeCrosshairAimPoint(spec.range, _v3);
      }
      if (!isThrowableItem) {
        if (currentWeaponVm?.visible) {
          triggerMuzzleFlash(_v1, isHeavyGun);
        } else {
          muzzleLight.position.copy(_v1);
          muzzleLight.intensity = 3.8;
          muzzleFlashUntil = performance.now() + 50;
        }
      }

      // Eject spinning brass shell casing for ballistic firearms
      if (spec.splashRadius === 0 && !isThrowableItem) {
        _right.set(Math.cos(sim.yaw), 0, -Math.sin(sim.yaw)).normalize();
        ejectBrassShell(
          _shellSpawnPos.copy(_v1).addScaledVector(_right, 0.08).addScaledVector(_forward, -0.25),
          _right
        );
      }

      const blindSpreadMult = isBlindFiring ? 1.55 : 1;
      const effectiveSpread = spec.spread * crouchFactor * adsFactor * blindSpreadMult;
      _v2.subVectors(_v3, _v1).normalize();
      if (activeWeaponId === 'potato') {
        _v2.y += 0.08;
        _v2.normalize();
      } else if (isGrenadeThrowable(activeWeaponId)) {
        _v2.y += 0.22;
        _v2.normalize();
      }
      const aaLockedTarget = isHomingAaWeapon(activeWeaponId)
        ? acquireAaTarget(
            { x: _v1.x, y: _v1.y, z: _v1.z },
            { dx: _v2.x, dy: _v2.y, dz: _v2.z },
            gatherAaCandidates()
          )
        : null;
      for (let p = 0; p < spec.pellets; p++) {
        const dx = _v2.x + (Math.random() - 0.5) * effectiveSpread;
        const dy = _v2.y + (Math.random() - 0.5) * effectiveSpread;
        const dz = _v2.z + (Math.random() - 0.5) * effectiveSpread;
        const inv = 1 / Math.hypot(dx, dy, dz);
        spawnBallisticProjectile({
          ox: _v1.x,
          oy: _v1.y,
          oz: _v1.z,
          dx: dx * inv,
          dy: dy * inv,
          dz: dz * inv,
          weaponId: activeWeaponId,
          vehicleId: 'none',
          isLocalOwned: true,
          homingTargetId: aaLockedTarget?.id,
        });
      }

      propsRef.current.onSendFire({
        weaponId: activeWeaponId,
        homingTargetId: aaLockedTarget?.id,
        ox: _v1.x,
        oy: _v1.y,
        oz: _v1.z,
        dx: _v2.x,
        dy: _v2.y,
        dz: _v2.z,
      });
    }

    function tryEatPotato() {
      if (sim.isFrozen || propsRef.current.respawning || sim.dogActive || sim.fpvActive || sim.tacMode !== 'none') return;
      const { localWeaponId, localVehicleId, localCountry = 'usa' } = propsRef.current;
      const activeWeaponId = isWeaponAllowedForCountry(localCountry, localWeaponId)
        ? localWeaponId
        : getDefaultWeaponForCountry(localCountry);
      if (
        !canEatPotatoHeal({
          country: localCountry,
          vehicleId: localVehicleId,
          weaponId: activeWeaponId,
          alive: true,
          frozen: sim.isFrozen,
        })
      ) {
        return;
      }
      const now = performance.now();
      if (now - sim.lastPotatoEatAt < POTATO_EAT_COOLDOWN_MS) return;
      sim.lastPotatoEatAt = now;
      sim.potatoBiteUntil = now + 340;
      sim.ads = false;
      sim.recoilPitch -= 0.014;
      soundEngine.playEatPotato();
      camera.getWorldDirection(_forward);
      _v1.copy(camera.position).addScaledVector(_forward, 0.52);
      _v1.y -= 0.22;
      spawnParticles(_v1.x, _v1.y, _v1.z, 5, 1.5, 0xd9a05b, 0.08, 0.38);
      propsRef.current.onEatPotato?.();
      sim.lastHudSync = 0;
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('pointerlockchange', onPointerLockChange);

    let lastW = initW;
    let lastH = initH;
    let disposed = false;

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      skyDome.position.copy(camera.position);
      renderScene();
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let prevTime = performance.now();
    let fpsFrames = 0;
    let fpsWindowStart = prevTime;

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function animateVehicleParts(
      group: THREE.Group,
      dt: number,
      now: number,
      opts?: {
        throttle: number;
        afterburner: boolean;
        wheelAngle: number;
        steerAngle: number;
        nukeExpended?: boolean;
      }
    ) {
      const thr = opts ? opts.throttle : 0.65;
      const ab = opts ? opts.afterburner : false;

      const rotor = group.getObjectByName('rotor');
      const rotorCross = group.getObjectByName('rotorCross');
      const tailRotor = group.getObjectByName('tailRotor');
      const rotorSpin = dt * (18 + thr * 14);
      if (rotor) rotor.rotation.y += rotorSpin;
      if (rotorCross) rotorCross.rotation.y += rotorSpin;
      if (tailRotor) tailRotor.rotation.x += rotorSpin * 1.25;

      const propRear = group.getObjectByName('propRear');
      if (propRear) propRear.rotation.z += dt * (24 + thr * 18);

      for (let i = 0; i < 4; i++) {
        const prop = group.getObjectByName(`prop${i}`);
        if (prop) prop.rotation.y += dt * (28 + thr * 20);
      }
      for (let i = 0; i < 12; i++) {
        const wheel = group.getObjectByName(`wheel${i}`);
        if (wheel) {
          if (opts) wheel.rotation.x = opts.wheelAngle;
          else wheel.rotation.x -= dt * 10;
        }
      }
      const steerFL = group.getObjectByName('steerFL');
      const steerFR = group.getObjectByName('steerFR');
      if (steerFL && opts) steerFL.rotation.y = opts.steerAngle;
      if (steerFR && opts) steerFR.rotation.y = opts.steerAngle;

      for (const pName of ['icbmPayload', 'icbmWarheadVisual', 'icbmHazardBand', 'icbmNoseVisual']) {
        const icbmPart = group.getObjectByName(pName);
        if (icbmPart) {
          icbmPart.visible = !opts?.nukeExpended;
        }
      }

      const pulse = (ab ? 1.35 : 0.65 + thr * 0.55) + Math.sin(now * 0.05) * 0.18;
      for (const bName of ['burnerL', 'burnerR', 'burnerC']) {
        const b = group.getObjectByName(bName);
        if (b) b.scale.set(ab ? 1.18 : 0.92, pulse, ab ? 1.18 : 0.92);
      }

      const strobeBlue = group.getObjectByName('strobeBlue') as THREE.Mesh | undefined;
      const strobeRed = group.getObjectByName('strobeRed') as THREE.Mesh | undefined;
      const strobeBlueGlow = group.getObjectByName('strobeBlueGlow') as THREE.Sprite | undefined;
      const strobeRedGlow = group.getObjectByName('strobeRedGlow') as THREE.Sprite | undefined;
      if (strobeBlue && strobeRed) {
        const strobePhase = Math.floor(now / 140) % 4;
        const blueOn = strobePhase === 0 || strobePhase === 1;
        const redOn = strobePhase === 2 || strobePhase === 3;
        (strobeBlue.material as THREE.MeshStandardMaterial).emissiveIntensity = blueOn ? 3.2 : 0.45;
        (strobeRed.material as THREE.MeshStandardMaterial).emissiveIntensity = redOn ? 3.2 : 0.45;
        if (strobeBlueGlow) strobeBlueGlow.visible = blueOn;
        if (strobeRedGlow) strobeRedGlow.visible = redOn;
      }
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const rawDt = (now - prevTime) / 1000;
      prevTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      fpsFrames += 1;
      const fpsElapsed = now - fpsWindowStart;
      if (fpsElapsed >= 500) {
        sim.fps = Math.max(1, Math.round((fpsFrames * 1000) / fpsElapsed));
        fpsFrames = 0;
        fpsWindowStart = now;
      } else if (sim.fps === 0 && rawDt > 0 && fpsFrames >= 2) {
        sim.fps = Math.max(1, Math.min(240, Math.round(1 / Math.max(0.004, rawDt))));
      }

      const {
        phase,
        localPlayerId,
        localVehicleId,
        localWeaponId,
        localCountry = 'usa',
        remotePlayersRef,
        minesRef,
        pickupsRef,
        netEventsRef,
        matchWinnerActive,
        modalOpen,
        touchInputRef,
        pendingSpawnRef,
      } = propsRef.current;

      syncVehicleStateOnSwap(localVehicleId);

      // Apply pending server spawn/respawn
      if (pendingSpawnRef.current) {
        const sp = pendingSpawnRef.current as { x: number; y: number; z: number; yaw: number; isRespawn?: boolean };
        sim.x = sp.x;
        sim.y = sp.y;
        sim.z = sp.z;
        sim.yaw = sp.yaw;
        if (sp.isRespawn) {
          sim.pitch = 0;
          sim.bankRoll = 0;
          sim.turretYaw = 0;
          sim.mouseTurretDelta = 0;
          sim.vx = 0;
          sim.vy = 0;
          sim.vz = 0;
          sim.dyingStartedAt = 0;
          sim.dogActive = false;
          sim.fpvActive = false;
          clearPeekState();
          sim.localFrozenUntil = 0;
          sim.flaresUntil = 0;
          sim.flareReadyAt = 0;
          sim.flareBurstUntil = 0;
          sim.isFrozen = false;
          Object.assign(
            vehicleState,
            createInitialVehicleState(localVehicleId, sim.x, sim.y, sim.z, sim.yaw)
          );
          sim.missileAmmo = VEHICLES[localVehicleId].missileCapacity;
          sim.missileNextRechargeAt = 0;
          resetWeaponInventory();
        } else {
          vehicleState.x = sp.x;
          vehicleState.y = sp.y;
          vehicleState.z = sp.z;
          vehicleState.yaw = sp.yaw;
          vehicleState.turretYaw = 0;
          sim.turretYaw = 0;
          sim.mouseTurretDelta = 0;
          sim.vx = 0;
          sim.vz = 0;
          sim.dyingStartedAt = 0;
          sim.tacMode = 'none';
          sim.fpvActive = false;
          sim.dogActive = false;
          sim.crouched = false;
          sim.ads = false;
          sim.localFrozenUntil = 0;
          sim.flaresUntil = 0;
          sim.flareReadyAt = 0;
          sim.flareBurstUntil = 0;
          sim.localSpecialReadyAt = 0;
          sim.localEvilEyeReadyAt = 0;
          sim.isFrozen = false;
          clearPeekState();
          sim.missileAmmo = VEHICLES[localVehicleId].missileCapacity;
          sim.missileNextRechargeAt = 0;
          resetWeaponInventory();
        }
        snapChaseCamera = true;
        snapDogCamera = true;
        pendingSpawnRef.current = null;
      }

      // Decay Muzzle Flash Light
      if (now > muzzleFlashUntil) {
        muzzleLight.intensity = 0;
        muzzleFlashMesh.visible = false;
      }

      // Drain incoming multiplayer gunfire, explosions & Evil Eyes casts
      while (netEventsRef.current.length > 0) {
        const ev = netEventsRef.current.shift()!;
        if (ev.kind === 'fire') {
          if (ev.weaponId !== 'potato' && !isGrenadeThrowable(ev.weaponId) && !ev.isBomb) {
            spawnParticles(ev.ox, ev.oy, ev.oz, 5, 4.5, 0xfbbf24, 0.55, 0.8);
          }
          const fireDist = Math.hypot(ev.ox - sim.x, ev.oy - sim.y, ev.oz - sim.z);
          if (fireDist < 220) {
            const distGain = Math.max(0.06, Math.min(0.92, 1 - fireDist / 220));
            if (ev.isBomb) {
              soundEngine.playBombDrop(distGain);
            } else {
              soundEngine.playWeaponFire(ev.weaponId, ev.vehicleId, distGain * distGain);
            }
          }
          spawnBallisticProjectile({
            ox: ev.ox,
            oy: ev.oy,
            oz: ev.oz,
            dx: ev.dx,
            dy: ev.dy,
            dz: ev.dz,
            weaponId: ev.weaponId,
            vehicleId: ev.vehicleId,
            ammoVisualStyle: ev.ammoVisualStyle,
            fromDog: ev.fromDog,
            isLocalOwned: false,
            isSecondary: ev.isSecondary,
            isBomb: ev.isBomb,
            projectileSpeed: ev.projectileSpeed,
            homingTargetId: ev.homingTargetId,
          });
        } else if (ev.kind === 'flares_deployed') {
          const flDist = Math.hypot(ev.x - sim.x, ev.y - sim.y, ev.z - sim.z);
          if (flDist < 240) {
            const flGain = Math.max(0.08, Math.min(0.95, 1 - flDist / 240));
            soundEngine.playFlareDeploy(flGain);
          }
          spawnFlareVolleyParticles(ev.x, ev.y, ev.z, ev.yaw);
          const targetRp = propsRef.current.remotePlayersRef.current.find((pl) => pl.id === ev.playerId);
          if (targetRp) {
            targetRp.flaresUntil = ev.flaresUntil;
          }
        } else if (ev.kind === 'explosion') {
          if (ev.style === 'smoke') {
            const smokeDist = Math.hypot(ev.x - sim.x, ev.y - sim.y, ev.z - sim.z);
            if (smokeDist < 130) {
              soundEngine.playSmokeHiss(Math.max(0.08, 1 - smokeDist / 130));
            }
            spawnSmokeCloud(ev.x, Math.max(groundHeightAt(ev.x, ev.z) + 0.1, ev.y), ev.z, ev.radius);
          } else {
            const expScale = Math.max(0.75, ev.radius / 7);
            soundEngine.playExplosion(expScale);
            spawnMultiStageExplosion(ev.x, ev.y + 0.35, ev.z, ev.radius, ev.style || 'standard');
            const dist = Math.hypot(ev.x - sim.x, ev.z - sim.z);
            const traumaDist = Math.max(45, ev.radius * 2.5);
            if (dist < traumaDist) {
              sim.trauma = Math.min(1, sim.trauma + (1 - dist / traumaDist) * 0.65);
            }
          }
        } else if (ev.kind === 'evil_eyes_cast') {
          const caster = propsRef.current.remotePlayersRef.current.find((p) => p.id === ev.casterId);
          const castGender = ev.casterGender || caster?.gender || 'male';
          const castDist = Math.hypot(ev.ox - sim.x, ev.oy - sim.y, ev.oz - sim.z);
          if (castDist < 120) {
            const distGain = Math.max(0.14, Math.min(1, 1 - castDist / 120));
            soundEngine.playEvilEyesCast(castGender, distGain);
          }
          spawnParticles(ev.ox, ev.oy - 0.15, ev.oz, 6, 4.2, 0xbae6fd, 0.16, 0.45);
          spawnEvilEyeOrb({
            ox: ev.ox,
            oy: ev.oy,
            oz: ev.oz,
            dx: ev.dx,
            dy: ev.dy,
            dz: ev.dz,
            casterId: ev.casterId,
            isLocalOwned: false,
          });
        } else if (ev.kind === 'player_frozen') {
          soundEngine.playEvilEyesFreeze();
          if (ev.targetId === localPlayerId) {
            sim.localFrozenUntil = ev.frozenUntil;
          }
          const frozenEntry = remoteMeshes.get(ev.targetId);
          if (frozenEntry) {
            spawnParticles(
              frozenEntry.group.position.x,
              frozenEntry.group.position.y + 1.2,
              frozenEntry.group.position.z,
              18,
              7,
              0x38bdf8,
              0.9,
              1.1
            );
          }
        } else if (ev.kind === 'supply_collected') {
          soundEngine.playPickup();
          if (ev.refillAll || ev.supplyType === 'ammo') {
            refillWeaponInventory();
          }
          sim.lastHudSync = 0;
        } else if (ev.kind === 'f35_airstrike') {
          spawnF35AirstrikeVisual(ev.tx, ev.ty, ev.tz, ev.approachYaw);
        } else if (ev.kind === 'cruise_missile_strike') {
          spawnCruiseMissileVisual(ev.tx, ev.ty, ev.tz);
        } else if (ev.kind === 'dog_started') {
          soundEngine.playHumanoidDeploy();
          sim.dogActive = true;
          sim.crouched = true;
          sim.dogX = ev.dog.x;
          sim.dogY = ev.dog.y;
          sim.dogZ = ev.dog.z;
          sim.dogVy = 0;
          sim.dogYaw = ev.dog.yaw;
          sim.dogPitch = ev.dog.pitch || 0;
          sim.dogMoving = false;
          sim.dogWalkPhase = 0;
          sim.dogStartedAt = Date.now();
          sim.dogExpiresAt = ev.dog.expiresAt;
          snapDogCamera = true;
          sim.lastHudSync = 0;
        } else if (ev.kind === 'dog_ended') {
          sim.dogActive = false;
          sim.lastHudSync = 0;
        } else if (ev.kind === 'fpv_started') {
          sim.fpvActive = true;
          sim.crouched = true;
          sim.fpvX = ev.drone.x;
          sim.fpvY = ev.drone.y;
          sim.fpvZ = ev.drone.z;
          sim.fpvYaw = ev.drone.yaw;
          sim.fpvPitch = ev.drone.pitch;
          sim.fpvStartedAt = Date.now();
          sim.fpvExpiresAt = ev.drone.expiresAt;
          sim.lastHudSync = 0;
        } else if (ev.kind === 'fpv_ended') {
          sim.fpvActive = false;
          sim.lastHudSync = 0;
        } else if (ev.kind === 'nuclear_launched') {
          nukeFlightState.active = true;
          nukeFlightState.launcherId = ev.launcherId;
          nukeFlightState.ox = ev.originX;
          nukeFlightState.oy = ev.originY + 3.5;
          nukeFlightState.oz = ev.originZ;
          nukeFlightState.tx = ev.impactX;
          nukeFlightState.ty = ev.impactY;
          nukeFlightState.tz = ev.impactZ;
          nukeFlightState.launchAt = ev.launchAt;
          nukeFlightState.impactAt = ev.impactAt;
          snapNukeCamera = true;
          soundEngine.playNuclearLaunch();
        } else if (ev.kind === 'nuclear_detonated') {
          nukeFlightState.active = false;
          nukeFlightMesh.visible = false;
          mushroomRig.group.position.set(ev.impactX, groundHeightAt(ev.impactX, ev.impactZ), ev.impactZ);
          mushroomRig.startedAt = now;
          mushroomRig.active = true;
          sim.trauma = 1.0;
          soundEngine.playNuclearDetonation();
        } else if (ev.kind === 'wwiii_reset') {
          nukeFlightState.active = false;
          nukeFlightMesh.visible = false;
          mushroomRig.active = false;
          mushroomRig.group.visible = false;
          applyWorldFallout(false);
          sim.dyingStartedAt = 0;
          sim.localSpecialReadyAt = 0;
          sim.localEvilEyeReadyAt = 0;
          sim.localFrozenUntil = 0;
          sim.isFrozen = false;
          sim.tacMode = 'none';
          sim.dogActive = false;
          sim.fpvActive = false;
          sim.missileAmmo = VEHICLES[localVehicleId].missileCapacity;
          sim.missileNextRechargeAt = 0;
          sim.trauma = 0;
          clearPeekState();
          resetWeaponInventory();
          sim.lastHudSync = 0;
        }
      }

      // Sync WWIII fallout world, ICBM flight trajectory, mushroom cloud, crows & lighting
      const wwiiiStateProp = propsRef.current.wwiiiState;
      const wwiiiActive = Boolean(wwiiiStateProp?.active);
      if (wwiiiStateProp?.launching && !nukeFlightState.active && Date.now() < wwiiiStateProp.impactAt + 400) {
        nukeFlightState.active = true;
        nukeFlightState.launcherId = wwiiiStateProp.launcherId || '';
        nukeFlightState.ox = wwiiiStateProp.originX;
        nukeFlightState.oy = wwiiiStateProp.originY + 3.5;
        nukeFlightState.oz = wwiiiStateProp.originZ;
        nukeFlightState.tx = wwiiiStateProp.impactX;
        nukeFlightState.ty = wwiiiStateProp.impactY;
        nukeFlightState.tz = wwiiiStateProp.impactZ;
        nukeFlightState.launchAt = wwiiiStateProp.launchAt;
        nukeFlightState.impactAt = wwiiiStateProp.impactAt;
        snapNukeCamera = true;
      }

      updateOceanWaves(now * 0.001);
      applyWorldFallout(wwiiiActive);
      whiteboxGroup.visible = !wwiiiActive;
      whiteboxGroup.position.y = wwiiiActive ? -50 : groundHeightAt(WHITEBOX_POS.x, WHITEBOX_POS.z);

      if (wwiiiActive) {
        fogColor.setHex(0x9a3412);
        sunLight.color.setHex(0xff7b47);
        sunLight.intensity = 1.38;
        hemi.color.setHex(0xd97706);
        hemi.groundColor.setHex(0x271812);
        hemi.intensity = 0.58;
        rimLight.color.setHex(0xea580c);
        animateCrowFlock(crowFlock, now * 0.001);
        if (phase === 'playing' && !modalOpen && now - lastCrowSoundAt > 9500) {
          lastCrowSoundAt = now;
          soundEngine.playCrowCaw();
        }
      } else {
        fogColor.setHex(0x9ab8cf);
        sunLight.color.setHex(0xfff1d6);
        sunLight.intensity = 1.58;
        hemi.color.setHex(0xaad5f7);
        hemi.groundColor.setHex(0x2c3b24);
        hemi.intensity = 0.68;
        rimLight.color.setHex(0x93c5fd);
      }

      if (nukeFlightState.active) {
        const span = Math.max(1, nukeFlightState.impactAt - nukeFlightState.launchAt);
        const t = THREE.MathUtils.clamp((Date.now() - nukeFlightState.launchAt) / span, 0, 1);
        const mx = THREE.MathUtils.lerp(nukeFlightState.ox, nukeFlightState.tx, t);
        const mz = THREE.MathUtils.lerp(nukeFlightState.oz, nukeFlightState.tz, t);
        const my = THREE.MathUtils.lerp(nukeFlightState.oy, nukeFlightState.ty + 1.5, t) + Math.sin(t * Math.PI) * 58;

        const nt = Math.min(1, t + 0.02);
        const nmx = THREE.MathUtils.lerp(nukeFlightState.ox, nukeFlightState.tx, nt);
        const nmz = THREE.MathUtils.lerp(nukeFlightState.oz, nukeFlightState.tz, nt);
        const nmy = THREE.MathUtils.lerp(nukeFlightState.oy, nukeFlightState.ty + 1.5, nt) + Math.sin(nt * Math.PI) * 58;

        nukeFlightMesh.visible = true;
        nukeFlightMesh.position.set(mx, my, mz);
        nukeFlightMesh.lookAt(nmx, nmy, nmz);
        spawnParticles(mx, my, mz, 3, 5.2, 0xf97316, 1.35, 1.15);
        spawnParticles(mx, my, mz, 2, 2.6, 0xe2e8f0, 1.65, 1.6);

        if (Date.now() > nukeFlightState.impactAt + 900) {
          nukeFlightState.active = false;
          nukeFlightMesh.visible = false;
        }
      } else {
        nukeFlightMesh.visible = false;
      }

      animateMushroomCloudRig(mushroomRig, now);

      // Sync remote player meshes + velocity dead-reckoning + walk cycle + overhead nameplates + dying fall
      const nowMs = Date.now();
      const seenPlayers = new Set<string>();
      const remoteTargets: THREE.Object3D[] = [];
      for (const rp of remotePlayersRef.current) {
        if (rp.id === localPlayerId) continue;
        seenPlayers.add(rp.id);
        const sig = `${rp.gender}-${rp.country}-${rp.vehicleId}`;
        let entry = remoteMeshes.get(rp.id);
        if (!entry || entry.signature !== sig) {
          if (entry) scene.remove(entry.group);
          const group =
            rp.vehicleId !== 'none'
              ? createVehicleMesh(rp.vehicleId)
              : createOperativeMesh(rp.gender, rp.country);
          group.userData.playerId = rp.id;
          const frozenShell = createFrozenCrystalShell();
          frozenShell.visible = false;
          group.add(frozenShell);
          scene.add(group);
          entry = {
            group,
            signature: sig,
            hitFlashUntil: 0,
            walkPhase: 0,
            prevX: rp.x,
            prevZ: rp.z,
            prevAlive: rp.alive,
            deathStartedAt: 0,
            nameplateName: '',
            nameplateCountry: rp.country,
          };
          remoteMeshes.set(rp.id, entry);
        }

        // Floating overhead nameplate above operative/vehicle head (omitted if disguised admin leaves name blank)
        if (entry.nameplateName !== rp.name || entry.nameplateCountry !== rp.country) {
          const oldPlate = entry.group.getObjectByName('nameplate');
          if (oldPlate) entry.group.remove(oldPlate);
          const sprite = createNameplateSprite(rp.name, rp.country, rp.isAdmin);
          if (sprite) {
            sprite.position.set(0, rp.vehicleId !== 'none' ? 3.25 : 2.34, 0);
            entry.group.add(sprite);
          }
          entry.nameplateName = rp.name;
          entry.nameplateCountry = rp.country;
        }

        if (entry.prevAlive && !rp.alive) {
          entry.deathStartedAt = now;
        }
        entry.prevAlive = rp.alive;

        const dyingVis = !rp.alive && rp.vehicleId === 'none' && now - entry.deathStartedAt < 1250;
        entry.group.visible = rp.alive || dyingVis;

        // Velocity dead-reckoning + smooth damping for crisp aircraft & soldier motion
        const leadSec = rp.vehicleId !== 'none' ? 0.048 : 0.036;
        const targetX = rp.x + (rp.vx || 0) * leadSec;
        const targetY = rp.y + (rp.vy || 0) * leadSec * 0.7;
        const targetZ = rp.z + (rp.vz || 0) * leadSec;
        const dampRate = rp.vehicleId !== 'none' ? 18 : 16;

        entry.group.position.x = THREE.MathUtils.damp(entry.group.position.x, targetX, dampRate, dt);
        entry.group.position.y = THREE.MathUtils.damp(entry.group.position.y, targetY, dampRate, dt);
        entry.group.position.z = THREE.MathUtils.damp(entry.group.position.z, targetZ, dampRate, dt);

        const remotePeek = sanitizePeekStanceForWeapon(normalizePeekStance(rp.peekMode), rp.weaponId);
        const remotePeekSide = getPeekStanceSide(remotePeek);
        const remoteIsBlind = isBlindFireStance(remotePeek);

        entry.group.rotation.order = 'YXZ';
        entry.group.rotation.y = lerpAngle(entry.group.rotation.y, rp.yaw, Math.min(1, dt * 16));
        if (rp.vehicleId !== 'none') {
          entry.group.rotation.x = THREE.MathUtils.damp(entry.group.rotation.x, rp.pitch * 0.55, 12, dt);
          entry.group.rotation.z = lerpAngle(entry.group.rotation.z, rp.bankRoll || 0, Math.min(1, dt * 14));
          if (canVehicleIndependentTurret(rp.vehicleId)) {
            const rTurretPivot = entry.group.getObjectByName('turretPivot');
            if (rTurretPivot) {
              rTurretPivot.rotation.y = lerpAngle(rTurretPivot.rotation.y, rp.turretYaw || 0, Math.min(1, dt * 14));
            }
            const rBarrelPivot = entry.group.getObjectByName('barrelPivot');
            if (rBarrelPivot) {
              rBarrelPivot.rotation.x = THREE.MathUtils.damp(
                rBarrelPivot.rotation.x,
                THREE.MathUtils.clamp((rp.pitch || 0) * 0.72, -0.18, 0.45),
                12,
                dt
              );
            }
          }
        } else if (dyingVis) {
          entry.group.rotation.x = THREE.MathUtils.damp(entry.group.rotation.x, 0.25, 10, dt);
          entry.group.rotation.z = THREE.MathUtils.damp(entry.group.rotation.z, Math.PI / 2.1, 9, dt);
        } else {
          entry.group.rotation.x = 0;
          const targetLeanZ = !remoteIsBlind && remotePeekSide !== 0 ? -remotePeekSide * 0.25 : 0;
          entry.group.rotation.z = THREE.MathUtils.damp(entry.group.rotation.z, targetLeanZ, 12, dt);
        }

        const stepMoved = Math.hypot(entry.group.position.x - entry.prevX, entry.group.position.z - entry.prevZ);
        entry.prevX = entry.group.position.x;
        entry.prevZ = entry.group.position.z;
        if (rp.vehicleId === 'none' && rp.alive) {
          const isMoving = stepMoved > 0.012 || Math.hypot(rp.vx || 0, rp.vz || 0) > 0.6;
          if (isMoving) {
            entry.walkPhase += Math.max(stepMoved, Math.hypot(rp.vx || 0, rp.vz || 0) * dt) * 2.8;
          }
          animateOperativeWalk(entry.group, entry.walkPhase, isMoving, remotePeek);
        }

        const frozenShell = entry.group.getObjectByName('frozenShell');
        if (frozenShell) {
          frozenShell.visible = rp.alive && nowMs < (rp.frozenUntil || 0);
          if (frozenShell.visible) {
            frozenShell.rotation.y += dt * 1.8;
          }
        }
        if (rp.vehicleId === 'none') {
          const targetScaleY = rp.crouched ? 0.72 : 1.0;
          entry.group.scale.y = THREE.MathUtils.damp(entry.group.scale.y, targetScaleY, 12, dt);
        } else {
          entry.group.scale.y = 1.0;
        }
        animateVehicleParts(entry.group, dt, now);

        if (rp.alive) {
          remoteTargets.push(entry.group);
        }
      }
      for (const [id, entry] of remoteMeshes.entries()) {
        if (!seenPlayers.has(id)) {
          scene.remove(entry.group);
          remoteMeshes.delete(id);
        }
      }

      // Sync China 3D PLA Robot Dogs (other players' dogs & remote view)
      const seenCompanions = new Set<string>();
      for (const comp of propsRef.current.companionsRef.current) {
        if (comp.ownerId === localPlayerId && sim.dogActive) continue;
        seenCompanions.add(comp.id);
        let cm = companionMeshes.get(comp.id);
        if (!cm) {
          const dogGroup = createRobotDogMesh();
          dogGroup.userData.companionId = comp.id;
          scene.add(dogGroup);
          cm = { group: dogGroup, walkPhase: 0 };
          companionMeshes.set(comp.id, cm);
        }
        const prevDx = cm.group.position.x;
        const prevDz = cm.group.position.z;
        cm.group.position.x = THREE.MathUtils.damp(cm.group.position.x, comp.x, 16, dt);
        cm.group.position.y = THREE.MathUtils.damp(cm.group.position.y, comp.y, 16, dt);
        cm.group.position.z = THREE.MathUtils.damp(cm.group.position.z, comp.z, 16, dt);
        cm.group.rotation.y = lerpAngle(cm.group.rotation.y, comp.yaw, Math.min(1, dt * 16));
        const dMoved = Math.hypot(cm.group.position.x - prevDx, cm.group.position.z - prevDz);
        const dogMoving = Boolean(comp.moving) || dMoved > 0.015;
        if (dogMoving) {
          cm.walkPhase += Math.max(dMoved * 3.8, dt * 10.5);
        }
        animateRobotDogMesh(cm.group, cm.walkPhase, dogMoving, comp.pitch || 0);
        if (comp.ownerId !== localPlayerId) {
          remoteTargets.push(cm.group);
        }
      }
      for (const [cid, cm] of companionMeshes.entries()) {
        if (!seenCompanions.has(cid)) {
          scene.remove(cm.group);
          companionMeshes.delete(cid);
        }
      }

      // Sync remote UK FPV Kamikaze Drones in flight
      const seenDrones = new Set<string>();
      for (const dr of propsRef.current.fpvDronesRef.current) {
        if (dr.ownerId === localPlayerId && sim.fpvActive) continue;
        seenDrones.add(dr.id);
        const prevDr = fpvDroneVel.get(dr.id);
        const dvx = prevDr ? (dr.x - prevDr.x) / Math.max(0.016, dt) : 0;
        const dvy = prevDr ? (dr.y - prevDr.y) / Math.max(0.016, dt) : 0;
        const dvz = prevDr ? (dr.z - prevDr.z) / Math.max(0.016, dt) : 0;
        fpvDroneVel.set(dr.id, { x: dr.x, y: dr.y, z: dr.z, vx: dvx, vy: dvy, vz: dvz });
        let dm = fpvDroneMeshes.get(dr.id);
        if (!dm) {
          dm = createVehicleMesh('kamikaze_drone');
          dm.scale.setScalar(0.55);
          scene.add(dm);
          fpvDroneMeshes.set(dr.id, dm);
        }
        dm.position.x = THREE.MathUtils.damp(dm.position.x, dr.x, 18, dt);
        dm.position.y = THREE.MathUtils.damp(dm.position.y, dr.y, 18, dt);
        dm.position.z = THREE.MathUtils.damp(dm.position.z, dr.z, 18, dt);
        dm.rotation.set(dr.pitch, dr.yaw, 0, 'YXZ');
        animateVehicleParts(dm, dt, now);
      }
      for (const [did, dm] of fpvDroneMeshes.entries()) {
        if (!seenDrones.has(did)) {
          scene.remove(dm);
          fpvDroneMeshes.delete(did);
          fpvDroneVel.delete(did);
        }
      }

      // Step USA Automatic F-35 Airstrikes
      for (let i = activeAirStrikes.length - 1; i >= 0; i--) {
        const st = activeAirStrikes[i];
        st.progress += dt / st.duration;
        if (st.progress >= 1) {
          scene.remove(st.mesh);
          activeAirStrikes.splice(i, 1);
          continue;
        }
        const t = st.progress;
        const px = THREE.MathUtils.lerp(st.startX, st.endX, t);
        const pz = THREE.MathUtils.lerp(st.startZ, st.endZ, t);
        const diveOffset = Math.sin(t * Math.PI) * -9;
        const py = st.altY + diveOffset;
        st.mesh.position.set(px, py, pz);
        st.mesh.lookAt(st.endX, st.altY + Math.sin(Math.min(1, t + 0.05) * Math.PI) * -9, st.endZ);
        if (Math.random() < 0.7) {
          spawnParticles(px, py - 0.3, pz, 1, 2.2, 0xf59e0b, 0.35, 0.45);
        }
        // Fire burst of cannon tracers straight onto target right before midpoint pass
        if (!st.strafed && t >= 0.38) {
          st.strafed = true;
          const dx = st.tx - px;
          const dy = st.ty - py;
          const dz = st.tz - pz;
          const len = Math.max(0.1, Math.hypot(dx, dy, dz));
          for (let b = 0; b < 5; b++) {
            spawnBallisticProjectile({
              ox: px + (Math.random() - 0.5) * 1.8,
              oy: py - 0.6,
              oz: pz + (Math.random() - 0.5) * 1.8,
              dx: dx / len,
              dy: dy / len,
              dz: dz / len,
              weaponId: 'm4',
              vehicleId: 'f35',
              isLocalOwned: false,
            });
          }
        }
      }

      // Step Russia Satellite Kalibr Cruise Missiles
      for (let i = activeCruiseMissiles.length - 1; i >= 0; i--) {
        const cm = activeCruiseMissiles[i];
        cm.progress += dt / cm.duration;
        if (cm.progress >= 1) {
          scene.remove(cm.mesh);
          activeCruiseMissiles.splice(i, 1);
          continue;
        }
        const ease = cm.progress * cm.progress;
        const py = THREE.MathUtils.lerp(cm.startY, cm.ty + 0.6, ease);
        cm.mesh.position.set(cm.tx, py, cm.tz);
        cm.mesh.lookAt(cm.tx, cm.ty, cm.tz);
        spawnParticles(cm.tx, py + 2.2, cm.tz, 2, 3.2, 0xf97316, 0.65, 0.85);
        spawnParticles(cm.tx, py + 2.8, cm.tz, 2, 2.0, 0xe2e8f0, 0.9, 1.3);
      }

      // Sync Mines (Persistent Destructible Circular Ribbed Landmines — Trigger Indiscriminately)
      const seenMines = new Set<string>();
      const mineTargets: THREE.Object3D[] = [];
      for (const m of minesRef.current) {
        seenMines.add(m.id);
        let mg = mineMeshes.get(m.id);
        if (!mg) {
          mg = createLandmineMesh(false);
          mg.userData.mineId = m.id;
          mg.position.set(m.x, groundHeightAt(m.x, m.z), m.z);
          scene.add(mg);
          mineMeshes.set(m.id, mg);
        }
        mineTargets.push(mg);
        const armed = isMineArmed(m.placedAt, nowMs);
        const led = mg.getObjectByName('mineLed') as THREE.Mesh | undefined;
        if (led) {
          led.visible = armed ? Math.sin(now * 0.016) > -0.15 : Math.sin(now * 0.005) > 0.2;
        }
        if (phase === 'playing' && !sim.isFrozen) {
          const selfPl = remotePlayersRef.current.find((pl) => pl.id === localPlayerId);
          const localAliveNow = !propsRef.current.respawning && (!selfPl || selfPl.alive);
          const hitByOperative =
            localAliveNow &&
            doesEntityTriggerMine(
              m,
              {
                x: sim.x,
                y: sim.y,
                z: sim.z,
                alive: true,
                isVehicle: localVehicleId !== 'none',
              },
              nowMs
            );
          const hitByDog =
            localAliveNow &&
            sim.dogActive &&
            doesEntityTriggerMine(
              m,
              {
                x: sim.dogX,
                y: sim.dogY,
                z: sim.dogZ,
                alive: true,
                isVehicle: false,
              },
              nowMs
            );
          if (hitByOperative || hitByDog) {
            propsRef.current.onDetonateMine(m.id, m.x, m.y, m.z, false);
          }
        }
      }
      for (const [id, mg] of mineMeshes.entries()) {
        if (!seenMines.has(id)) {
          scene.remove(mg);
          mineMeshes.delete(id);
        }
      }

      // Sync Pickups (Armor/Ammo/Medkit Random Drop Packages & Campfires; Ammo-Only during WWIII)
      const selfPlayerForSupply = remotePlayersRef.current.find((pl) => pl.id === localPlayerId);
      const wwiiiSupplyActive = Boolean(propsRef.current.wwiiiState?.active);
      for (const p of pickupsRef.current) {
        let pg = pickupMeshes.get(p.id);
        if (!pg) {
          pg = createPickupMesh(p.type);
          scene.add(pg);
          pickupMeshes.set(p.id, pg);
        }
        const allowedInMode = !wwiiiSupplyActive || p.type === 'ammo';
        pg.position.set(p.x, p.y, p.z);
        pg.visible = p.active && allowedInMode;
        if (p.type !== 'campfire') {
          pg.rotation.y += dt * 1.4;
          if (
            p.active &&
            allowedInMode &&
            phase === 'playing' &&
            !isThirdPersonVehicle(localVehicleId) &&
            !sim.isFrozen &&
            now - sim.lastSupplyClaimAt > 650 &&
            Math.hypot(sim.x - p.x, sim.z - p.z) < 2.6 &&
            needsSupplyPickup(p.type, localCountry, selfPlayerForSupply)
          ) {
            sim.lastSupplyClaimAt = now;
            propsRef.current.onCollectSupply(p.id);
          }
        } else if (allowedInMode) {
          const flame = pg.getObjectByName('flame');
          if (flame) flame.scale.y = 0.85 + Math.sin(now * 0.015 + p.x) * 0.2;
        }
      }

      // Update Pooled Particles (Zero-GC)
      for (let i = 0; i < PARTICLE_CAP; i++) {
        const pt = particles[i];
        if (!pt.active) {
          _dummy.position.set(0, -999, 0);
          _dummy.scale.setScalar(0.001);
          _dummy.updateMatrix();
          particleInstanced.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          pt.active = false;
          continue;
        }
        pt.vy -= 14 * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.z += pt.vz * dt;
        const s = pt.scale * (1 - pt.life / pt.maxLife);
        _dummy.position.set(pt.x, pt.y, pt.z);
        _dummy.scale.setScalar(Math.max(0.01, s));
        _dummy.updateMatrix();
        particleInstanced.setMatrixAt(i, _dummy.matrix);
        _colorTmp.setHex(pt.color);
        particleInstanced.setColorAt(i, _colorTmp);
      }
      particleInstanced.instanceMatrix.needsUpdate = true;
      if (particleInstanced.instanceColor) particleInstanced.instanceColor.needsUpdate = true;

      // Update Pooled Brass Shell Casings
      for (let i = 0; i < SHELL_CAP; i++) {
        const sh = shells[i];
        if (!sh.active) {
          _dummy.position.set(0, -999, 0);
          _dummy.scale.setScalar(0.001);
          _dummy.updateMatrix();
          shellInstanced.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        sh.life -= dt;
        if (sh.life <= 0) {
          sh.active = false;
          continue;
        }
        sh.vy -= 15 * dt;
        sh.x += sh.vx * dt;
        sh.y += sh.vy * dt;
        sh.z += sh.vz * dt;
        sh.rx += dt * 14;
        sh.ry += dt * 11;
        const gh = groundHeightAt(sh.x, sh.z) + 0.04;
        if (sh.y < gh) {
          sh.y = gh;
          sh.vy = Math.abs(sh.vy) * 0.35;
          sh.vx *= 0.6;
          sh.vz *= 0.6;
        }
        _dummy.position.set(sh.x, sh.y, sh.z);
        _dummy.rotation.set(sh.rx, sh.ry, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        shellInstanced.setMatrixAt(i, _dummy.matrix);
      }
      shellInstanced.instanceMatrix.needsUpdate = true;

      // Step Real Ballistic Projectiles with Homing AA Guidance & Swept Segment Collision
      for (let i = activeProjectiles.length - 1; i >= 0; i--) {
        const pr = activeProjectiles[i];
        pr.life -= dt;

        let homingProximityHit = false;
        let homingHitPlayerId: string | undefined;
        let homingHitX = pr.x;
        let homingHitY = pr.y;
        let homingHitZ = pr.z;

        if (pr.homingTargetId && !pr.homingDecoyed) {
          let foundTarget = false;
          let tx = 0;
          let ty = 0;
          let tz = 0;
          let tvx = 0;
          let tvy = 0;
          let tvz = 0;
          let targetHasFlares = false;

          const rpTarget = propsRef.current.remotePlayersRef.current.find(
            (rp) => rp.id === pr.homingTargetId
          );
          if (rpTarget && rpTarget.alive && isAerialVehicle(rpTarget.vehicleId)) {
            foundTarget = true;
            const rm = remoteMeshes.get(rpTarget.id);
            const isLocalTgt = rpTarget.id === localPlayerId;
            tx = isLocalTgt ? sim.x : rm ? rm.group.position.x : rpTarget.x;
            ty = (isLocalTgt ? sim.y : rm ? rm.group.position.y : rpTarget.y) + 0.5;
            tz = isLocalTgt ? sim.z : rm ? rm.group.position.z : rpTarget.z;
            tvx = isLocalTgt ? sim.vx : rpTarget.vx || 0;
            tvy = isLocalTgt ? sim.vy : rpTarget.vy || 0;
            tvz = isLocalTgt ? sim.vz : rpTarget.vz || 0;
            const tgtFlareUntil = isLocalTgt
              ? Math.max(sim.flaresUntil, rpTarget.flaresUntil || 0)
              : rpTarget.flaresUntil || 0;
            targetHasFlares = canVehicleDeployFlares(rpTarget.vehicleId) && nowMs < tgtFlareUntil;
            homingHitPlayerId = rpTarget.id;
          } else {
            const fpvTarget = propsRef.current.fpvDronesRef.current.find(
              (dr) => dr.id === pr.homingTargetId
            );
            if (fpvTarget) {
              foundTarget = true;
              const dm = fpvDroneMeshes.get(fpvTarget.id);
              const dv = fpvDroneVel.get(fpvTarget.id);
              const isLocalFpvTgt = fpvTarget.ownerId === localPlayerId && sim.fpvActive;
              tx = isLocalFpvTgt ? sim.fpvX : dm ? dm.position.x : fpvTarget.x;
              ty = isLocalFpvTgt ? sim.fpvY : dm ? dm.position.y : fpvTarget.y;
              tz = isLocalFpvTgt ? sim.fpvZ : dm ? dm.position.z : fpvTarget.z;
              tvx = dv?.vx || 0;
              tvy = dv?.vy || 0;
              tvz = dv?.vz || 0;
              targetHasFlares = false;
            }
          }

          if (!foundTarget) {
            pr.homingTargetId = undefined;
            pr.gravity = 4.5;
          } else {
            const guided = stepAaHomingVelocity({
              px: pr.x,
              py: pr.y,
              pz: pr.z,
              vx: pr.vx,
              vy: pr.vy,
              vz: pr.vz,
              tx,
              ty,
              tz,
              tvx,
              tvy,
              tvz,
              targetHasFlares,
              dt,
              speed: AA_HOMING_SPEED,
              turnRateRad: AA_HOMING_TURN_RATE_RAD,
              proximityRadius: AA_PROXIMITY_FUZE_RADIUS,
            });
            pr.vx = guided.vx;
            pr.vy = guided.vy;
            pr.vz = guided.vz;
            if (guided.decoyed) {
              pr.homingDecoyed = true;
              pr.homingTargetId = undefined;
              pr.gravity = 9.2;
              pr.life = Math.min(pr.life, 1.35);
              spawnParticles(pr.x, pr.y, pr.z, 8, 6.5, 0xfef08a, 0.85, 1.0);
            } else if (guided.proximityDetonate) {
              homingProximityHit = true;
              homingHitX = tx;
              homingHitY = ty;
              homingHitZ = tz;
            }
          }
        }

        if (!pr.homingTargetId || pr.homingDecoyed) {
          pr.vy -= pr.gravity * dt;
        }

        const nextX = homingProximityHit ? homingHitX : pr.x + pr.vx * dt;
        const nextY = homingProximityHit ? homingHitY : pr.y + pr.vy * dt;
        const nextZ = homingProximityHit ? homingHitZ : pr.z + pr.vz * dt;

        _v1.set(pr.x, pr.y, pr.z);
        _v2.set(nextX - pr.x, nextY - pr.y, nextZ - pr.z);
        const segLen = _v2.length();

        let hitPlayerId: string | undefined = homingProximityHit ? homingHitPlayerId : undefined;
        let hitCompanionId: string | undefined;
        let hitMineId: string | undefined;
        let hitHead = false;
        let hasHitPoint = homingProximityHit;
        let hitKind: 'player' | 'mine' | 'world' | 'none' = homingProximityHit ? 'player' : 'none';
        if (homingProximityHit) {
          _hitPoint.set(homingHitX, homingHitY, homingHitZ);
        }

        if (!homingProximityHit && segLen > 0.0001) {
          _v2.divideScalar(segLen);
          _raycaster.set(_v1, _v2);
          _raycaster.far = segLen + 0.2;

          let bestDist = Infinity;

          if (remoteTargets.length > 0) {
            const pHits = _raycaster.intersectObjects(remoteTargets, true);
            for (const pHit of pHits) {
              if (pHit.object instanceof THREE.Sprite) continue;
              if (pHit.distance >= bestDist) break;
              let obj: THREE.Object3D | null = pHit.object;
              let isHeadMesh = obj.userData.hitZone === 'head';
              while (obj && !obj.userData.playerId && !obj.userData.companionId) {
                if (obj.userData.hitZone === 'head') isHeadMesh = true;
                obj = obj.parent;
              }
              if (obj && obj.userData.playerId) {
                const matchedId = obj.userData.playerId as string;
                // Check trailing intersections along the same bullet ray passing through head/helmet/visor behind accessory/collar
                if (!isHeadMesh) {
                  for (const subHit of pHits) {
                    if (subHit.object instanceof THREE.Sprite) continue;
                    if (subHit.distance > pHit.distance + 0.36) break;
                    let subObj: THREE.Object3D | null = subHit.object;
                    let subHead = subObj.userData.hitZone === 'head';
                    while (subObj && !subObj.userData.playerId) {
                      if (subObj.userData.hitZone === 'head') subHead = true;
                      subObj = subObj.parent;
                    }
                    if (subObj && subObj.userData.playerId === matchedId && subHead) {
                      isHeadMesh = true;
                      break;
                    }
                  }
                }
                bestDist = pHit.distance;
                hitPlayerId = matchedId;
                hitHead = isHeadMesh;
                _hitPoint.copy(pHit.point);
                hasHitPoint = true;
                hitKind = 'player';
                break;
              } else if (obj && obj.userData.companionId) {
                bestDist = pHit.distance;
                hitCompanionId = obj.userData.companionId as string;
                hitHead = false;
                _hitPoint.copy(pHit.point);
                hasHitPoint = true;
                hitKind = 'player';
                break;
              }
            }
          }

          if (mineTargets.length > 0) {
            const mHits = _raycaster.intersectObjects(mineTargets, true);
            if (mHits.length > 0 && mHits[0].distance < bestDist) {
              let obj: THREE.Object3D | null = mHits[0].object;
              while (obj && !obj.userData.mineId) obj = obj.parent;
              if (obj && obj.userData.mineId) {
                bestDist = mHits[0].distance;
                hitPlayerId = undefined;
                hitCompanionId = undefined;
                hitHead = false;
                hitMineId = obj.userData.mineId as string;
                _hitPoint.copy(mHits[0].point);
                hasHitPoint = true;
                hitKind = 'mine';
              }
            }
          }

          const wHits = _raycaster.intersectObjects(worldCollidableMeshes, true);
          if (wHits.length > 0 && wHits[0].distance < bestDist) {
            bestDist = wHits[0].distance;
            hitPlayerId = undefined;
            hitCompanionId = undefined;
            hitMineId = undefined;
            hitHead = false;
            _hitPoint.copy(wHits[0].point);
            hasHitPoint = true;
            hitKind = 'world';
          }
        }

        const gh = groundHeightAt(nextX, nextZ);
        if (pr.isGrenade) {
          if (hitKind === 'player') {
            pr.vx *= 0.35;
            pr.vz *= 0.35;
            pr.vy = Math.min(pr.vy, -0.5);
          } else if (hitKind === 'world' || nextY <= gh + 0.1) {
            // Realistic grenade bounce off terrain, roofs, or cover walls while fuse ticks down
            const bounceDist = Math.hypot(nextX - sim.x, nextY - sim.y, nextZ - sim.z);
            if (bounceDist < 42 && Math.hypot(pr.vx, pr.vy, pr.vz) > 2.4) {
              soundEngine.playGrenadeBounce(Math.max(0.1, 1 - bounceDist / 42));
            }
            if (nextY <= gh + 0.1) {
              pr.x = nextX;
              pr.y = gh + 0.11;
              pr.z = nextZ;
              pr.vy = Math.abs(pr.vy) > 1.8 ? Math.min(5.2, Math.abs(pr.vy) * 0.34) : 0;
              pr.vx *= 0.52;
              pr.vz *= 0.52;
            } else if (pr.vy < -1.5 && _hitPoint.y <= pr.y + 0.15) {
              pr.vy = Math.min(4.8, Math.abs(pr.vy) * 0.34);
              pr.vx *= 0.54;
              pr.vz *= 0.54;
            } else {
              pr.vx *= -0.42;
              pr.vz *= -0.42;
              pr.vy *= 0.55;
            }
            if (pr.weaponId === 'smoke') {
              pr.life = Math.min(pr.life, 0.04);
            }
          } else {
            pr.x = nextX;
            pr.y = nextY;
            pr.z = nextZ;
          }
          if (pr.life <= 0) {
            scene.remove(pr.mesh);
            activeProjectiles.splice(i, 1);
            const detX = pr.x;
            const detY = Math.max(groundHeightAt(pr.x, pr.z) + 0.15, pr.y);
            const detZ = pr.z;
            if (pr.weaponId === 'smoke') {
              const sDist = Math.hypot(detX - sim.x, detY - sim.y, detZ - sim.z);
              if (sDist < 130) {
                soundEngine.playSmokeHiss(Math.max(0.1, 1 - sDist / 130));
              }
              spawnSmokeCloud(detX, detY, detZ, pr.splashRadius);
              if (pr.isLocalOwned) {
                propsRef.current.onSendExplosion(
                  detX,
                  detY,
                  detZ,
                  pr.splashRadius,
                  'smoke',
                  false,
                  'smoke'
                );
              }
            } else {
              const expScale = Math.max(0.75, pr.splashRadius / 7);
              soundEngine.playExplosion(expScale);
              spawnMultiStageExplosion(detX, detY + 0.2, detZ, pr.splashRadius, 'standard');
              if (pr.isLocalOwned) {
                sim.trauma = Math.min(1, sim.trauma + 0.52);
                propsRef.current.onSendExplosion(
                  detX,
                  detY,
                  detZ,
                  pr.splashRadius,
                  pr.weaponId,
                  false,
                  'standard'
                );
                for (const m of minesRef.current) {
                  if (Math.hypot(m.x - detX, m.y - detY, m.z - detZ) <= pr.splashRadius) {
                    propsRef.current.onDetonateMine(m.id, m.x, m.y, m.z, true);
                  }
                }
              }
            }
            continue;
          }
          pr.mesh.position.set(pr.x, pr.y, pr.z);
          const spinFactor = Math.min(1.4, Math.hypot(pr.vx, pr.vy, pr.vz) / 14);
          pr.mesh.rotation.x += dt * 10 * spinFactor;
          pr.mesh.rotation.z += dt * 7 * spinFactor;
          if (Math.random() < 0.38) {
            spawnParticles(pr.x, pr.y, pr.z, 1, 0.8, pr.weaponId === 'smoke' ? 0xe2e8f0 : 0x94a3b8, 0.2, 0.4);
          }
          continue;
        }

        if (hitKind === 'none' && nextY <= gh + 0.08) {
          hitKind = 'world';
          _hitPoint.set(nextX, gh + 0.08, nextZ);
          hasHitPoint = true;
        }

        if (hitKind !== 'none' || pr.life <= 0) {
          scene.remove(pr.mesh);
          activeProjectiles.splice(i, 1);

          const impX = hasHitPoint ? _hitPoint.x : nextX;
          const impY = hasHitPoint ? _hitPoint.y : nextY;
          const impZ = hasHitPoint ? _hitPoint.z : nextZ;

          if (pr.homingDecoyed && hitKind === 'none') {
            spawnParticles(impX, impY, impZ, 6, 4.5, 0xcbd5e1, 0.9, 1.2);
          } else if (hitKind === 'mine' && hitMineId) {
            spawnParticles(impX, impY + 0.15, impZ, 12, 8, 0xf97316, 0.75, 0.9);
            if (pr.isLocalOwned) {
              sim.hitmarkerAt = now;
              soundEngine.playHitmarker(true);
              propsRef.current.onDetonateMine(hitMineId, impX, impY, impZ, true);
            }
          } else if (pr.splashRadius > 0) {
            const expScale = Math.max(0.75, pr.splashRadius / 7);
            soundEngine.playExplosion(expScale);
            spawnMultiStageExplosion(impX, Math.max(gh + 0.35, impY), impZ, pr.splashRadius, pr.explosionStyle);
            if (pr.isLocalOwned) {
              sim.trauma = Math.min(1, sim.trauma + Math.min(0.95, 0.35 + expScale * 0.22));
              propsRef.current.onSendExplosion(
                impX,
                impY,
                impZ,
                pr.splashRadius,
                pr.weaponId,
                pr.isSecondary,
                pr.explosionStyle
              );
              for (const m of minesRef.current) {
                if (Math.hypot(m.x - impX, m.y - impY, m.z - impZ) <= pr.splashRadius) {
                  propsRef.current.onDetonateMine(m.id, m.x, m.y, m.z, true);
                }
              }
            }
          } else if (hitKind === 'player' && (hitPlayerId || hitCompanionId)) {
            const isPotatoHit = pr.weaponId === 'potato';
            spawnParticles(
              impX,
              impY,
              impZ,
              isPotatoHit ? 10 : 14,
              isPotatoHit ? 6 : 9.5,
              isPotatoHit ? 0xb48342 : 0xef4444,
              isPotatoHit ? 0.85 : 1.0
            );
            if (isPotatoHit) soundEngine.playPotatoImpact();
            if (pr.isLocalOwned) {
              if (hitPlayerId) {
                const entry = remoteMeshes.get(hitPlayerId);
                if (entry) entry.hitFlashUntil = now + 55;
              }
              sim.hitmarkerAt = now;
              sim.hitstop = hitHead ? 0.048 : 0.032;
              soundEngine.playHitmarker(hitHead);
              propsRef.current.onSendFireHit(
                pr.weaponId,
                hitPlayerId || '',
                pr.isSecondary,
                hitCompanionId,
                pr.fromDog,
                hitHead
              );
            }
          } else if (hitKind === 'world') {
            if (pr.weaponId === 'potato') {
              soundEngine.playPotatoImpact();
              spawnParticles(impX, impY, impZ, 9, 5.5, 0xa67443, 0.72, 0.9);
            } else {
              // Bright metallic/stone sparks + grey impact dust puff
              spawnParticles(impX, impY, impZ, 7, 7.5, 0xfef08a, 0.5, 0.65);
              spawnParticles(impX, impY + 0.05, impZ, 4, 3.2, 0x94a3b8, 0.65, 1.3);
            }
          }
          continue;
        }

        pr.x = nextX;
        pr.y = nextY;
        pr.z = nextZ;
        pr.mesh.position.set(pr.x, pr.y, pr.z);
        if (pr.weaponId === 'potato') {
          pr.mesh.rotation.x += dt * 11;
          pr.mesh.rotation.z += dt * 8;
        } else {
          pr.mesh.lookAt(pr.x + pr.vx, pr.y + pr.vy, pr.z + pr.vz);
        }
        if (pr.isBomb) {
          if (Math.random() < 0.35) {
            spawnParticles(pr.x, pr.y + 0.15, pr.z, 1, 0.9, 0xcbd5e1, 0.24, 0.45);
          }
        } else if (pr.isMissile) {
          spawnParticles(pr.x, pr.y, pr.z, 3, 2.8, 0xe2e8f0, 0.88, 1.35);
          spawnParticles(pr.x, pr.y, pr.z, 1, 1.4, 0xf97316, 0.52, 0.4);
        }
      }

      // Step Pooled Multi-Stage 3D Explosions (Zero runtime mesh/light allocations)
      for (let i = activeExplosions.length - 1; i >= 0; i--) {
        const ex = activeExplosions[i];
        ex.life += dt;
        const p = Math.min(1, ex.life / ex.maxLife);
        if (p >= 1) {
          ex.group.visible = false;
          explosionPool[ex.poolIdx].inUse = false;
          activeExplosions.splice(i, 1);
          const lightStillUsed = activeExplosions.some((other) => other.lightIdx === ex.lightIdx);
          if (!lightStillUsed) {
            explosionLights[ex.lightIdx].intensity = 0;
          }
          continue;
        }
        const easeOut = 1 - Math.pow(1 - p, 2.2);
        const coreScale = Math.max(0.01, (1 - p * 1.4) * 1.4) * ex.baseCoreR;
        ex.core.scale.setScalar(coreScale);
        ex.coreMat.opacity = Math.max(0, 1 - p * 1.6);

        const fbScale = (0.7 + easeOut * 2.5) * ex.baseFbR;
        ex.fireball.scale.setScalar(fbScale);
        ex.fireball.rotation.y += dt * 2.5;
        ex.fireballMat.opacity = Math.max(0, 0.88 * (1 - p));

        const ringScale = (0.6 + easeOut * 4.4) * ex.baseRingR;
        ex.ring.scale.set(ringScale, ringScale, ex.ring.scale.z);
        ex.ringMat.opacity = Math.max(0, 0.82 * (1 - p));
        explosionLights[ex.lightIdx].intensity = Math.max(0, ex.peakLightIntensity * (1 - p * 1.35));
      }

      // Step Volumetric 3D Tactical Smoke Clouds (dense expanding tactical concealment dome)
      for (let i = activeSmokeClouds.length - 1; i >= 0; i--) {
        const sc = activeSmokeClouds[i];
        sc.life += dt;
        const p = Math.min(1, sc.life / sc.maxLife);
        const slot = smokeCloudPool[sc.poolIdx];
        if (p >= 1) {
          slot.group.visible = false;
          slot.inUse = false;
          activeSmokeClouds.splice(i, 1);
          continue;
        }
        const bloomIn = Math.min(1, sc.life / 0.95);
        const bloomEase = 1 - Math.pow(1 - bloomIn, 2.4);
        const fadeOut = p > 0.78 ? Math.max(0, 1 - (p - 0.78) / 0.22) : 1;
        const opacity = 0.86 * Math.min(1, sc.life / 0.45) * fadeOut;

        for (let k = 0; k < slot.puffs.length; k++) {
          const puff = slot.puffs[k];
          const swirl = sc.life * 0.22 + puff.phase;
          const r = sc.radius * puff.distRatio * (0.28 + 0.72 * bloomEase) * (1 + Math.max(0, p - 0.72) * 0.35);
          const wx = puff.dirX * r + Math.cos(swirl) * 0.45 * bloomEase;
          const wz = puff.dirZ * r + Math.sin(swirl) * 0.45 * bloomEase;
          const wy = 0.35 + puff.baseY * (0.35 + 0.65 * bloomEase) + Math.sin(swirl * 0.8) * 0.22;
          const s = puff.baseScale * (0.32 + 0.74 * bloomEase) * (1 + Math.max(0, p - 0.72) * 0.25);
          puff.mesh.position.set(wx, wy, wz);
          puff.mesh.rotation.y = swirl * 0.4;
          puff.mesh.scale.set(s * 1.15, s * 0.92, s * 1.15);
          puff.mat.opacity = opacity;
        }
      }

      // Step Dodgeable Evil Eyes Projectiles
      let incomingEvilEye = false;
      for (let i = evilEyeOrbs.length - 1; i >= 0; i--) {
        const orb = evilEyeOrbs[i];
        const nextX = orb.x + orb.vx * dt;
        const nextY = orb.y + orb.vy * dt;
        const nextZ = orb.z + orb.vz * dt;
        _v1.set(orb.x, orb.y, orb.z);
        _v2.set(nextX - orb.x, nextY - orb.y, nextZ - orb.z);
        const segLen = _v2.length();
        orb.distTraveled += segLen;

        // Alert local target if an enemy Evil Eye orb is heading near them so they can dodge!
        if (!orb.isLocalOwned && orb.casterId !== localPlayerId) {
          const distToMe = Math.hypot(sim.x - orb.x, sim.y + 1.2 - orb.y, sim.z - orb.z);
          if (distToMe < 38) {
            incomingEvilEye = true;
          }
        }

        let blocked = false;
        let hitTargetId: string | null = null;
        if (segLen > 0.0001) {
          _v2.divideScalar(segLen);
          _raycaster.set(_v1, _v2);
          _raycaster.far = segLen + 0.55;

          const wHits = _raycaster.intersectObjects(worldCollidableMeshes, true);
          let bestWorldDist = wHits.length > 0 ? wHits[0].distance : Infinity;

          if (orb.isLocalOwned && remoteTargets.length > 0) {
            const pHits = _raycaster.intersectObjects(remoteTargets, true);
            if (pHits.length > 0 && pHits[0].distance < bestWorldDist) {
              let obj: THREE.Object3D | null = pHits[0].object;
              while (obj && !obj.userData.playerId) obj = obj.parent;
              if (obj && obj.userData.playerId && obj.userData.playerId !== orb.casterId) {
                hitTargetId = obj.userData.playerId as string;
              }
            }
          }
          if (bestWorldDist <= segLen + 0.35) {
            blocked = true;
          }
        }

        if (hitTargetId) {
          soundEngine.playEvilEyesFreeze();
          spawnParticles(nextX, nextY, nextZ, 22, 8, 0x38bdf8, 0.95, 1.2);
          propsRef.current.onSendEvilEyesHit(hitTargetId);
          scene.remove(orb.mesh);
          evilEyeOrbs.splice(i, 1);
          continue;
        }
        if (blocked || orb.distTraveled >= EVIL_EYES_RANGE || nextY < groundHeightAt(nextX, nextZ) + 0.1) {
          spawnParticles(nextX, nextY, nextZ, 12, 6, 0x60a5fa, 0.75, 0.9);
          scene.remove(orb.mesh);
          evilEyeOrbs.splice(i, 1);
          continue;
        }

        orb.x = nextX;
        orb.y = nextY;
        orb.z = nextZ;
        orb.mesh.position.set(orb.x, orb.y, orb.z);
        orb.mesh.rotation.z += dt * 4.5;
        orb.mesh.rotation.y += dt * 3.0;
        spawnParticles(orb.x, orb.y, orb.z, 1, 1.8, 0x7dd3fc, 0.18, 0.4);
      }

      if (phase === 'title') {
        soundEngine.stopVehicleAudio();
        soundEngine.stopRemoteVehiclesAudio();
        ensureLocalVehicleMesh('none', false);
        ensureLocalDogMesh(false);
        for (const sc of activeSmokeClouds) {
          smokeCloudPool[sc.poolIdx].group.visible = false;
          smokeCloudPool[sc.poolIdx].inUse = false;
        }
        activeSmokeClouds.length = 0;
        flashlight.intensity = 0;
        sim.tacMode = 'none';
        sim.fpvActive = false;
        sim.dogActive = false;
        clearPeekState();
        sim.dyingStartedAt = 0;
        sim.localSpecialReadyAt = 0;
        sim.localEvilEyeReadyAt = 0;
        sim.flyoverAngle += dt * 0.11;
        const a = sim.flyoverAngle + Math.PI * 0.88;
        const r = 44;
        const cx = 48 + Math.sin(a) * r;
        const cz = -35 + Math.cos(a) * r;
        camera.position.set(cx, groundHeightAt(cx, cz) + 15.5, cz);
        // Frame full Djillali Liabes satellite campus (NW/SW wings, PAIISE, CS Dept, EEDIS, East Amphi)
        camera.lookAt(48, groundHeightAt(48, -35) + 2.4, -35);
        if (currentWeaponVm) currentWeaponVm.visible = false;
      } else if (phase === 'playing') {
        const selfPlayer = remotePlayersRef.current.find((p) => p.id === localPlayerId);
        const isDead = Boolean(propsRef.current.respawning) || Boolean(selfPlayer && !selfPlayer.alive);
        if (isDead) {
          if (sim.dyingStartedAt === 0) sim.dyingStartedAt = now;
          sim.dogActive = false;
          sim.fpvActive = false;
          sim.tacMode = 'none';
          sim.ads = false;
          clearPeekState();
        } else {
          sim.dyingStartedAt = 0;
        }
        const selfFrozenUntil = Math.max(selfPlayer?.frozenUntil || 0, sim.localFrozenUntil);
        const frozenRemMs = Math.max(0, selfFrozenUntil - nowMs);
        sim.isFrozen = frozenRemMs > 0;
        if (!sim.isFrozen && nowMs > sim.localFrozenUntil) {
          sim.localFrozenUntil = 0;
        }

        const effectiveWeaponId = isWeaponAllowedForCountry(localCountry, localWeaponId)
          ? localWeaponId
          : getDefaultWeaponForCountry(localCountry);
        if (effectiveWeaponId !== localWeaponId) {
          propsRef.current.onWeaponChange(effectiveWeaponId);
        }
        const inVehicle = isThirdPersonVehicle(localVehicleId);
        if (
          !(inVehicle && canVehicleAerialRoll(localVehicleId)) &&
          !canVehicleIndependentTurret(localVehicleId) &&
          isBlindFireStance(sim.peekInput.stance) &&
          !canWeaponBlindFirePeek(effectiveWeaponId)
        ) {
          clearPeekState();
          sim.lastHudSync = 0;
        }
        const vSpec = VEHICLES[localVehicleId];
        const scopeSpec = getScopeZoomSpec(effectiveWeaponId, sim.scopeZoomStep);
        const isScopedOptic = sim.ads && !inVehicle && !sim.dogActive && !isDead && scopeSpec.isSniperOptic;
        ensureViewModel(effectiveWeaponId, localVehicleId, isScopedOptic, localCountry);
        ensureLocalVehicleMesh(localVehicleId, !isDead);
        ensureLocalDogMesh(sim.dogActive && !isDead);

        // Recharge vehicle missile rack automatically
        if (inVehicle && vSpec.missileCapacity > 0 && sim.missileAmmo < vSpec.missileCapacity) {
          if (sim.missileNextRechargeAt === 0) {
            sim.missileNextRechargeAt = now + vSpec.missileCooldownMs;
          } else if (now >= sim.missileNextRechargeAt) {
            sim.missileAmmo += 1;
            sim.missileNextRechargeAt =
              sim.missileAmmo < vSpec.missileCapacity ? now + vSpec.missileCooldownMs : 0;
          }
        }

        sim.mouseTurnImpulse = THREE.MathUtils.damp(sim.mouseTurnImpulse, 0, 8, dt);
        const effectiveCrouch = !inVehicle && (sim.fpvActive || sim.dogActive || sim.crouched || keys.has('ControlLeft'));

        const prevSimX = sim.x;
        const prevSimY = sim.y;
        const prevSimZ = sim.z;

        if (sim.hitstop > 0) {
          sim.hitstop = Math.max(0, sim.hitstop - dt);
        } else if (!modalOpen && !sim.isFrozen && !isDead) {
          const touch = touchInputRef.current;
          if (touch.lookDx !== 0 || touch.lookDy !== 0) {
            const touchSens = 0.004 * Math.max(0.18, camera.fov / 72);
            if (sim.fpvActive) {
              sim.fpvYaw -= touch.lookDx * touchSens;
              sim.fpvPitch = THREE.MathUtils.clamp(sim.fpvPitch - touch.lookDy * touchSens, -1.35, 1.35);
            } else if (sim.dogActive) {
              sim.dogYaw -= touch.lookDx * touchSens;
              sim.dogPitch = THREE.MathUtils.clamp(sim.dogPitch - touch.lookDy * touchSens, -0.75, 0.75);
            } else if (sim.tacMode === 'none') {
              if (canVehicleIndependentTurret(localVehicleId)) {
                sim.mouseTurretDelta -= touch.lookDx * touchSens;
                sim.pitch = THREE.MathUtils.clamp(sim.pitch - touch.lookDy * touchSens, -0.25, 0.62);
                vehicleState.pitch = sim.pitch;
              } else {
                sim.yaw -= touch.lookDx * touchSens;
                sim.pitch = THREE.MathUtils.clamp(sim.pitch - touch.lookDy * touchSens, -1.45, 1.45);
                vehicleState.yaw = sim.yaw;
                vehicleState.pitch = sim.pitch;
              }
            }
            touch.lookDx = 0;
            touch.lookDy = 0;
          }
          if (touch.jumpPressed) {
            sim.jumpBuffer = 0.12;
            touch.jumpPressed = false;
          }
          if (touch.interactPressed) {
            if (!sim.dogActive) handleInteract();
            touch.interactPressed = false;
          }
          if (touch.secondaryFirePressed) {
            tryFireSecondaryMissile();
            touch.secondaryFirePressed = false;
          }
          if (touch.flarePressed) {
            deployLocalFlares();
            touch.flarePressed = false;
          }
          if (touch.evilEyesPressed || touch.specialPressed) {
            tryActivateCountrySpecial();
            touch.evilEyesPressed = false;
            touch.specialPressed = false;
          }
          if (touch.dogRecallPressed) {
            recallChinaDog();
            touch.dogRecallPressed = false;
          }
          if (touch.tacTargetClick) {
            const clickPt = touch.tacTargetClick;
            touch.tacTargetClick = null;
            handleTacStrikeClick(clickPt.clientX, clickPt.clientY);
          }
          if (touch.tacCancelPressed) {
            sim.tacMode = 'none';
            sim.lastHudSync = 0;
            touch.tacCancelPressed = false;
          }
          if (touch.fpvDetonatePressed) {
            detonateUkFpv(false);
            touch.fpvDetonatePressed = false;
          }
          if (touch.fpvAbortPressed) {
            detonateUkFpv(true);
            touch.fpvAbortPressed = false;
          }
          if (touch.adsTogglePressed) {
            if (!inVehicle && sim.tacMode === 'none' && !sim.fpvActive && !sim.dogActive) sim.ads = !sim.ads;
            touch.adsTogglePressed = false;
          }
          if (touch.eatPotatoPressed) {
            tryEatPotato();
            touch.eatPotatoPressed = false;
          }
          if (touch.cycleScopePressed) {
            if (sim.ads && !inVehicle && !sim.dogActive) cycleScopeZoom(1);
            touch.cycleScopePressed = false;
          }
          if (touch.crouchTogglePressed) {
            if (!inVehicle && !sim.fpvActive && !sim.dogActive) sim.crouched = !sim.crouched;
            touch.crouchTogglePressed = false;
          }
          if (touch.flashlightTogglePressed) {
            if (!inVehicle && !sim.dogActive) {
              sim.flashlightOn = !sim.flashlightOn;
              soundEngine.playFlashlightClick();
            }
            touch.flashlightTogglePressed = false;
          }
          if ((mouseDown || touch.firing) && !sim.fpvActive && sim.tacMode === 'none') {
            if (sim.dogActive) tryShootRobotDog();
            else tryShoot(false);
          }

          const forwardIn =
            (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
            (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) +
            touch.moveY;
          const strafeIn =
            (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
            (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) +
            touch.moveX;
          const shiftDown = keys.has('ShiftLeft') || keys.has('ShiftRight');

          _forward.set(-Math.sin(sim.yaw), 0, -Math.cos(sim.yaw)).normalize();
          _right.set(Math.cos(sim.yaw), 0, -Math.sin(sim.yaw)).normalize();

          if (sim.dogActive) {
            // Operative stays safely crouched while piloting the 3D PLA Robot Dog in 3rd-person view
            sim.currentSpeed = 0;
            sim.isSprinting = false;
            sim.vy = 0;
            sim.y = groundHeightAt(sim.x, sim.z);

            const dogState = {
              x: sim.dogX,
              y: sim.dogY,
              z: sim.dogZ,
              vy: sim.dogVy,
              yaw: sim.dogYaw,
              moving: false,
            };
            const jumpReq = sim.jumpBuffer > 0 || keys.has('Space');
            sim.jumpBuffer = 0;
            stepRemoteRobotDog(
              dogState,
              {
                forward: forwardIn,
                strafe: strafeIn,
                boost: shiftDown,
                jumpPressed: jumpReq,
              },
              dt
            );
            sim.dogX = dogState.x;
            sim.dogY = dogState.y;
            sim.dogZ = dogState.z;
            sim.dogVy = dogState.vy;
            sim.dogMoving = dogState.moving;
            if (sim.dogMoving) {
              sim.dogWalkPhase += dt * (shiftDown ? 15 : 11);
            }

            if (nowMs >= sim.dogExpiresAt) {
              recallChinaDog();
            } else if (now - sim.dogLastSync > 55) {
              sim.dogLastSync = now;
              propsRef.current.onMoveChinaDog(
                sim.dogX,
                sim.dogY,
                sim.dogZ,
                sim.dogYaw,
                sim.dogPitch,
                sim.dogMoving
              );
            }
          } else if (sim.fpvActive) {
            // Player soldier stays safely hidden & crouched while controlling the UK FPV Kamikaze drone!
            sim.currentSpeed = 0;
            sim.isSprinting = false;
            sim.vy = 0;
            sim.y = groundHeightAt(sim.x, sim.z);

            const throttleMul = forwardIn > 0 ? 1.35 : forwardIn < 0 ? 0.25 : 0.62;
            const speed = UK_FPV_SPEED * throttleMul;
            sim.fpvSpeed = speed;
            const cosP = Math.cos(sim.fpvPitch);
            const fwdX = -Math.sin(sim.fpvYaw) * cosP;
            const fwdY = Math.sin(sim.fpvPitch);
            const fwdZ = -Math.cos(sim.fpvYaw) * cosP;
            const rightX = Math.cos(sim.fpvYaw);
            const rightZ = -Math.sin(sim.fpvYaw);
            const climbIn =
              (keys.has('Space') ? 1 : 0) - (keys.has('KeyC') || keys.has('ControlLeft') ? 1 : 0);

            sim.fpvYaw -= strafeIn * dt * 1.45;
            sim.fpvRoll = THREE.MathUtils.damp(sim.fpvRoll, -strafeIn * 0.42, 8, dt);

            const nextFpvX = sim.fpvX + (fwdX * speed + rightX * strafeIn * 10) * dt;
            const nextFpvY = Math.min(95, sim.fpvY + (fwdY * speed + climbIn * 14) * dt);
            const nextFpvZ = sim.fpvZ + (fwdZ * speed + rightZ * strafeIn * 10) * dt;

            const fpvArmed = nowMs - sim.fpvStartedAt > 700;
            _v1.set(sim.fpvX, sim.fpvY, sim.fpvZ);
            _v2.set(nextFpvX - sim.fpvX, nextFpvY - sim.fpvY, nextFpvZ - sim.fpvZ);
            const stepDist = _v2.length();
            let hitSolidWorld = false;
            if (fpvArmed && stepDist > 0.001) {
              _v2.divideScalar(stepDist);
              _raycaster.set(_v1, _v2);
              _raycaster.far = stepDist + 0.7;
              const hits = _raycaster.intersectObjects(worldCollidableMeshes, true);
              if (hits.length > 0 && hits[0].distance < stepDist + 0.65) {
                hitSolidWorld = true;
              }
            }

            const prevFpvY = sim.fpvY;
            const fpvRes = resolveEntityWorldCollision3D({
              x: nextFpvX,
              y: nextFpvY,
              z: nextFpvZ,
              prevY: prevFpvY,
              radius: 0.48,
              minYOffset: -0.24,
              maxYOffset: 0.24,
              colliders: getActiveColliders(),
              allowWater: true,
              maxAirRadius: WORLD_AIRSPACE_RADIUS,
            });
            if (fpvArmed && fpvRes.collided) {
              hitSolidWorld = true;
            }

            sim.fpvX = fpvRes.x;
            sim.fpvZ = fpvRes.z;
            const fpvGh = groundHeightAt(sim.fpvX, sim.fpvZ);
            const fpvSurfaceY = Math.max(SEA_LEVEL_Y + 0.35, fpvGh + 0.45);
            sim.fpvY = fpvArmed ? fpvRes.y : Math.max(fpvGh + 3.0, fpvRes.y);

            let hitEnemyTarget = false;
            if (fpvArmed) {
              for (const rp of remotePlayersRef.current) {
                if (rp.id === localPlayerId || !rp.alive) continue;
                const hitRad = rp.vehicleId !== 'none' ? 3.8 : 2.3;
                if (Math.hypot(sim.fpvX - rp.x, sim.fpvY - (rp.y + 1.1), sim.fpvZ - rp.z) < hitRad) {
                  hitEnemyTarget = true;
                  break;
                }
              }
              if (!hitEnemyTarget) {
                for (const comp of propsRef.current.companionsRef.current) {
                  if (comp.ownerId === localPlayerId) continue;
                  if (Math.hypot(sim.fpvX - comp.x, sim.fpvY - (comp.y + 1.1), sim.fpvZ - comp.z) < 2.2) {
                    hitEnemyTarget = true;
                    break;
                  }
                }
              }
            }

            if (hitSolidWorld || hitEnemyTarget || (fpvArmed && sim.fpvY <= fpvSurfaceY) || nowMs >= sim.fpvExpiresAt) {
              detonateUkFpv(false);
            } else if (now - sim.fpvLastSync > 55) {
              sim.fpvLastSync = now;
              propsRef.current.onMoveUkFpv(sim.fpvX, sim.fpvY, sim.fpvZ, sim.fpvYaw, sim.fpvPitch);
            }
          } else if (sim.tacMode !== 'none') {
            // Keep body stationary while operating overhead UAV or Satellite targeting feed
            sim.currentSpeed = 0;
            sim.isSprinting = false;
            sim.vy = 0;
            sim.y = groundHeightAt(sim.x, sim.z);

            if (sim.tacMode === 'russia_sat' || sim.tacMode === 'admin_nuke_sat') {
              const panRight = THREE.MathUtils.clamp(strafeIn + (touch.satPanX || 0), -1.5, 1.5);
              const panDown = THREE.MathUtils.clamp(-forwardIn + (touch.satPanY || 0), -1.5, 1.5);
              const panSpeed = 205 * (sim.satHeight / 255);
              if (panRight !== 0 || panDown !== 0 || touch.satStepX || touch.satStepZ) {
                sim.satX = THREE.MathUtils.clamp(
                  sim.satX + panRight * panSpeed * dt + (touch.satStepX || 0),
                  -210,
                  210
                );
                sim.satZ = THREE.MathUtils.clamp(
                  sim.satZ + panDown * panSpeed * dt + (touch.satStepZ || 0),
                  -210,
                  210
                );
                touch.satStepX = 0;
                touch.satStepZ = 0;
                sim.lastHudSync = 0;
              }
              if (touch.satZoomDelta) {
                sim.satHeight = THREE.MathUtils.clamp(sim.satHeight + touch.satZoomDelta, 50, 350);
                touch.satZoomDelta = 0;
                sim.lastHudSync = 0;
              }
              if (touch.satResetPressed) {
                sim.satX = 0;
                sim.satZ = 0;
                sim.satHeight = 255;
                touch.satResetPressed = false;
                sim.lastHudSync = 0;
              }
            }
          } else if (inVehicle) {
            const ascendIn =
              (keys.has('Space') ? 1 : 0) -
              (keys.has('KeyC') || keys.has('ControlLeft') ? 1 : 0);

            const prevVehicleY = vehicleState.y;
            vehicleState.yaw = sim.yaw;
            vehicleState.pitch = sim.pitch;
            const turretSteerIn = canVehicleIndependentTurret(localVehicleId)
              ? (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0)
              : 0;
            stepVehiclePhysics(
              vehicleState,
              localVehicleId,
              {
                forwardIn,
                strafeIn,
                ascendIn,
                boost: shiftDown,
                mouseTurnRate: sim.mouseTurnImpulse,
                peekMode: canVehicleAerialRoll(localVehicleId) ? sim.peekInput.stance : 'none',
                turretSteerIn,
                mouseTurretDelta: sim.mouseTurretDelta,
              },
              groundHeightAt,
              dt
            );
            sim.mouseTurretDelta = 0;

            // Solid 3D obstacle collision enforcement for ALL ground vehicles, drones, helicopters & jets
            const isGroundVehicle =
              localVehicleId === 'kamikaze_car' ||
              localVehicleId === 't90' ||
              localVehicleId === 'nuclear_truck' ||
              localVehicleId === 'gendarmerie_4x4';
            const colR = isGroundVehicle
              ? localVehicleId === 'kamikaze_car'
                ? 0.72
                : localVehicleId === 'gendarmerie_4x4'
                  ? 1.65
                  : localVehicleId === 't90'
                    ? 2.35
                    : 2.6
              : vSpec.category === 'drone'
                ? 1.35
                : vSpec.category === 'helicopter'
                  ? 3.0
                  : 3.4;
            const colMinYOff = isGroundVehicle
              ? 0.05
              : vSpec.category === 'drone'
                ? -0.55
                : vSpec.category === 'helicopter'
                  ? -1.1
                  : -1.0;
            const colMaxYOff = isGroundVehicle
              ? localVehicleId === 'nuclear_truck'
                ? 3.5
                : localVehicleId === 't90'
                  ? 2.6
                  : localVehicleId === 'gendarmerie_4x4'
                    ? 2.2
                    : 1.0
              : vSpec.category === 'drone'
                ? 0.75
                : vSpec.category === 'helicopter'
                  ? 2.3
                  : 1.8;

            const resolved3D = resolveEntityWorldCollision3D({
              x: vehicleState.x,
              y: vehicleState.y,
              z: vehicleState.z,
              prevY: prevVehicleY,
              vx: vehicleState.vx,
              vy: vehicleState.vy,
              vz: vehicleState.vz,
              radius: colR,
              minYOffset: colMinYOff,
              maxYOffset: colMaxYOff,
              colliders: getActiveColliders(),
              allowWater: !isGroundVehicle,
              maxAirRadius:
                vSpec.category === 'jet'
                  ? WORLD_AIRSPACE_RADIUS
                  : vSpec.category === 'helicopter'
                    ? 265
                    : 255,
            });
            vehicleState.x = resolved3D.x;
            vehicleState.z = resolved3D.z;
            vehicleState.vx = resolved3D.vx;
            vehicleState.vy = resolved3D.vy;
            vehicleState.vz = resolved3D.vz;
            if (isGroundVehicle) {
              vehicleState.y = groundHeightAt(vehicleState.x, vehicleState.z);
            } else {
              vehicleState.y = resolved3D.y;
              if (resolved3D.collided) {
                vehicleState.airspeed = Math.max(vSpec.minSpeed, vehicleState.airspeed * 0.9);
              }
            }

            // Ground vehicle ram / crush collision check for T-90 Panzer, Nuclear Handler & Gendarmerie 4x4
            if (
              localVehicleId === 't90' ||
              localVehicleId === 'nuclear_truck' ||
              localVehicleId === 'gendarmerie_4x4'
            ) {
              const hitRadius =
                localVehicleId === 't90' ? 4.4 : localVehicleId === 'nuclear_truck' ? 5.4 : 3.2;
              const fwdX = -Math.sin(vehicleState.yaw);
              const fwdZ = -Math.cos(vehicleState.yaw);
              for (const rp of remotePlayersRef.current) {
                if (rp.id === localPlayerId || !rp.alive) continue;
                const dx = rp.x - vehicleState.x;
                const dz = rp.z - vehicleState.z;
                const distXZ = Math.hypot(dx, dz);
                if (distXZ <= hitRadius && Math.abs(vehicleState.y - rp.y) < 3.6) {
                  const lastHitAt = lastRamAtMap.get(rp.id) || 0;
                  if (now - lastHitAt >= 650) {
                    const invD = distXZ > 0.05 ? 1 / distXZ : 1;
                    const dot = Math.abs((dx * invD) * fwdX + (dz * invD) * fwdZ);
                    const crush = computeVehicleCrushDamage(localVehicleId, vehicleState.airspeed, dot);
                    if (crush > 0) {
                      lastRamAtMap.set(rp.id, now);
                      sim.hitmarkerAt = now;
                      soundEngine.playHitmarker(true);
                      propsRef.current.onSendVehicleRam?.(rp.id, vehicleState.airspeed, dot);
                    }
                  }
                }
              }
            }

            sim.x = vehicleState.x;
            sim.y = vehicleState.y;
            sim.z = vehicleState.z;
            sim.yaw = vehicleState.yaw;
            sim.pitch = vehicleState.pitch;
            sim.bankRoll = vehicleState.visualRoll;
            sim.turretYaw = vehicleState.turretYaw;
            sim.currentSpeed = Math.abs(vehicleState.airspeed);
            sim.isSprinting = false;
          } else {
            sim.holdingBreath = isScopedOptic && shiftDown && sim.stamina > 6;
            const sprinting =
              !effectiveCrouch &&
              !sim.ads &&
              shiftDown &&
              sim.stamina > 4 &&
              forwardIn > 0;
            sim.isSprinting = sprinting;

            if (sprinting) sim.stamina = Math.max(0, sim.stamina - 22 * dt);
            else if (sim.holdingBreath) sim.stamina = Math.max(0, sim.stamina - 16 * dt);
            else sim.stamina = Math.min(100, sim.stamina + 14 * dt);

            const baseSpeed = sprinting
              ? 12.6
              : effectiveCrouch
              ? 5.0
              : sim.ads
              ? 4.6
              : 8.4;

            const moveX = _forward.x * forwardIn + _right.x * strafeIn;
            const moveZ = _forward.z * forwardIn + _right.z * strafeIn;
            const mag = Math.hypot(moveX, moveZ);
            if (mag > 0.001) {
              const stepScale = Math.min(1, mag) * baseSpeed;
              const nx = (moveX / mag) * stepScale * dt;
              const nz = (moveZ / mag) * stepScale * dt;
              sim.x += nx;
              sim.z += nz;
              sim.walkDist += Math.hypot(nx, nz);
              sim.currentSpeed = stepScale;
              if (sim.grounded && sim.walkDist >= sim.nextStepDist) {
                sim.nextStepDist = sim.walkDist + (sprinting ? 1.75 : effectiveCrouch ? 2.45 : 2.15);
                soundEngine.playFootstep(sprinting, effectiveCrouch);
              }
            } else {
              sim.currentSpeed = 0;
            }

            const resolved = resolvePlayerWorldCollision(sim.x, sim.z, 0.88, getActiveColliders(), sim.y);
            sim.x = resolved.x;
            sim.z = resolved.z;

            const gh = groundHeightAt(sim.x, sim.z);
            if (sim.grounded) sim.coyoteTimer = 0.1;
            else sim.coyoteTimer = Math.max(0, sim.coyoteTimer - dt);

            if (sim.jumpBuffer > 0) sim.jumpBuffer = Math.max(0, sim.jumpBuffer - dt);
            if (sim.jumpBuffer > 0 && sim.coyoteTimer > 0) {
              sim.crouched = false;
              sim.vy = 8.4;
              sim.grounded = false;
              sim.coyoteTimer = 0;
              sim.jumpBuffer = 0;
            }

            sim.vy -= 21 * dt;
            sim.y += sim.vy * dt;
            if (sim.y <= gh) {
              sim.y = gh;
              sim.vy = 0;
              sim.grounded = true;
            } else {
              sim.grounded = false;
            }
          }
        }

        // Compute instantaneous velocity vectors for smooth remote dead-reckoning
        sim.vx = (sim.x - prevSimX) / dt;
        if (inVehicle || sim.dogActive || sim.fpvActive) {
          sim.vy = (sim.y - prevSimY) / dt;
        }
        sim.vz = (sim.z - prevSimZ) / dt;

        // Continuous Vehicle Engine / Rotor Audio (local vehicle + remote spatialized vehicles/drones/aircraft)
        if (sim.fpvActive && !inVehicle) {
          soundEngine.updateVehicleAudio('kamikaze_drone', 0.85, false, !modalOpen && !isDead);
        } else {
          soundEngine.updateVehicleAudio(
            localVehicleId,
            vehicleState.airspeed / Math.max(1, vSpec.maxSpeed),
            vehicleState.afterburner,
            inVehicle && !modalOpen && !isDead
          );
        }

        remoteAudioSources.length = 0;
        for (const rp of propsRef.current.remotePlayersRef.current) {
          if (rp.id === localPlayerId || !rp.alive || rp.vehicleId === 'none') continue;
          const rm = remoteMeshes.get(rp.id);
          const rvSpec = VEHICLES[rp.vehicleId];
          const spd = Math.hypot(rp.vx || 0, rp.vy || 0, rp.vz || 0);
          remoteAudioSources.push({
            id: `rp:${rp.id}`,
            vehicleId: rp.vehicleId,
            x: rm ? rm.group.position.x : rp.x,
            y: rm ? rm.group.position.y : rp.y,
            z: rm ? rm.group.position.z : rp.z,
            vx: rp.vx || 0,
            vy: rp.vy || 0,
            vz: rp.vz || 0,
            maxSpeed: rvSpec?.maxSpeed,
            afterburner: rvSpec?.category === 'jet' && spd > rvSpec.cruiseSpeed * 1.12,
          });
        }
        for (const dr of propsRef.current.fpvDronesRef.current) {
          if (dr.ownerId === localPlayerId && sim.fpvActive) continue;
          const dm = fpvDroneMeshes.get(dr.id);
          const dVel = fpvDroneVel.get(dr.id);
          remoteAudioSources.push({
            id: `fpv:${dr.id}`,
            vehicleId: 'kamikaze_drone',
            x: dm ? dm.position.x : dr.x,
            y: dm ? dm.position.y : dr.y,
            z: dm ? dm.position.z : dr.z,
            vx: dVel?.vx || 0,
            vy: dVel?.vy || 0,
            vz: dVel?.vz || 0,
            maxSpeed: VEHICLES.kamikaze_drone.maxSpeed,
          });
        }
        const listenerYaw = sim.dogActive
          ? sim.dogYaw
          : sim.fpvActive
            ? sim.fpvYaw
            : inVehicle
              ? vehicleState.yaw
              : sim.yaw;
        const listenerX = inVehicle
          ? vehicleState.x
          : sim.fpvActive
            ? sim.fpvX
            : sim.dogActive
              ? sim.dogX
              : sim.x;
        const listenerY = inVehicle
          ? vehicleState.y + 1.5
          : sim.fpvActive
            ? sim.fpvY
            : sim.dogActive
              ? sim.dogY + 0.8
              : sim.y + sim.eyeHeight;
        const listenerZ = inVehicle
          ? vehicleState.z
          : sim.fpvActive
            ? sim.fpvZ
            : sim.dogActive
              ? sim.dogZ
              : sim.z;
        soundEngine.updateRemoteVehiclesAudio(
          { x: listenerX, y: listenerY, z: listenerZ, yaw: listenerYaw },
          remoteAudioSources,
          !modalOpen && !isDead
        );

        // Flashlight beam & eye height damping
        flashlight.intensity = !inVehicle && !sim.dogActive && !isDead && sim.flashlightOn ? 4.8 : 0;
        const targetEye = effectiveCrouch ? 1.04 : 1.65;
        sim.eyeHeight = THREE.MathUtils.damp(sim.eyeHeight, targetEye, 14, dt);

        // Trauma shake & Recoil damping
        sim.trauma = Math.max(0, sim.trauma - dt * 1.9);
        sim.recoilPitch = THREE.MathUtils.damp(sim.recoilPitch, 0, 14, dt);
        sim.recoilKickZ = THREE.MathUtils.damp(sim.recoilKickZ, 0, 16, dt);

        const shake = sim.trauma * sim.trauma * 0.045;

        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.copy(fogColor);
          scene.fog.density =
            sim.tacMode === 'russia_sat' || sim.tacMode === 'admin_nuke_sat'
              ? wwiiiActive
                ? 0.0018
                : 0.001
              : sim.tacMode === 'usa_uav'
              ? wwiiiActive
                ? 0.0032
                : 0.0022
              : wwiiiActive
              ? 0.0068
              : 0.0046;
        }

        if (nukeFlightState.active) {
          const span = Math.max(1, nukeFlightState.impactAt - nukeFlightState.launchAt);
          const t = THREE.MathUtils.clamp((Date.now() - nukeFlightState.launchAt) / span, 0, 1);
          const mx = THREE.MathUtils.lerp(nukeFlightState.ox, nukeFlightState.tx, t);
          const mz = THREE.MathUtils.lerp(nukeFlightState.oz, nukeFlightState.tz, t);
          const my = THREE.MathUtils.lerp(nukeFlightState.oy, nukeFlightState.ty + 1.5, t) + Math.sin(t * Math.PI) * 58;
          const nt = Math.min(1, t + 0.02);
          const nmx = THREE.MathUtils.lerp(nukeFlightState.ox, nukeFlightState.tx, nt);
          const nmz = THREE.MathUtils.lerp(nukeFlightState.oz, nukeFlightState.tz, nt);
          const nmy = THREE.MathUtils.lerp(nukeFlightState.oy, nukeFlightState.ty + 1.5, nt) + Math.sin(nt * Math.PI) * 58;
          nukeFlightMesh.visible = true;
          nukeFlightMesh.position.set(mx, my, mz);
          nukeFlightMesh.lookAt(nmx, nmy, nmz);
        }

        const isTrackingNukeMissile =
          nukeFlightState.active &&
          (nukeFlightState.launcherId === localPlayerId || nukeFlightState.launcherId === 'admin') &&
          sim.tacMode === 'none';

        const hideFpViewModel =
          isScopedOptic ||
          inVehicle ||
          sim.tacMode !== 'none' ||
          sim.fpvActive ||
          sim.dogActive ||
          isTrackingNukeMissile ||
          isDead;
        if (currentWeaponVm) currentWeaponVm.visible = !hideFpViewModel;

        if (isDead) {
          // Smooth Dying Fall Animation: camera drops and rolls sideways onto the forest floor
          const fallElapsed = Math.max(0, (now - sim.dyingStartedAt) / 1150);
          const fallEase = 1 - Math.pow(1 - Math.min(1, fallElapsed), 2.4);
          const floorY = groundHeightAt(sim.x, sim.z);
          const camY = THREE.MathUtils.lerp(sim.y + sim.eyeHeight, floorY + 0.28, fallEase);
          camera.position.set(sim.x, camY, sim.z);
          camera.rotation.set(
            THREE.MathUtils.lerp(sim.pitch, -0.18, fallEase),
            sim.yaw,
            THREE.MathUtils.lerp(0, 0.88, fallEase),
            'YXZ'
          );
        } else if (isTrackingNukeMissile) {
          // 3RD-PERSON NUCLEAR ICBM CHASE CAMERA (Admin watches missile all the way to impact)
          const dirX = nukeFlightState.tx - nukeFlightState.ox;
          const dirZ = nukeFlightState.tz - nukeFlightState.oz;
          const dirLen = Math.max(1, Math.hypot(dirX, dirZ));
          const ux = dirX / dirLen;
          const uz = dirZ / dirLen;
          const desiredX = nukeFlightMesh.position.x - ux * 11.5;
          const desiredZ = nukeFlightMesh.position.z - uz * 11.5;
          const desiredY = Math.max(groundHeightAt(desiredX, desiredZ) + 4.0, nukeFlightMesh.position.y + 3.8);
          if (snapNukeCamera) {
            nukeCamPos.set(desiredX, desiredY, desiredZ);
            snapNukeCamera = false;
          } else {
            nukeCamPos.x = THREE.MathUtils.damp(nukeCamPos.x, desiredX, 14, dt);
            nukeCamPos.y = THREE.MathUtils.damp(nukeCamPos.y, desiredY, 14, dt);
            nukeCamPos.z = THREE.MathUtils.damp(nukeCamPos.z, desiredZ, 14, dt);
          }
          camera.position.copy(nukeCamPos);
          camera.lookAt(
            nukeFlightMesh.position.x + ux * 6,
            Math.max(nukeFlightState.ty + 0.5, nukeFlightMesh.position.y - 0.8),
            nukeFlightMesh.position.z + uz * 6
          );
        } else if (sim.tacMode === 'usa_uav') {
          // USA UAV Overhead Camera centered on local operative
          const uavHeight = groundHeightAt(sim.x, sim.z) + 68;
          camera.position.set(sim.x, uavHeight, sim.z);
          camera.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');
        } else if (sim.tacMode === 'russia_sat' || sim.tacMode === 'admin_nuke_sat') {
          // Russia & Admin Nuclear Orbital Satellite Camera with zoom in/out & N/S/E/W pan across the 280m x 280m battlefield
          camera.position.set(sim.satX, sim.satHeight, sim.satZ);
          camera.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');
        } else if (sim.fpvActive) {
          // UK FPV Kamikaze Drone First-Person Goggle Camera
          camera.position.set(sim.fpvX, sim.fpvY, sim.fpvZ);
          camera.rotation.set(sim.fpvPitch, sim.fpvYaw, sim.fpvRoll, 'YXZ');
        } else if (sim.dogActive && localDogGroup) {
          // THIRD-PERSON 3D ROBOT DOG CAMERA (China Special)
          localDogGroup.position.set(sim.dogX, sim.dogY, sim.dogZ);
          localDogGroup.rotation.set(0, sim.dogYaw, 0, 'YXZ');
          animateRobotDogMesh(localDogGroup, sim.dogWalkPhase, sim.dogMoving, sim.dogPitch);

          const aimX = -Math.sin(sim.dogYaw) * Math.cos(sim.dogPitch);
          const aimY = Math.sin(sim.dogPitch);
          const aimZ = -Math.cos(sim.dogYaw) * Math.cos(sim.dogPitch);
          const desiredX = sim.dogX - aimX * 3.1;
          const desiredZ = sim.dogZ - aimZ * 3.1;
          const minCamY = groundHeightAt(desiredX, desiredZ) + 0.72;
          const desiredY = Math.max(minCamY, sim.dogY + 1.55 - aimY * 1.1);

          if (snapDogCamera) {
            dogCamPos.set(desiredX, desiredY, desiredZ);
            snapDogCamera = false;
          } else {
            dogCamPos.x = THREE.MathUtils.damp(dogCamPos.x, desiredX, 15, dt);
            dogCamPos.y = THREE.MathUtils.damp(dogCamPos.y, desiredY, 15, dt);
            dogCamPos.z = THREE.MathUtils.damp(dogCamPos.z, desiredZ, 15, dt);
          }

          camera.position.set(
            dogCamPos.x + (Math.random() - 0.5) * shake,
            dogCamPos.y + (Math.random() - 0.5) * shake,
            dogCamPos.z + (Math.random() - 0.5) * shake
          );
          camera.lookAt(
            sim.dogX + aimX * 14,
            sim.dogY + 0.72 + aimY * 14,
            sim.dogZ + aimZ * 14
          );
        } else if (inVehicle && localVehicleGroup) {
          if (sim.tacMode !== 'none' || sim.fpvActive || sim.dogActive) {
            clearPeekState();
          }
          // THIRD-PERSON VEHICLE VIEW (mandatory for ALL Admin vehicles!)
          localVehicleGroup.position.set(vehicleState.x, vehicleState.y, vehicleState.z);
          localVehicleGroup.rotation.order = 'YXZ';
          localVehicleGroup.rotation.y = vehicleState.yaw;
          localVehicleGroup.rotation.x = vehicleState.visualPitch;
          localVehicleGroup.rotation.z = vehicleState.visualRoll;
          if (canVehicleIndependentTurret(localVehicleId)) {
            const tPivot = localVehicleGroup.getObjectByName('turretPivot');
            if (tPivot) {
              tPivot.rotation.y = vehicleState.turretYaw;
            }
            const bPivot = localVehicleGroup.getObjectByName('barrelPivot');
            if (bPivot) {
              bPivot.rotation.x = THREE.MathUtils.clamp(vehicleState.pitch * 0.72, -0.18, 0.45);
            }
          }
          animateVehicleParts(localVehicleGroup, dt, now, {
            throttle: vehicleState.throttle,
            afterburner: vehicleState.afterburner,
            wheelAngle: vehicleState.wheelAngle,
            steerAngle: vehicleState.steerAngle,
            nukeExpended: wwiiiActive || Boolean(wwiiiStateProp?.launching) || sim.missileAmmo <= 0,
          });
          if (nowMs < sim.flareBurstUntil && Math.random() < 0.7) {
            spawnFlareVolleyParticles(vehicleState.x, vehicleState.y, vehicleState.z, vehicleState.yaw);
          }

          const offset = getVehicleChaseCameraOffset(localVehicleId);
          const camYaw =
            vehicleState.yaw + (canVehicleIndependentTurret(localVehicleId) ? vehicleState.turretYaw : 0);
          const aimX = -Math.sin(camYaw) * Math.cos(vehicleState.pitch);
          const aimY = Math.sin(vehicleState.pitch);
          const aimZ = -Math.cos(camYaw) * Math.cos(vehicleState.pitch);

          const desiredX = vehicleState.x - aimX * offset.back;
          const desiredZ = vehicleState.z - aimZ * offset.back;
          const minCamY = groundHeightAt(desiredX, desiredZ) + 1.05;
          const desiredY = Math.max(minCamY, vehicleState.y + offset.up - aimY * offset.back * 0.45);

          if (snapChaseCamera) {
            chaseCamPos.set(desiredX, desiredY, desiredZ);
            snapChaseCamera = false;
          } else {
            chaseCamPos.x = THREE.MathUtils.damp(chaseCamPos.x, desiredX, 13, dt);
            chaseCamPos.y = THREE.MathUtils.damp(chaseCamPos.y, desiredY, 13, dt);
            chaseCamPos.z = THREE.MathUtils.damp(chaseCamPos.z, desiredZ, 13, dt);
          }

          camera.position.set(
            chaseCamPos.x + (Math.random() - 0.5) * shake,
            chaseCamPos.y + (Math.random() - 0.5) * shake,
            chaseCamPos.z + (Math.random() - 0.5) * shake
          );
          camera.lookAt(
            vehicleState.x + aimX * offset.lookAhead,
            vehicleState.y + aimY * offset.lookAhead + 0.6,
            vehicleState.z + aimZ * offset.lookAhead
          );
          if (vSpec.category === 'jet' || vSpec.category === 'helicopter') {
            const aerialExtraTilt = canVehicleAerialRoll(localVehicleId)
              ? Math.sin(vehicleState.extraRoll) * 0.24
              : 0;
            camera.rotateZ(vehicleState.bankRoll * 0.22 + aerialExtraTilt);
          }
        } else {
          if (inVehicle || sim.tacMode !== 'none' || sim.fpvActive || sim.dogActive) {
            clearPeekState();
          }
          const activePeekMode = sanitizePeekStanceForWeapon(sim.peekInput.stance, effectiveWeaponId);
          const peekSide = getPeekStanceSide(activePeekMode);
          const isBlindFiring = isBlindFireStance(activePeekMode);

          // FIRST-PERSON INFANTRY VIEW
          const walkBob = sim.grounded && !sim.ads ? Math.sin(sim.walkDist * 2.1) * (effectiveCrouch ? 0.02 : 0.045) : 0;
          let swayPitch = 0;
          let swayYaw = 0;
          if (isScopedOptic) {
            const swayAmp = (sim.holdingBreath ? 0.0005 : 0.0022) * (effectiveCrouch ? 0.55 : 1);
            swayPitch = Math.sin(now * 0.0021) * swayAmp;
            swayYaw = Math.cos(now * 0.0014) * swayAmp * 0.7;
          }

          let targetPeekX = 0;
          let targetPeekY = 0;
          let targetPeekRoll = 0;
          if (peekSide !== 0) {
            if (isBlindFiring) {
              // Head & body stay tucked behind cover!
              targetPeekX = 0;
              targetPeekY = -0.08;
              targetPeekRoll = -peekSide * 0.08;
            } else {
              // Tactical peek shifts head laterally with collision clamping against walls
              _right.set(Math.cos(sim.yaw), 0, -Math.sin(sim.yaw)).normalize();
              let maxShift = 0.52;
              _v1.set(sim.x, sim.y + sim.eyeHeight, sim.z);
              _v2.copy(_right).multiplyScalar(peekSide);
              _raycaster.set(_v1, _v2);
              _raycaster.far = 0.74;
              const sideHits = _raycaster.intersectObjects(worldCollidableMeshes, true);
              if (sideHits.length > 0) {
                maxShift = Math.max(0.05, Math.min(maxShift, sideHits[0].distance - 0.2));
              }
              targetPeekX = peekSide * maxShift;
              targetPeekY = -0.06;
              targetPeekRoll = -peekSide * 0.22;
            }
          }
          sim.peekOffsetX = THREE.MathUtils.damp(sim.peekOffsetX, targetPeekX, 16, dt);
          sim.peekOffsetY = THREE.MathUtils.damp(sim.peekOffsetY, targetPeekY, 16, dt);
          sim.peekRoll = THREE.MathUtils.damp(sim.peekRoll, targetPeekRoll, 16, dt);

          _right.set(Math.cos(sim.yaw), 0, -Math.sin(sim.yaw)).normalize();
          camera.position.set(
            sim.x + _right.x * sim.peekOffsetX + (Math.random() - 0.5) * shake,
            sim.y + sim.eyeHeight + sim.peekOffsetY + walkBob + (Math.random() - 0.5) * shake,
            sim.z + _right.z * sim.peekOffsetX + (Math.random() - 0.5) * shake
          );
          camera.rotation.set(sim.pitch + sim.recoilPitch + swayPitch, sim.yaw + swayYaw, sim.peekRoll, 'YXZ');
        }

        const jetFovBoost =
          inVehicle && vSpec.category === 'jet'
            ? THREE.MathUtils.clamp((vehicleState.airspeed - vSpec.cruiseSpeed) * 0.35, -3, 12) +
              (vehicleState.afterburner ? 4 : 0)
            : 0;
        const targetFov =
          sim.tacMode === 'usa_uav' || sim.tacMode === 'russia_sat' || sim.tacMode === 'admin_nuke_sat'
            ? 74
            : sim.fpvActive
            ? 92
            : sim.dogActive || isTrackingNukeMissile
            ? 76
            : sim.ads && !inVehicle
            ? scopeSpec.fov
            : 72 + jetFovBoost;
        if (Math.abs(camera.fov - targetFov) > 0.08) {
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 14, dt);
          camera.updateProjectionMatrix();
        }

        const activePeekMode =
          sim.tacMode !== 'none' || sim.fpvActive || sim.dogActive || isDead
            ? 'none'
            : inVehicle
              ? canVehicleAerialRoll(localVehicleId)
                ? sim.peekInput.stance
                : 'none'
              : sanitizePeekStanceForWeapon(sim.peekInput.stance, effectiveWeaponId);
        const peekSide = getPeekStanceSide(activePeekMode);
        const isBlindFiring = isBlindFireStance(activePeekMode);
        const weaponCamActive =
          phase === 'playing' &&
          !isDead &&
          !inVehicle &&
          !sim.dogActive &&
          !sim.fpvActive &&
          sim.tacMode === 'none' &&
          canUseBlindFireCornerCamera(localCountry, activePeekMode);

        if (currentWeaponVm && currentWeaponVm.visible) {
          const eatingPotato =
            effectiveWeaponId === 'potato' && now < sim.potatoBiteUntil
              ? Math.sin(((sim.potatoBiteUntil - now) / 340) * Math.PI)
              : 0;
          const adsOffset = sim.ads ? -0.2 : 0;
          const targetVmX = isBlindFiring
            ? peekSide * 0.48
            : THREE.MathUtils.lerp(0.24 + adsOffset, 0.03, eatingPotato);
          const targetVmY =
            (isBlindFiring ? -0.15 : THREE.MathUtils.lerp(-0.22, -0.08, eatingPotato)) +
            Math.sin(sim.walkDist * 2.1) * 0.008;
          const targetVmZ =
            (isBlindFiring ? -0.58 : THREE.MathUtils.lerp(-0.48, -0.25, eatingPotato)) +
            sim.recoilKickZ;
          const targetVmRoll = isBlindFiring ? -peekSide * 0.34 : eatingPotato * 0.35;

          currentWeaponVm.position.x = THREE.MathUtils.damp(currentWeaponVm.position.x, targetVmX, 16, dt);
          currentWeaponVm.position.y = THREE.MathUtils.damp(currentWeaponVm.position.y, targetVmY, 16, dt);
          currentWeaponVm.position.z = THREE.MathUtils.damp(currentWeaponVm.position.z, targetVmZ, 16, dt);
          sim.vmPeekRoll = THREE.MathUtils.damp(sim.vmPeekRoll, targetVmRoll, 16, dt);
          currentWeaponVm.rotation.set(eatingPotato * 0.28, 0, sim.vmPeekRoll, 'YXZ');
        }

        camera.updateMatrixWorld(true);
        currentWeaponVm?.updateMatrixWorld(true);
        if (weaponCamActive) {
          const muzzleAnchor = currentWeaponVm?.getObjectByName('muzzle');
          _forward.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
          if (muzzleAnchor) {
            muzzleAnchor.getWorldPosition(_v1);
          } else {
            _right.set(Math.cos(sim.yaw), 0, -Math.sin(sim.yaw)).normalize();
            _v1.copy(camera.position).addScaledVector(_right, peekSide * 0.48).addScaledVector(_forward, 0.85);
          }
          _v1.addScaledVector(_forward, 0.06);
          _v1.y += 0.04;
          weaponCam.position.copy(_v1);
          weaponCam.rotation.set(sim.pitch + sim.recoilPitch, sim.yaw, -peekSide * 0.06, 'YXZ');
          weaponCam.updateMatrixWorld(true);
        }

        const isLoud = isOperativeLoud({
          vehicleId: localVehicleId,
          sprinting: sim.isSprinting,
          crouched: effectiveCrouch,
          msSinceLastShot: now - sim.lastShotAt,
          movingSpeed: sim.currentSpeed,
        });

        // Network sync at ~18Hz
        if (now - sim.lastNetSync > 55) {
          sim.lastNetSync = now;
          propsRef.current.onSendMove(
            sim.x,
            sim.y,
            sim.z,
            sim.yaw,
            sim.pitch,
            effectiveWeaponId,
            effectiveCrouch,
            activePeekMode,
            isLoud,
            sim.vx,
            sim.vy,
            sim.vz,
            sim.bankRoll,
            sim.turretYaw
          );
        }

        // HUD snapshot sync at ~10Hz
        if (now - sim.lastHudSync > 95) {
          sim.lastHudSync = now;
          let rangeMeters: number | null = null;
          if (isScopedOptic) {
            _raycaster.setFromCamera(_centerNdc, camera);
            _raycaster.far = 320;
            let rangeTargetList = worldCollidableMeshes;
            if (remoteTargets.length > 0) {
              _rangeTargets.length = 0;
              for (let ti = 0; ti < remoteTargets.length; ti++) _rangeTargets.push(remoteTargets[ti]);
              for (let wi = 0; wi < worldCollidableMeshes.length; wi++) _rangeTargets.push(worldCollidableMeshes[wi]);
              rangeTargetList = _rangeTargets;
            }
            const rangeHits = _raycaster.intersectObjects(rangeTargetList, true);
            rangeMeters = rangeHits.length > 0 ? Math.round(rangeHits[0].distance) : null;
          }
          sim.scopeRangeMeters = rangeMeters;

          const wSpec = WEAPONS[effectiveWeaponId];
          const reloadRemMs =
            sim.missileAmmo < vSpec.missileCapacity && sim.missileNextRechargeAt > now
              ? sim.missileNextRechargeAt - now
              : 0;
          const reloadPct =
            vSpec.missileCooldownMs > 0 && sim.missileAmmo < vSpec.missileCapacity
              ? Math.round((1 - reloadRemMs / vSpec.missileCooldownMs) * 100)
              : 100;
          const agl = Math.max(0, Math.round(sim.y - groundHeightAt(sim.x, sim.z)));
          const readyAt = Math.max(sim.localEvilEyeReadyAt, selfPlayer?.evilEyeReadyAt || 0);
          const evilEyeCooldownSec = Math.max(0, Math.ceil((readyAt - nowMs) / 1000));
          const specialReadyAt = Math.max(sim.localSpecialReadyAt, selfPlayer?.specialReadyAt || 0);
          const specialCooldownSec =
            localCountry === 'algeria'
              ? evilEyeCooldownSec
              : Math.max(0, Math.ceil((specialReadyAt - nowMs) / 1000));
          const myCompanion = propsRef.current.companionsRef.current.find(
            (c) => c.ownerId === localPlayerId
          );
          if (sim.dogActive && myCompanion && myCompanion.hp <= 0) {
            recallChinaDog();
          }

          const flareReadySec = canVehicleDeployFlares(localVehicleId)
            ? Math.max(0, Math.ceil((sim.flareReadyAt - nowMs) / 1000))
            : 0;
          const flaresActive = canVehicleDeployFlares(localVehicleId) && nowMs < sim.flaresUntil;
          let aaLockTargetName: string | null = null;
          if (!inVehicle && !sim.dogActive && !sim.fpvActive && isHomingAaWeapon(effectiveWeaponId)) {
            camera.getWorldDirection(_forward);
            const locked = acquireAaTarget(
              { x: camera.position.x, y: camera.position.y, z: camera.position.z },
              { dx: _forward.x, dy: _forward.y, dz: _forward.z },
              gatherAaCandidates()
            );
            if (locked) {
              aaLockTargetName = VEHICLES[locked.vehicleId]?.name || 'Air Target';
              if (locked.id !== sim.lastAaLockId && nowMs - sim.lastAaLockBeepAt > 750) {
                soundEngine.playAaLockBeep();
                sim.lastAaLockBeepAt = nowMs;
              }
              sim.lastAaLockId = locked.id;
            } else {
              sim.lastAaLockId = '';
            }
          } else {
            sim.lastAaLockId = '';
          }
          const aaMissileIncoming = activeProjectiles.some(
            (pr) =>
              !pr.homingDecoyed &&
              Boolean(pr.homingTargetId) &&
              (pr.homingTargetId === localPlayerId ||
                (sim.fpvActive && pr.homingTargetId === `fpv_${localPlayerId}`))
          );

          propsRef.current.onHudUpdate({
            hp: selfPlayer ? Math.round(selfPlayer.hp) : vSpec.maxHp,
            maxHp: vSpec.maxHp,
            armor: selfPlayer && !inVehicle ? Math.round(selfPlayer.armor || 0) : 0,
            maxArmor: selfPlayer?.maxArmor || ARMOR_MAX,
            ammo: wSpec.infiniteAmmo ? 999 : sim.ammoMap[effectiveWeaponId],
            reserve: wSpec.infiniteAmmo ? 999 : sim.reserveMap[effectiveWeaponId],
            magSize: wSpec.magSize,
            reloading: !wSpec.infiniteAmmo && now < sim.reloadingUntil,
            weaponId: effectiveWeaponId,
            vehicleId: localVehicleId,
            country: localCountry,
            stamina: Math.round(sim.stamina),
            speed: Math.round(sim.currentSpeed),
            airspeed: Math.round(Math.abs(vehicleState.airspeed)),
            altitude: agl,
            throttlePct: Math.round(vehicleState.throttle * 100),
            afterburner: vehicleState.afterburner,
            missileAmmo: sim.missileAmmo,
            missileMax: vSpec.missileCapacity,
            missileReloadPct: reloadPct,
            x: Math.round(sim.x),
            z: Math.round(sim.z),
            yaw: canVehicleIndependentTurret(localVehicleId) ? sim.yaw + sim.turretYaw : sim.yaw,
            turretYaw: sim.turretYaw,
            nearbyBlackbox: wwiiiActive ? null : getNearbyBlackbox(),
            nearWhitebox: !wwiiiActive && Math.hypot(sim.x - WHITEBOX_POS.x, sim.z - WHITEBOX_POS.z) < 5.5,
            hitmarkerAt: sim.hitmarkerAt,
            adsZoom: sim.ads,
            scopeZoomStep: sim.scopeZoomStep,
            scopeMagLabel: scopeSpec.magLabel,
            scopeRangeMeters: sim.scopeRangeMeters,
            holdingBreath: sim.holdingBreath,
            crouched: effectiveCrouch,
            flashlightOn: sim.flashlightOn,
            isStealthed: !isLoud,
            frozenSec: frozenRemMs > 0 ? Number((frozenRemMs / 1000).toFixed(1)) : 0,
            evilEyeCooldownSec,
            specialCooldownSec,
            incomingEvilEye,
            tacMode: sim.tacMode,
            satX: Math.round(sim.satX),
            satZ: Math.round(sim.satZ),
            satZoom: Number((255 / Math.max(50, sim.satHeight)).toFixed(1)),
            fpvActive: sim.fpvActive,
            fpvRemainingSec: sim.fpvActive
              ? Math.max(0, Math.ceil((sim.fpvExpiresAt - nowMs) / 1000))
              : 0,
            fpvSpeed: Math.round(sim.fpvSpeed),
            fpvAltitude: Math.max(0, Math.round(sim.fpvY - groundHeightAt(sim.fpvX, sim.fpvZ))),
            companionActive: sim.dogActive || Boolean(myCompanion),
            companionHp: myCompanion ? Math.round(myCompanion.hp) : sim.dogActive ? CHINA_ROBOT_DOG_MAX_HP : 0,
            companionMaxHp: myCompanion ? myCompanion.maxHp : CHINA_ROBOT_DOG_MAX_HP,
            companionSec: sim.dogActive
              ? Math.max(0, Math.ceil((sim.dogExpiresAt - nowMs) / 1000))
              : myCompanion
                ? Math.max(0, Math.ceil((myCompanion.expiresAt - nowMs) / 1000))
                : 0,
            dogActive: sim.dogActive,
            dogHp: myCompanion ? Math.round(myCompanion.hp) : sim.dogActive ? CHINA_ROBOT_DOG_MAX_HP : 0,
            dogMaxHp: myCompanion ? myCompanion.maxHp : CHINA_ROBOT_DOG_MAX_HP,
            dogSec: sim.dogActive ? Math.max(0, Math.ceil((sim.dogExpiresAt - nowMs) / 1000)) : 0,
            dyingActive: isDead,
            peekMode: activePeekMode,
            weaponCamActive,
            flareReadySec,
            flaresActive,
            aaLockTargetName,
            aaMissileIncoming,
            fps: sim.fps,
          });
        }
        if (
          Number.isNaN(lastSunSnapX) ||
          Math.abs(sim.x - lastSunSnapX) > 6 ||
          Math.abs(sim.z - lastSunSnapZ) > 6
        ) {
          const snapX = Math.round(sim.x / SUN_SHADOW_TEXEL) * SUN_SHADOW_TEXEL;
          const snapZ = Math.round(sim.z / SUN_SHADOW_TEXEL) * SUN_SHADOW_TEXEL;
          lastSunSnapX = snapX;
          lastSunSnapZ = snapZ;
          sunLight.target.position.set(snapX, 0, snapZ);
          sunLight.position.set(snapX + SUN_OFFSET_X, SUN_OFFSET_Y, snapZ + SUN_OFFSET_Z);
        }
        if (testCameraOverride) {
          camera.position.set(testCameraOverride.px, testCameraOverride.py, testCameraOverride.pz);
          camera.lookAt(testCameraOverride.lx, testCameraOverride.ly, testCameraOverride.lz);
          if (currentWeaponVm) currentWeaponVm.visible = false;
        }
        skyDome.position.copy(camera.position);
        renderScene(weaponCamActive && !testCameraOverride);
      } else {
        soundEngine.stopVehicleAudio();
        soundEngine.stopRemoteVehiclesAudio();
        if (testCameraOverride) {
          camera.position.set(testCameraOverride.px, testCameraOverride.py, testCameraOverride.pz);
          camera.lookAt(testCameraOverride.lx, testCameraOverride.ly, testCameraOverride.lz);
        }
        skyDome.position.copy(camera.position);
        renderScene(false);
      }
      winAny.__renderedFrames = (Number(winAny.__renderedFrames) || 0) + 1;
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    let testCameraOverride: {
      px: number;
      py: number;
      pz: number;
      lx: number;
      ly: number;
      lz: number;
    } | null = null;
    const winAny = window as unknown as Record<string, unknown>;
    winAny.__setSimPose = (x: number, z: number, yaw = 0, pitch = 0) => {
      testCameraOverride = null;
      sim.x = x;
      sim.z = z;
      sim.y = groundHeightAt(x, z);
      sim.vx = 0;
      sim.vy = 0;
      sim.vz = 0;
      sim.yaw = yaw;
      sim.pitch = pitch;
      sim.grounded = true;
    };
    winAny.__setTestCamera = (
      cam: { px: number; py: number; pz: number; lx: number; ly: number; lz: number } | null
    ) => {
      testCameraOverride = cam;
    };

    tick();

    return () => {
      disposed = true;
      delete winAny.__setSimPose;
      delete winAny.__setTestCamera;
      soundEngine.stopVehicleAudio();
      soundEngine.stopRemoteVehiclesAudio();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      data-testid="game-canvas-container"
      className="fixed inset-0 w-full h-full overflow-hidden bg-[#0b0e14]"
    />
  );
}
