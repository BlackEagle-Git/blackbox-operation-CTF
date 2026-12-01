import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  buildForestWorld,
  createOperativeMesh,
  createVehicleMesh,
  createWeaponViewModel,
  createWhiteboxSanctuaryMesh,
} from '../game/models.ts';
import {
  getScopeZoomSpec,
  getVehicleChaseCameraOffset,
  getWeaponBallistics,
  isOperativeLoud,
  isThirdPersonVehicle,
  VEHICLES,
  WEAPON_ORDER,
  WEAPONS,
} from '../game/rules.ts';
import { BLACKBOX_CHALLENGES } from '../game/cipherChallenges.ts';
import {
  getStructureColliders,
  groundHeightAt,
  resolvePlayerWorldCollision,
  WHITEBOX_POS,
} from '../game/worldLayout.ts';
import { soundEngine } from '../game/audio.ts';
import {
  createInitialVehicleState,
  stepVehiclePhysics,
  type VehiclePhysicsState,
} from '../game/vehiclePhysics.ts';
import type {
  BlackboxChallengePublic,
  CountryCode,
  GamePhase,
  NetworkMine,
  NetworkPickup,
  NetworkPlayer,
  VehicleId,
  WeaponId,
} from '../game/types.ts';

export type RemoteVisualEvent =
  | {
      kind: 'fire';
      playerId: string;
      weaponId: WeaponId;
      vehicleId: VehicleId;
      isSecondary?: boolean;
      ox: number;
      oy: number;
      oz: number;
      dx: number;
      dy: number;
      dz: number;
    }
  | {
      kind: 'explosion';
      x: number;
      y: number;
      z: number;
      radius: number;
    };

export interface HudLiveSnapshot {
  hp: number;
  maxHp: number;
  ammo: number;
  magSize: number;
  reloading: boolean;
  weaponId: WeaponId;
  vehicleId: VehicleId;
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
}

export interface TouchInputState {
  moveX: number;
  moveY: number;
  lookDx: number;
  lookDy: number;
  firing: boolean;
  secondaryFirePressed?: boolean;
  jumpPressed: boolean;
  interactPressed: boolean;
  adsTogglePressed?: boolean;
  cycleScopePressed?: boolean;
  crouchTogglePressed?: boolean;
  flashlightTogglePressed?: boolean;
}

interface GameCanvasProps {
  phase: GamePhase;
  localPlayerId: string | null;
  localVehicleId: VehicleId;
  localWeaponId: WeaponId;
  localCountry?: CountryCode;
  remotePlayersRef: React.MutableRefObject<NetworkPlayer[]>;
  minesRef: React.MutableRefObject<NetworkMine[]>;
  pickupsRef: React.MutableRefObject<NetworkPickup[]>;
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
    isLoud: boolean
  ) => void;
  onSendFire: (payload: {
    weaponId: WeaponId;
    isSecondary?: boolean;
    ox: number;
    oy: number;
    oz: number;
    dx: number;
    dy: number;
    dz: number;
    hitPlayerId?: string;
  }) => void;
  onSendFireHit: (weaponId: WeaponId, hitPlayerId: string, isSecondary?: boolean) => void;
  onSendExplosion: (
    x: number,
    y: number,
    z: number,
    radius: number,
    weaponId: WeaponId,
    isSecondary?: boolean
  ) => void;
  onPlaceMine: (x: number, z: number) => void;
  onPauseRequest: () => void;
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
  isSecondary?: boolean;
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
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 0.75 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(initW, initH);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const fogColor = new THREE.Color(0x233443);
    scene.background = fogColor;
    scene.fog = new THREE.FogExp2(0x233443, 0.0082);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(72, initW / initH, 0.1, 460);
    camera.rotation.order = 'YXZ';

    // 3-Point Outdoor Lighting Rig (Warm Sun Key + Cool Sky/Forest Fill + Rim Backlight)
    const sunLight = new THREE.DirectionalLight(0xffe1b8, 2.15);
    sunLight.position.set(65, 82, 48);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(isSoftwareGl ? 512 : 2048, isSoftwareGl ? 512 : 2048);
    sunLight.shadow.camera.left = -85;
    sunLight.shadow.camera.right = 85;
    sunLight.shadow.camera.top = 85;
    sunLight.shadow.camera.bottom = -85;
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 230;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    const hemi = new THREE.HemisphereLight(0x9ac6ed, 0x1e2c1a, 0.92);
    scene.add(hemi);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.48);
    rimLight.position.set(-70, 50, -80);
    scene.add(rimLight);

    // Optional GPU Post-Processing Bloom (skipped on software WebGL)
    let composer: EffectComposer | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.26, 0.35, 0.9);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
    }

    const renderScene = () => {
      if (composer) composer.render();
      else renderer.render(scene, camera);
    };

    // Build Upgraded World + Landmarks + Collidable Meshes for Real Ballistics
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const { worldCollidableMeshes, skyDome } = buildForestWorld(scene, maxAniso, isSoftwareGl);
    const { group: whiteboxGroup, flagMesh, ringMesh } = createWhiteboxSanctuaryMesh();
    scene.add(whiteboxGroup);
    worldCollidableMeshes.push(whiteboxGroup);

    const colliders = getStructureColliders();

    // Dynamic Muzzle Flash PointLight + Muzzle Star Mesh
    const muzzleLight = new THREE.PointLight(0xffb84d, 0, 16, 2);
    scene.add(muzzleLight);
    let muzzleFlashUntil = 0;

    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const muzzleFlashMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), flashMat);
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

    // Pooled Particle Ring Buffer (Zero-GC InstancedMesh with per-instance colors)
    const PARTICLE_CAP = 240;
    const particleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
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
      baseScale = 1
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
        p.maxLife = 0.28 + Math.random() * 0.36;
        p.scale = baseScale * (0.65 + Math.random() * 0.85);
        p.color = colorHex;
      }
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

    // Visual entity caches for remote players, mines, and pickups
    const remoteMeshes = new Map<
      string,
      { group: THREE.Group; signature: string; hitFlashUntil: number }
    >();
    const mineMeshes = new Map<string, THREE.Group>();
    const pickupMeshes = new Map<string, THREE.Group>();
    const activeProjectiles: ActiveProjectile[] = [];

    // Shared Tracer Geometries per color cache
    const tracerUnitGeo = new THREE.CylinderGeometry(1, 1, 1, 6);
    tracerUnitGeo.rotateX(Math.PI / 2);

    function spawnBallisticProjectile(params: {
      ox: number;
      oy: number;
      oz: number;
      dx: number;
      dy: number;
      dz: number;
      weaponId: WeaponId;
      vehicleId: VehicleId;
      isLocalOwned: boolean;
      isSecondary?: boolean;
    }) {
      const ballistics = getWeaponBallistics(params.weaponId);
      const isVehicleShot = params.vehicleId !== 'none';
      const isMissile =
        Boolean(params.isSecondary) || params.weaponId === 'rpg' || params.weaponId === 'aa';
      const vSpec = VEHICLES[params.vehicleId];

      const speed = isVehicleShot
        ? params.isSecondary
          ? 96
          : 190
        : ballistics.muzzleSpeed;
      const gravity = isVehicleShot
        ? params.isSecondary
          ? 0.45
          : 1.4
        : ballistics.gravity;
      const tracerColor = isVehicleShot
        ? params.isSecondary
          ? 0x38bdf8
          : 0xf97316
        : ballistics.tracerColor;
      const tracerLen = isVehicleShot
        ? params.isSecondary
          ? 2.2
          : 2.8
        : ballistics.tracerLength;
      const tracerRad = isVehicleShot
        ? params.isSecondary
          ? 0.12
          : 0.055
        : ballistics.tracerRadius;
      const splashRadius = isVehicleShot
        ? params.isSecondary
          ? vSpec.missileSplashRadius
          : vSpec.splashRadius
        : WEAPONS[params.weaponId].splashRadius;

      let mesh: THREE.Object3D;
      if (isMissile) {
        const mGroup = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.11, 1.55, 8),
          new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.55 })
        );
        body.rotation.x = Math.PI / 2;
        const nose = new THREE.Mesh(
          new THREE.ConeGeometry(0.11, 0.42, 8),
          new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3, metalness: 0.4 })
        );
        nose.rotation.x = Math.PI / 2;
        nose.position.z = 0.96;
        const flame = new THREE.Mesh(
          new THREE.ConeGeometry(0.14, 0.9, 8),
          new THREE.MeshBasicMaterial({ color: 0xf59e0b })
        );
        flame.rotation.x = -Math.PI / 2;
        flame.position.z = -1.18;
        mGroup.add(body, nose, flame);
        mesh = mGroup;
      } else {
        const tracerMesh = new THREE.Mesh(
          tracerUnitGeo,
          new THREE.MeshBasicMaterial({ color: tracerColor })
        );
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
        life: splashRadius > 0 ? 4.0 : 1.8,
        weaponId: params.weaponId,
        splashRadius,
        isLocalOwned: params.isLocalOwned,
        isMissile,
        isSecondary: params.isSecondary,
      });
    }

    const createPickupMesh = (type: NetworkPickup['type']) => {
      const g = new THREE.Group();
      if (type === 'medkit') {
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(0.65, 0.36, 0.45),
          new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.1 })
        );
        box.position.y = 0.25;
        const cross1 = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.04, 0.09),
          new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.8 })
        );
        cross1.position.y = 0.45;
        const cross2 = new THREE.Mesh(
          new THREE.BoxGeometry(0.09, 0.04, 0.28),
          new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.8 })
        );
        cross2.position.y = 0.45;
        g.add(box, cross1, cross2);
      } else if (type === 'ammo') {
        const crate = new THREE.Mesh(
          new THREE.BoxGeometry(0.7, 0.42, 0.48),
          new THREE.MeshStandardMaterial({ color: 0x3f4e39, roughness: 0.65, metalness: 0.2 })
        );
        crate.position.y = 0.22;
        const band = new THREE.Mesh(
          new THREE.BoxGeometry(0.72, 0.08, 0.5),
          new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.7 })
        );
        band.position.y = 0.28;
        g.add(crate, band);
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
      vy: 0,
      yaw: 0,
      pitch: 0,
      bankRoll: 0,
      grounded: true,
      coyoteTimer: 0,
      jumpBuffer: 0,
      stamina: 100,
      ammoMap: Object.fromEntries(WEAPON_ORDER.map((w) => [w, WEAPONS[w].magSize])) as Record<
        WeaponId,
        number
      >,
      reloadingUntil: 0,
      lastShotAt: 0,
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
      flyoverAngle: 0,
      missileAmmo: 0,
      missileNextRechargeAt: 0,
      lastVehicleStateId: 'none' as VehicleId,
      mouseTurnImpulse: 0,
    };

    const vehicleState: VehiclePhysicsState = createInitialVehicleState('none', 0, sim.y, 14, 0);

    const syncVehicleStateOnSwap = (vId: VehicleId) => {
      if (sim.lastVehicleStateId !== vId) {
        const next = createInitialVehicleState(vId, sim.x, sim.y, sim.z, sim.yaw);
        Object.assign(vehicleState, next);
        sim.missileAmmo = VEHICLES[vId].missileCapacity;
        sim.missileNextRechargeAt = 0;
        sim.lastVehicleStateId = vId;
      }
    };

    const keys = new Set<string>();
    let mouseDown = false;
    let draggingLook = false;
    let lastMouseX = 0;
    let lastMouseY = 0;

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
          document.exitPointerLock?.();
          propsRef.current.onPauseRequest();
          return;
        }
        if (code === 'Space') {
          sim.jumpBuffer = 0.12;
        }
        if (code === 'KeyE') {
          handleInteract();
        }
        if (code === 'KeyG' && inVehicle && !e.repeat) {
          tryFireSecondaryMissile();
        }
        if (code === 'KeyR') {
          startReload();
        }
        if (code === 'KeyQ' && !inVehicle) {
          sim.ads = !sim.ads;
        }
        if (code === 'KeyZ' && sim.ads && !inVehicle) {
          cycleScopeZoom(1);
        }
        if (code === 'KeyC' && !inVehicle && !e.repeat) {
          sim.crouched = !sim.crouched;
        }
        if (code === 'KeyF' && !inVehicle && !e.repeat) {
          sim.flashlightOn = !sim.flashlightOn;
          soundEngine.playFlashlightClick();
        }
        if (code.startsWith('Digit')) {
          const digit = Number(code.replace('Digit', ''));
          const idx = digit === 0 ? 9 : digit - 1;
          if (WEAPON_ORDER[idx]) {
            propsRef.current.onWeaponChange(WEAPON_ORDER[idx]);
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
      if (e.target instanceof HTMLButtonElement) return;
      if (e.button === 2) {
        if (isThirdPersonVehicle(propsRef.current.localVehicleId)) {
          tryFireSecondaryMissile();
        } else {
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
        if (document.pointerLockElement !== renderer.domElement) {
          try {
            renderer.domElement.requestPointerLock?.();
          } catch {
            // Ignore in headless environments
          }
        }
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
      if (propsRef.current.phase !== 'playing' || propsRef.current.modalOpen) return;
      const sens = 0.0024 * Math.max(0.14, camera.fov / 72);
      const applyDelta = (dx: number, dy: number) => {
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
      if (propsRef.current.phase !== 'playing' || propsRef.current.modalOpen) return;
      const wId = propsRef.current.localWeaponId;
      // When actively looking through a sniper scope, scroll wheel steps optical zoom (6x <-> 12x <-> 18x)
      if (sim.ads && (wId === 'awm' || wId === 'barrett') && !isThirdPersonVehicle(propsRef.current.localVehicleId)) {
        cycleScopeZoom(e.deltaY < 0 ? 1 : -1);
        return;
      }
      const idx = WEAPON_ORDER.indexOf(wId);
      const next = (idx + (e.deltaY > 0 ? 1 : -1) + WEAPON_ORDER.length) % WEAPON_ORDER.length;
      propsRef.current.onWeaponChange(WEAPON_ORDER[next]);
    };

    const onContextMenu = (e: MouseEvent) => {
      if (propsRef.current.phase === 'playing') e.preventDefault();
    };

    function startReload() {
      const wId = propsRef.current.localWeaponId;
      const spec = WEAPONS[wId];
      if (sim.ammoMap[wId] >= spec.magSize || sim.reloadingUntil > performance.now()) return;
      sim.reloadingUntil = performance.now() + spec.reloadMs;
      soundEngine.playReloadClick();
      setTimeout(() => {
        sim.ammoMap[wId] = spec.magSize;
        sim.reloadingUntil = 0;
      }, spec.reloadMs);
    }

    function getNearbyBlackbox(): BlackboxChallengePublic | null {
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
      const nearWb = Math.hypot(sim.x - WHITEBOX_POS.x, sim.z - WHITEBOX_POS.z) < 7.5;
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

    function triggerMuzzleFlash(pos: THREE.Vector3) {
      muzzleLight.position.copy(pos);
      muzzleLight.intensity = 5.0;
      muzzleFlashMesh.position.copy(pos);
      muzzleFlashMesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      muzzleFlashMesh.visible = true;
      muzzleFlashUntil = performance.now() + 55;
      spawnParticles(pos.x, pos.y, pos.z, 2, 3.2, 0xfbbf24, 0.22);
    }

    function tryFireSecondaryMissile() {
      const { localVehicleId } = propsRef.current;
      if (!isThirdPersonVehicle(localVehicleId)) return;
      const vSpec = VEHICLES[localVehicleId];
      if (vSpec.isKamikaze) {
        tryShoot(true);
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
      soundEngine.playMissileLaunch();
      sim.trauma = Math.min(1, sim.trauma + 0.36);

      const mAnchor =
        localVehicleGroup?.getObjectByName('missileMuzzle') ||
        localVehicleGroup?.getObjectByName('muzzle');
      if (mAnchor) {
        mAnchor.getWorldPosition(_v1);
      } else {
        camera.getWorldDirection(_forward);
        _v1.set(sim.x, sim.y - 0.3, sim.z).addScaledVector(_forward, 2.4);
      }

      computeCrosshairAimPoint(290, _v3);
      _v2.subVectors(_v3, _v1).normalize();

      triggerMuzzleFlash(_v1);
      spawnParticles(_v1.x, _v1.y, _v1.z, 8, 5, 0xf1f5f9, 0.85);
      spawnBallisticProjectile({
        ox: _v1.x,
        oy: _v1.y,
        oz: _v1.z,
        dx: _v2.x,
        dy: _v2.y,
        dz: _v2.z,
        weaponId: 'aa',
        vehicleId: localVehicleId,
        isLocalOwned: true,
        isSecondary: true,
      });

      propsRef.current.onSendFire({
        weaponId: 'aa',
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
      const { localWeaponId, localVehicleId } = propsRef.current;
      const now = performance.now();

      if (isThirdPersonVehicle(localVehicleId)) {
        const vSpec = VEHICLES[localVehicleId];
        if (now - sim.lastShotAt < vSpec.fireRateMs) return;
        sim.lastShotAt = now;
        soundEngine.playWeaponFire(localWeaponId, localVehicleId);
        sim.trauma = Math.min(1, sim.trauma + 0.22);

        if (vSpec.isKamikaze) {
          spawnParticles(sim.x, sim.y + 0.8, sim.z, 28, 18, 0xf97316, 2.2);
          propsRef.current.onSendExplosion(sim.x, sim.y, sim.z, vSpec.splashRadius, 'rpg', false);
          return;
        }

        const muzzleAnchor = localVehicleGroup?.getObjectByName('muzzle');
        if (muzzleAnchor) {
          muzzleAnchor.getWorldPosition(_v1);
        } else {
          camera.getWorldDirection(_forward);
          _v1.set(sim.x, sim.y, sim.z).addScaledVector(_forward, 2.2);
        }

        computeCrosshairAimPoint(260, _v3);
        _v2.subVectors(_v3, _v1).normalize();

        triggerMuzzleFlash(_v1);
        spawnBallisticProjectile({
          ox: _v1.x,
          oy: _v1.y,
          oz: _v1.z,
          dx: _v2.x,
          dy: _v2.y,
          dz: _v2.z,
          weaponId: 'rpg',
          vehicleId: localVehicleId,
          isLocalOwned: true,
          isSecondary: false,
        });

        propsRef.current.onSendFire({
          weaponId: 'rpg',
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

      const spec = WEAPONS[localWeaponId];
      if (
        !isInitialClick &&
        (localWeaponId === 'awm' ||
          localWeaponId === 'barrett' ||
          localWeaponId === 'shotgun' ||
          localWeaponId === 'rpg' ||
          localWeaponId === 'aa' ||
          localWeaponId === 'mine')
      ) {
        return;
      }
      if (now < sim.reloadingUntil) return;
      if (now - sim.lastShotAt < spec.fireRateMs) return;
      if (sim.ammoMap[localWeaponId] <= 0) {
        startReload();
        return;
      }

      sim.lastShotAt = now;
      sim.ammoMap[localWeaponId] -= 1;
      soundEngine.playWeaponFire(localWeaponId, 'none');

      const crouchFactor = sim.crouched || keys.has('ControlLeft') ? 0.58 : 1;
      const adsFactor = sim.ads ? 0.38 : 1;
      const recoilWeight =
        (localWeaponId === 'barrett' || localWeaponId === 'rpg'
          ? 0.055
          : localWeaponId === 'awm'
          ? 0.045
          : 0.014) * crouchFactor;
      sim.recoilPitch += recoilWeight;
      sim.recoilKickZ = Math.min(0.13, sim.recoilKickZ + 0.065);
      sim.trauma = Math.min(1, sim.trauma + (spec.splashRadius > 0 ? 0.42 : 0.16));

      if (localWeaponId === 'mine') {
        camera.getWorldDirection(_forward);
        const mx = sim.x + _forward.x * 1.6;
        const mz = sim.z + _forward.z * 1.6;
        propsRef.current.onPlaceMine(mx, mz);
        spawnParticles(mx, groundHeightAt(mx, mz) + 0.2, mz, 5, 3, 0xef4444, 0.7);
        return;
      }

      const muzzleAnchor = currentWeaponVm?.getObjectByName('muzzle');
      if (muzzleAnchor && currentWeaponVm?.visible) {
        muzzleAnchor.getWorldPosition(_v1);
      } else {
        camera.getWorldDirection(_forward);
        _v1.copy(camera.position).addScaledVector(_forward, 0.9);
      }

      computeCrosshairAimPoint(spec.range, _v3);
      if (currentWeaponVm?.visible) {
        triggerMuzzleFlash(_v1);
      } else {
        // Scoped shot still illuminates muzzle point slightly without blinding lens
        muzzleLight.position.copy(_v1);
        muzzleLight.intensity = 3.2;
        muzzleFlashUntil = performance.now() + 45;
      }

      // Eject spinning brass shell casing for ballistic rifles/shotguns/snipers
      if (localWeaponId !== 'rpg' && localWeaponId !== 'aa') {
        _right.set(Math.cos(sim.yaw), 0, -Math.sin(sim.yaw)).normalize();
        ejectBrassShell(camera.position.clone().addScaledVector(_right, 0.25).addScaledVector(_forward, 0.4), _right);
      }

      // Spawn real ballistic projectile(s) with gravity, crouch & ADS stability spread!
      const effectiveSpread = spec.spread * crouchFactor * adsFactor;
      _v2.subVectors(_v3, _v1).normalize();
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
          weaponId: localWeaponId,
          vehicleId: 'none',
          isLocalOwned: true,
        });
      }

      propsRef.current.onSendFire({
        weaponId: localWeaponId,
        ox: _v1.x,
        oy: _v1.y,
        oz: _v1.z,
        dx: _v2.x,
        dy: _v2.y,
        dz: _v2.z,
      });
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('contextmenu', onContextMenu);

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
      if (composer) composer.setSize(w, h);
      skyDome.position.copy(camera.position);
      renderScene();
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let prevTime = performance.now();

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
      opts?: { throttle: number; afterburner: boolean; wheelAngle: number; steerAngle: number }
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

      const pulse = (ab ? 1.35 : 0.65 + thr * 0.55) + Math.sin(now * 0.05) * 0.18;
      for (const bName of ['burnerL', 'burnerR', 'burnerC']) {
        const b = group.getObjectByName(bName);
        if (b) b.scale.set(ab ? 1.18 : 0.92, pulse, ab ? 1.18 : 0.92);
      }
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const rawDt = (now - prevTime) / 1000;
      prevTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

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
          sim.vy = 0;
          Object.assign(
            vehicleState,
            createInitialVehicleState(localVehicleId, sim.x, sim.y, sim.z, sim.yaw)
          );
          sim.missileAmmo = VEHICLES[localVehicleId].missileCapacity;
          sim.missileNextRechargeAt = 0;
        } else {
          vehicleState.x = sp.x;
          vehicleState.y = sp.y;
          vehicleState.z = sp.z;
          vehicleState.yaw = sp.yaw;
        }
        snapChaseCamera = true;
        pendingSpawnRef.current = null;
      }

      // Decay Muzzle Flash Light
      if (now > muzzleFlashUntil) {
        muzzleLight.intensity = 0;
        muzzleFlashMesh.visible = false;
      }

      // Animate Whitebox Flag raising + golden cipher ring
      const targetFlagY = matchWinnerActive ? 13.8 : 2.4;
      flagMesh.position.y = THREE.MathUtils.damp(flagMesh.position.y, targetFlagY, 2.2, dt);
      flagMesh.rotation.y = Math.sin(now * 0.0025) * 0.14;
      ringMesh.rotation.y += dt * 0.9;
      ringMesh.rotation.x = Math.sin(now * 0.0012) * 0.28;

      // Drain incoming multiplayer gunfire & explosions
      while (netEventsRef.current.length > 0) {
        const ev = netEventsRef.current.shift()!;
        if (ev.kind === 'fire') {
          spawnParticles(ev.ox, ev.oy, ev.oz, 4, 4, 0xfbbf24, 0.5);
          spawnBallisticProjectile({
            ox: ev.ox,
            oy: ev.oy,
            oz: ev.oz,
            dx: ev.dx,
            dy: ev.dy,
            dz: ev.dz,
            weaponId: ev.weaponId,
            vehicleId: ev.vehicleId,
            isLocalOwned: false,
            isSecondary: ev.isSecondary,
          });
        } else if (ev.kind === 'explosion') {
          soundEngine.playExplosion();
          spawnParticles(ev.x, ev.y + 0.4, ev.z, 26, 17, 0xf97316, 1.9);
          const dist = Math.hypot(ev.x - sim.x, ev.z - sim.z);
          if (dist < 45) {
            sim.trauma = Math.min(1, sim.trauma + (1 - dist / 45) * 0.45);
          }
        }
      }

      // Sync remote player meshes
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
          scene.add(group);
          entry = { group, signature: sig, hitFlashUntil: 0 };
          remoteMeshes.set(rp.id, entry);
        }
        entry.group.visible = rp.alive;
        entry.group.position.x = THREE.MathUtils.damp(entry.group.position.x, rp.x, 14, dt);
        entry.group.position.y = THREE.MathUtils.damp(entry.group.position.y, rp.y, 14, dt);
        entry.group.position.z = THREE.MathUtils.damp(entry.group.position.z, rp.z, 14, dt);
        entry.group.rotation.y = rp.yaw;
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

      // Sync Mines
      const seenMines = new Set<string>();
      for (const m of minesRef.current) {
        seenMines.add(m.id);
        if (!mineMeshes.has(m.id)) {
          const mg = createWeaponViewModel('mine');
          mg.position.set(m.x, m.y, m.z);
          scene.add(mg);
          mineMeshes.set(m.id, mg);
        }
      }
      for (const [id, mg] of mineMeshes.entries()) {
        if (!seenMines.has(id)) {
          scene.remove(mg);
          mineMeshes.delete(id);
        }
      }

      // Sync Pickups (Medkits, Ammo, Campfires)
      for (const p of pickupsRef.current) {
        let pg = pickupMeshes.get(p.id);
        if (!pg) {
          pg = createPickupMesh(p.type);
          pg.position.set(p.x, p.y, p.z);
          scene.add(pg);
          pickupMeshes.set(p.id, pg);
        }
        pg.visible = p.active;
        if (p.type !== 'campfire') {
          pg.rotation.y += dt * 1.4;
        } else {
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

      // Step Real Ballistic Projectiles with Swept Segment Collision against World & Players
      for (let i = activeProjectiles.length - 1; i >= 0; i--) {
        const pr = activeProjectiles[i];
        pr.life -= dt;
        pr.vy -= pr.gravity * dt;

        const nextX = pr.x + pr.vx * dt;
        const nextY = pr.y + pr.vy * dt;
        const nextZ = pr.z + pr.vz * dt;

        _v1.set(pr.x, pr.y, pr.z);
        _v2.set(nextX - pr.x, nextY - pr.y, nextZ - pr.z);
        const segLen = _v2.length();

        let hitPlayerId: string | undefined;
        let hitPoint: THREE.Vector3 | null = null;
        let hitKind: 'player' | 'world' | 'none' = 'none';

        if (segLen > 0.0001) {
          _v2.divideScalar(segLen);
          _raycaster.set(_v1, _v2);
          _raycaster.far = segLen + 0.2;

          let bestDist = Infinity;

          if (remoteTargets.length > 0) {
            const pHits = _raycaster.intersectObjects(remoteTargets, true);
            if (pHits.length > 0 && pHits[0].distance < bestDist) {
              let obj: THREE.Object3D | null = pHits[0].object;
              while (obj && !obj.userData.playerId) obj = obj.parent;
              if (obj && obj.userData.playerId) {
                bestDist = pHits[0].distance;
                hitPlayerId = obj.userData.playerId as string;
                hitPoint = pHits[0].point.clone();
                hitKind = 'player';
              }
            }
          }

          const wHits = _raycaster.intersectObjects(worldCollidableMeshes, true);
          if (wHits.length > 0 && wHits[0].distance < bestDist) {
            bestDist = wHits[0].distance;
            hitPlayerId = undefined;
            hitPoint = wHits[0].point.clone();
            hitKind = 'world';
          }
        }

        const gh = groundHeightAt(nextX, nextZ);
        if (hitKind === 'none' && nextY <= gh + 0.08) {
          hitKind = 'world';
          hitPoint = new THREE.Vector3(nextX, gh + 0.08, nextZ);
        }

        if (hitKind !== 'none' || pr.life <= 0) {
          scene.remove(pr.mesh);
          activeProjectiles.splice(i, 1);

          const impX = hitPoint ? hitPoint.x : nextX;
          const impY = hitPoint ? hitPoint.y : nextY;
          const impZ = hitPoint ? hitPoint.z : nextZ;

          if (pr.splashRadius > 0) {
            soundEngine.playExplosion();
            spawnParticles(impX, Math.max(gh + 0.35, impY), impZ, 26, 17, 0xf97316, 1.85);
            if (pr.isLocalOwned) {
              sim.trauma = Math.min(1, sim.trauma + 0.48);
              propsRef.current.onSendExplosion(
                impX,
                impY,
                impZ,
                pr.splashRadius,
                pr.weaponId,
                pr.isSecondary
              );
            }
          } else if (hitKind === 'player' && hitPlayerId) {
            spawnParticles(impX, impY, impZ, 12, 8, 0xef4444, 0.95);
            if (pr.isLocalOwned) {
              const entry = remoteMeshes.get(hitPlayerId);
              if (entry) entry.hitFlashUntil = now + 55;
              sim.hitmarkerAt = now;
              sim.hitstop = 0.032;
              soundEngine.playHitmarker(false);
              propsRef.current.onSendFireHit(pr.weaponId, hitPlayerId, pr.isSecondary);
            }
          } else if (hitKind === 'world') {
            spawnParticles(impX, impY, impZ, 6, 6.5, 0xfef08a, 0.55);
          }
          continue;
        }

        pr.x = nextX;
        pr.y = nextY;
        pr.z = nextZ;
        pr.mesh.position.set(pr.x, pr.y, pr.z);
        pr.mesh.lookAt(pr.x + pr.vx, pr.y + pr.vy, pr.z + pr.vz);
        if (pr.isMissile) {
          spawnParticles(pr.x, pr.y, pr.z, 2, 2.2, 0xe2e8f0, 0.72);
        }
      }

      if (phase === 'title') {
        soundEngine.stopVehicleAudio();
        ensureLocalVehicleMesh('none', false);
        flashlight.intensity = 0;
        sim.flyoverAngle += dt * 0.14;
        const r = 42;
        const cx = 12 + Math.sin(sim.flyoverAngle) * r;
        const cz = -16 + Math.cos(sim.flyoverAngle) * r;
        camera.position.set(cx, groundHeightAt(cx, cz) + 17, cz);
        // Pan across misty eastern forest & cabins — never spoil the hidden Whitebox cave!
        camera.lookAt(18, groundHeightAt(18, -24) + 3.5, -24);
        if (currentWeaponVm) currentWeaponVm.visible = false;
      } else if (phase === 'playing') {
        const inVehicle = isThirdPersonVehicle(localVehicleId);
        const vSpec = VEHICLES[localVehicleId];
        const scopeSpec = getScopeZoomSpec(localWeaponId, sim.scopeZoomStep);
        const isScopedOptic = sim.ads && !inVehicle && scopeSpec.isSniperOptic;
        ensureViewModel(localWeaponId, localVehicleId, isScopedOptic, localCountry);
        ensureLocalVehicleMesh(localVehicleId, true);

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
        const effectiveCrouch = !inVehicle && (sim.crouched || keys.has('ControlLeft'));

        if (sim.hitstop > 0) {
          sim.hitstop = Math.max(0, sim.hitstop - dt);
        } else if (!modalOpen) {
          const touch = touchInputRef.current;
          if (touch.lookDx !== 0 || touch.lookDy !== 0) {
            const touchSens = 0.004 * Math.max(0.18, camera.fov / 72);
            sim.yaw -= touch.lookDx * touchSens;
            sim.pitch = THREE.MathUtils.clamp(sim.pitch - touch.lookDy * touchSens, -1.45, 1.45);
            vehicleState.yaw = sim.yaw;
            vehicleState.pitch = sim.pitch;
            touch.lookDx = 0;
            touch.lookDy = 0;
          }
          if (touch.jumpPressed) {
            sim.jumpBuffer = 0.12;
            touch.jumpPressed = false;
          }
          if (touch.interactPressed) {
            handleInteract();
            touch.interactPressed = false;
          }
          if (touch.secondaryFirePressed) {
            tryFireSecondaryMissile();
            touch.secondaryFirePressed = false;
          }
          if (touch.adsTogglePressed) {
            if (!inVehicle) sim.ads = !sim.ads;
            touch.adsTogglePressed = false;
          }
          if (touch.cycleScopePressed) {
            if (sim.ads && !inVehicle) cycleScopeZoom(1);
            touch.cycleScopePressed = false;
          }
          if (touch.crouchTogglePressed) {
            if (!inVehicle) sim.crouched = !sim.crouched;
            touch.crouchTogglePressed = false;
          }
          if (touch.flashlightTogglePressed) {
            if (!inVehicle) {
              sim.flashlightOn = !sim.flashlightOn;
              soundEngine.playFlashlightClick();
            }
            touch.flashlightTogglePressed = false;
          }
          if (mouseDown || touch.firing) {
            tryShoot(false);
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

          if (inVehicle) {
            const ascendIn =
              (keys.has('Space') ? 1 : 0) -
              (keys.has('KeyC') || keys.has('ControlLeft') ? 1 : 0);

            vehicleState.yaw = sim.yaw;
            vehicleState.pitch = sim.pitch;
            stepVehiclePhysics(
              vehicleState,
              localVehicleId,
              {
                forwardIn,
                strafeIn,
                ascendIn,
                boost: shiftDown,
                mouseTurnRate: sim.mouseTurnImpulse,
              },
              groundHeightAt,
              dt
            );

            // Ground RC Bot respects solid world walls/trees/cave walls too!
            if (localVehicleId === 'kamikaze_car') {
              const resolved = resolvePlayerWorldCollision(vehicleState.x, vehicleState.z, 0.72, colliders);
              vehicleState.x = resolved.x;
              vehicleState.z = resolved.z;
              vehicleState.y = groundHeightAt(vehicleState.x, vehicleState.z);
            }

            sim.x = vehicleState.x;
            sim.y = vehicleState.y;
            sim.z = vehicleState.z;
            sim.yaw = vehicleState.yaw;
            sim.pitch = vehicleState.pitch;
            sim.bankRoll = vehicleState.bankRoll;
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

            const resolved = resolvePlayerWorldCollision(sim.x, sim.z, 0.88, colliders);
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

        // Continuous Vehicle Engine / Rotor Audio (silenced cleanly when paused or dismounted)
        soundEngine.updateVehicleAudio(
          localVehicleId,
          vehicleState.airspeed / Math.max(1, vSpec.maxSpeed),
          vehicleState.afterburner,
          inVehicle && !modalOpen
        );

        // Flashlight beam & eye height damping
        flashlight.intensity = !inVehicle && sim.flashlightOn ? 4.8 : 0;
        const targetEye = effectiveCrouch ? 1.04 : 1.65;
        sim.eyeHeight = THREE.MathUtils.damp(sim.eyeHeight, targetEye, 14, dt);

        // Trauma shake & Recoil damping
        sim.trauma = Math.max(0, sim.trauma - dt * 1.9);
        sim.recoilPitch = THREE.MathUtils.damp(sim.recoilPitch, 0, 14, dt);
        sim.recoilKickZ = THREE.MathUtils.damp(sim.recoilKickZ, 0, 16, dt);

        const shake = sim.trauma * sim.trauma * 0.045;

        if (inVehicle && localVehicleGroup) {
          // THIRD-PERSON VEHICLE VIEW (mandatory for ALL Admin vehicles!)
          localVehicleGroup.position.set(vehicleState.x, vehicleState.y, vehicleState.z);
          localVehicleGroup.rotation.order = 'YXZ';
          localVehicleGroup.rotation.y = vehicleState.yaw;
          localVehicleGroup.rotation.x = vehicleState.visualPitch;
          localVehicleGroup.rotation.z = vehicleState.bankRoll;
          animateVehicleParts(localVehicleGroup, dt, now, {
            throttle: vehicleState.throttle,
            afterburner: vehicleState.afterburner,
            wheelAngle: vehicleState.wheelAngle,
            steerAngle: vehicleState.steerAngle,
          });

          const offset = getVehicleChaseCameraOffset(localVehicleId);
          const aimX = -Math.sin(vehicleState.yaw) * Math.cos(vehicleState.pitch);
          const aimY = Math.sin(vehicleState.pitch);
          const aimZ = -Math.cos(vehicleState.yaw) * Math.cos(vehicleState.pitch);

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
            camera.rotateZ(vehicleState.bankRoll * 0.22);
          }
        } else {
          // FIRST-PERSON INFANTRY VIEW
          const walkBob = sim.grounded && !sim.ads ? Math.sin(sim.walkDist * 2.1) * (effectiveCrouch ? 0.02 : 0.045) : 0;
          let swayPitch = 0;
          let swayYaw = 0;
          if (isScopedOptic) {
            const swayAmp = (sim.holdingBreath ? 0.0005 : 0.0022) * (effectiveCrouch ? 0.55 : 1);
            swayPitch = Math.sin(now * 0.0021) * swayAmp;
            swayYaw = Math.cos(now * 0.0014) * swayAmp * 0.7;
          }

          camera.position.set(
            sim.x + (Math.random() - 0.5) * shake,
            sim.y + sim.eyeHeight + walkBob + (Math.random() - 0.5) * shake,
            sim.z + (Math.random() - 0.5) * shake
          );
          camera.rotation.set(sim.pitch + sim.recoilPitch + swayPitch, sim.yaw + swayYaw, 0, 'YXZ');
        }

        const jetFovBoost =
          inVehicle && vSpec.category === 'jet'
            ? THREE.MathUtils.clamp((vehicleState.airspeed - vSpec.cruiseSpeed) * 0.35, -3, 12) +
              (vehicleState.afterburner ? 4 : 0)
            : 0;
        const targetFov = sim.ads && !inVehicle ? scopeSpec.fov : 72 + jetFovBoost;
        if (Math.abs(camera.fov - targetFov) > 0.08) {
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 14, dt);
          camera.updateProjectionMatrix();
        }

        if (currentWeaponVm && currentWeaponVm.visible) {
          const adsOffset = sim.ads ? -0.2 : 0;
          currentWeaponVm.position.x = THREE.MathUtils.damp(
            currentWeaponVm.position.x,
            0.24 + adsOffset,
            16,
            dt
          );
          currentWeaponVm.position.z = -0.48 + sim.recoilKickZ;
          currentWeaponVm.position.y = -0.22 + Math.sin(sim.walkDist * 2.1) * 0.008;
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
            localWeaponId,
            effectiveCrouch,
            isLoud
          );
        }

        // HUD snapshot sync at ~10Hz
        if (now - sim.lastHudSync > 95) {
          sim.lastHudSync = now;
          let rangeMeters: number | null = null;
          if (isScopedOptic) {
            _raycaster.setFromCamera(_centerNdc, camera);
            _raycaster.far = 320;
            const rangeHits = _raycaster.intersectObjects(
              remoteTargets.length > 0 ? [...remoteTargets, ...worldCollidableMeshes] : worldCollidableMeshes,
              true
            );
            rangeMeters = rangeHits.length > 0 ? Math.round(rangeHits[0].distance) : null;
          }
          sim.scopeRangeMeters = rangeMeters;

          const selfPlayer = remotePlayersRef.current.find((p) => p.id === localPlayerId);
          const wSpec = WEAPONS[localWeaponId];
          const reloadRemMs =
            sim.missileAmmo < vSpec.missileCapacity && sim.missileNextRechargeAt > now
              ? sim.missileNextRechargeAt - now
              : 0;
          const reloadPct =
            vSpec.missileCooldownMs > 0 && sim.missileAmmo < vSpec.missileCapacity
              ? Math.round((1 - reloadRemMs / vSpec.missileCooldownMs) * 100)
              : 100;
          const agl = Math.max(0, Math.round(sim.y - groundHeightAt(sim.x, sim.z)));

          propsRef.current.onHudUpdate({
            hp: selfPlayer ? Math.round(selfPlayer.hp) : vSpec.maxHp,
            maxHp: vSpec.maxHp,
            ammo: sim.ammoMap[localWeaponId],
            magSize: wSpec.magSize,
            reloading: now < sim.reloadingUntil,
            weaponId: localWeaponId,
            vehicleId: localVehicleId,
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
            yaw: sim.yaw,
            nearbyBlackbox: getNearbyBlackbox(),
            nearWhitebox: Math.hypot(sim.x - WHITEBOX_POS.x, sim.z - WHITEBOX_POS.z) < 7.5,
            hitmarkerAt: sim.hitmarkerAt,
            adsZoom: sim.ads,
            scopeZoomStep: sim.scopeZoomStep,
            scopeMagLabel: scopeSpec.magLabel,
            scopeRangeMeters: sim.scopeRangeMeters,
            holdingBreath: sim.holdingBreath,
            crouched: effectiveCrouch,
            flashlightOn: sim.flashlightOn,
            isStealthed: !isLoud,
          });
        }
      } else {
        soundEngine.stopVehicleAudio();
      }

      skyDome.position.copy(camera.position);
      renderScene();
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      soundEngine.stopVehicleAudio();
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
      composer?.dispose();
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
