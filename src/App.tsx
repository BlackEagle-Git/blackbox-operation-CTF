import { useCallback, useEffect, useRef, useState } from 'react';
import { GameCanvas } from './components/GameCanvas.tsx';
import type { HudLiveSnapshot, RemoteVisualEvent, TouchInputState } from './components/GameCanvas.tsx';
import { TitleScreen } from './components/TitleScreen.tsx';
import { GameHud } from './components/GameHud.tsx';
import { BlackboxModal } from './components/BlackboxModal.tsx';
import { PauseModal, VictoryModal } from './components/StatusModals.tsx';
import {
  abbreviatePlayerName,
  applyArmorDamageSplit,
  applyPotatoHeal,
  applyWwiiiNuclearHit,
  ARMOR_MAX,
  canEatPotatoHeal,
  canUnlockWhitebox,
  canVehicleAerialRoll,
  CHINA_ROBOT_DOG_DAMAGE,
  CHINA_ROBOT_DOG_MAX_HP,
  computeBlastFalloff,
  computeVehicleCrushDamage,
  computeVehicleWeaponDamage,
  computeWeaponDamage,
  EVIL_EYES_FREEZE_MS,
  getCountryRespawnSpec,
  getDefaultWeaponForCountry,
  getWeaponInitialAmmo,
  getWeaponInitialReserve,
  MINE_BLAST_RADIUS,
  normalizePeekStance,
  normalizeVehicleId,
  POTATO_HEAL_HP,
  RUSSIA_CRUISE_DAMAGE,
  RUSSIA_CRUISE_RADIUS,
  sanitizePeekStanceForWeapon,
  SESSION_RULE_AGREEMENT,
  stepWwiiiRadiationTick,
  USA_F35_STRIKE_DAMAGE,
  USA_F35_STRIKE_RADIUS,
  VEHICLES,
  WEAPONS,
  WWIII_NUKE_FLIGHT_MS,
  WWIII_RADIATION_INTERVAL_MS,
} from './game/rules.ts';
import {
  applyLocalSupplyPickup,
  createInitialArenaPickups,
  createLocalCompanion,
  createLocalOperativePlayer,
  pickInitialSpawn,
  respawnDueArenaPickups,
} from './game/serverlessArena.ts';
import { groundHeightAt } from './game/worldLayout.ts';
import { soundEngine } from './game/audio.ts';
import type {
  BlackboxChallengePublic,
  ExplosionStyle,
  GamePhase,
  HighScoreEntry,
  KillFeedItem,
  MatchSessionInfo,
  NetworkCompanion,
  NetworkFpvDrone,
  NetworkMine,
  NetworkPickup,
  NetworkPlayer,
  PlayerProfile,
  VehicleAmmoVisualStyle,
  VehicleId,
  WeaponId,
  WwiiiState,
} from './game/types.ts';

const DEFAULT_WWIII_STATE: WwiiiState = {
  active: false,
  launching: false,
  launcherId: '',
  originX: 0,
  originY: 0,
  originZ: 0,
  impactX: 0,
  impactY: 0,
  impactZ: 0,
  launchAt: 0,
  impactAt: 0,
  detonatedAt: 0,
  gameoverReason: null,
};

const PROFILE_STORAGE_KEY = 'blackbox_player_profile';
const LOCAL_SCORES_KEY = 'blackbox_local_scores';
const DEVICE_ID_STORAGE_KEY = 'blackbox_device_id';

function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const created = crypto.randomUUID();
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return 'ephemeral-device';
  }
}

function getClientHwSig(): string {
  try {
    const lang = navigator.language || '';
    const scr = typeof screen !== 'undefined' ? `${screen.width}x${screen.height}` : '';
    const cores = navigator.hardwareConcurrency || 0;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    return `${lang}|${scr}|${cores}|${tz}`;
  } catch {
    return 'unknown-hw';
  }
}

function loadCachedProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
        displayName: typeof parsed.displayName === 'string' ? parsed.displayName : 'Operative',
        gender: parsed.gender === 'female' ? 'female' : 'male',
        country: ['usa', 'russia', 'china', 'algeria', 'uk'].includes(parsed.country)
          ? parsed.country
          : 'usa',
        isAdmin: false,
        vehicleId: 'none',
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    fullName: '',
    displayName: 'Operative',
    gender: 'male',
    country: 'usa',
    isAdmin: false,
    vehicleId: 'none',
  };
}

function loadLocalScores(): HighScoreEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_SCORES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [phase, setPhase] = useState<GamePhase>('title');
  const [profile, setProfile] = useState<PlayerProfile>(loadCachedProfile);

  const [sessionInfo, setSessionInfo] = useState<MatchSessionInfo | null>(null);
  const [acceptedRules, setAcceptedRules] = useState(false);
  const [deployError, setDeployError] = useState('');
  const [deploying, setDeploying] = useState(false);

  const [highScores, setHighScores] = useState<HighScoreEntry[]>(loadLocalScores);
  const [muted, setMuted] = useState(false);

  const [localPlayerId, setLocalPlayerId] = useState<string | null>(null);
  const [localWeaponId, setLocalWeaponId] = useState<WeaponId>(() =>
    getDefaultWeaponForCountry(profile.country)
  );
  const [cardsCollected, setCardsCollected] = useState<number[]>([]);
  const [score, setScore] = useState(0);
  const [kills, setKills] = useState(0);
  const [respawning, setRespawning] = useState(false);
  const [respawnAtMs, setRespawnAtMs] = useState(0);
  const [respawnRemainingSec, setRespawnRemainingSec] = useState(0);
  const [respawnMessage, setRespawnMessage] = useState('');
  const [killFeed, setKillFeed] = useState<KillFeedItem[]>([]);
  const [activeBlackbox, setActiveBlackbox] = useState<BlackboxChallengePublic | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [winnerInfo, setWinnerInfo] = useState<{
    winnerName: string;
    country: string;
    score: number;
    kills: number;
  } | null>(null);
  const [gameoverReason, setGameoverReason] = useState<'whitebox' | 'wwiii' | null>(null);
  const [wwiiiState, setWwiiiState] = useState<WwiiiState>(DEFAULT_WWIII_STATE);
  const wwiiiStateRef = useRef<WwiiiState>(DEFAULT_WWIII_STATE);
  const syncWwiiiState = useCallback((next: WwiiiState) => {
    wwiiiStateRef.current = next;
    setWwiiiState(next);
  }, []);
  const nukeLaunchTimerRef = useRef<number | null>(null);
  const radiationTimerRef = useRef<number | null>(null);

  const deviceIdRef = useRef<string>(getOrCreateDeviceId());
  const hwSigRef = useRef<string>(getClientHwSig());

  const [hud, setHud] = useState<HudLiveSnapshot>(() => {
    const defW = getDefaultWeaponForCountry(profile.country);
    return {
      hp: 100,
      maxHp: 100,
      armor: 0,
      maxArmor: ARMOR_MAX,
      ammo: getWeaponInitialAmmo(defW),
      reserve: getWeaponInitialReserve(defW),
      magSize: WEAPONS[defW].magSize,
      reloading: false,
      weaponId: defW,
      vehicleId: 'none',
      country: profile.country,
      stamina: 100,
      speed: 9,
      airspeed: 0,
      altitude: 0,
      throttlePct: 0,
      afterburner: false,
      missileAmmo: 0,
      missileMax: 0,
      missileReloadPct: 100,
      x: 0,
      z: 14,
      yaw: 0,
      turretYaw: 0,
      nearbyBlackbox: null,
      nearWhitebox: false,
      hitmarkerAt: 0,
      adsZoom: false,
      scopeZoomStep: 0,
      scopeMagLabel: '6x',
      scopeRangeMeters: null,
      holdingBreath: false,
      crouched: false,
      flashlightOn: false,
      isStealthed: true,
      frozenSec: 0,
      evilEyeCooldownSec: 0,
      specialCooldownSec: 0,
      incomingEvilEye: false,
      tacMode: 'none',
      satX: 0,
      satZ: 0,
      satZoom: 1,
      fpvActive: false,
      fpvRemainingSec: 0,
      fpvSpeed: 0,
      fpvAltitude: 0,
      companionActive: false,
      companionHp: 0,
      companionMaxHp: CHINA_ROBOT_DOG_MAX_HP,
      companionSec: 0,
      dogActive: false,
      dogHp: 0,
      dogMaxHp: CHINA_ROBOT_DOG_MAX_HP,
      dogSec: 0,
      dyingActive: false,
      peekMode: 'none',
      weaponCamActive: false,
      flareReadySec: 0,
      flaresActive: false,
      aaLockTargetName: null,
      aaMissileIncoming: false,
      fps: 0,
    };
  });
  const [pingMs, setPingMs] = useState<number | null>(null);
  const lastPingUiUpdateRef = useRef<number>(0);

  const wsRef = useRef<WebSocket | null>(null);
  const wsConnectedRef = useRef<boolean>(false);
  const localPlayerRef = useRef<NetworkPlayer | null>(null);
  const pendingArenaEventsRef = useRef<
    Array<{ id: string; kind: string; senderId: string; payload: Record<string, unknown> }>
  >([]);
  const pendingDeadReportRef = useRef<{
    respawnMs: number;
    respawnMessage: string;
    playerName: string;
  } | null>(null);
  const serverlessRespawnTimerRef = useRef<number | null>(null);
  const seenArenaEventIdsRef = useRef<Set<string>>(new Set());
  const lastArenaSyncAtRef = useRef<number>(Date.now());
  const lastCampfireHealRef = useRef<number>(0);
  const remotePlayersRef = useRef<NetworkPlayer[]>([]);
  const minesRef = useRef<NetworkMine[]>([]);
  const recentlyPlacedMinesRef = useRef<Map<string, NetworkMine>>(new Map());
  const recentlyDestroyedMinesRef = useRef<Map<string, number>>(new Map());
  const applyLocalDamageRef = useRef<((rawDmg: number, sourceLabel: string, attackerId?: string) => void) | null>(null);
  const pickupsRef = useRef<NetworkPickup[]>([]);
  const companionsRef = useRef<NetworkCompanion[]>([]);
  const fpvDronesRef = useRef<NetworkFpvDrone[]>([]);
  const netEventsRef = useRef<RemoteVisualEvent[]>([]);
  const pendingSpawnRef = useRef<{
    x: number;
    y: number;
    z: number;
    yaw: number;
    isRespawn?: boolean;
  } | null>(null);
  const blackboxResolverRef = useRef<((res: { ok: boolean; error?: string }) => void) | null>(null);
  const touchInputRef = useRef<TouchInputState>({
    moveX: 0,
    moveY: 0,
    lookDx: 0,
    lookDy: 0,
    firing: false,
    jumpPressed: false,
    interactPressed: false,
  });

  // Mirror phase to document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  // Live 1Hz tick for KIA respawn countdown overlay
  useEffect(() => {
    if (!respawning || respawnAtMs <= 0) {
      setRespawnRemainingSec(0);
      return;
    }
    const updateSec = () => {
      const rem = Math.max(0, Math.ceil((respawnAtMs - Date.now()) / 1000));
      setRespawnRemainingSec(rem);
    };
    updateSec();
    const t = window.setInterval(updateSec, 500);
    return () => window.clearInterval(t);
  }, [respawning, respawnAtMs]);

  const refreshSessionStatus = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        deviceId: deviceIdRef.current,
        hwSig: hwSigRef.current,
      });
      const res = await fetch(`/api/session/status?${qs.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as { session?: MatchSessionInfo };
        if (data.session) {
          setSessionInfo(data.session);
          if (data.session.lockedCountry) {
            setProfile((prev) =>
              prev.isAdmin || prev.country === data.session!.lockedCountry
                ? prev
                : {
                    ...prev,
                    country: data.session!.lockedCountry!,
                    fullName: prev.fullName || data.session!.registeredName || prev.fullName,
                  }
            );
          }
        }
      }
    } catch {
      // Ignore offline/startup errors
    }
  }, []);

  useEffect(() => {
    refreshSessionStatus();
  }, [refreshSessionStatus]);

  // Persist non-sensitive operative profile in browser cache
  const updateProfile = useCallback(
    (next: PlayerProfile) => {
      setProfile(next);
      setDeployError('');
      setLocalWeaponId((prev) =>
        next.country !== profile.country ? getDefaultWeaponForCountry(next.country) : prev
      );
      try {
        localStorage.setItem(
          PROFILE_STORAGE_KEY,
          JSON.stringify({
            fullName: next.isAdmin ? '' : next.fullName,
            displayName: next.isAdmin ? 'Operative' : abbreviatePlayerName(next.fullName, false),
            gender: next.gender,
            country: next.country,
          })
        );
      } catch {
        // ignore storage errors
      }
    },
    [profile.country]
  );

  const refreshHighScores = useCallback(async () => {
    const local = loadLocalScores();
    try {
      const res = await fetch('/api/highscores');
      if (res.ok) {
        const data = await res.json();
        const serverScores: HighScoreEntry[] = Array.isArray(data.scores) ? data.scores : [];
        const merged = [...serverScores, ...local]
          .sort((a, b) => b.score - a.score)
          .slice(0, 15);
        setHighScores(merged);
        return;
      }
    } catch {
      // fallback to local
    }
    setHighScores(local);
  }, []);

  useEffect(() => {
    refreshHighScores();
  }, [refreshHighScores]);

  const showToast = useCallback((msg: string) => {
    setBannerMessage(msg);
    setTimeout(() => {
      setBannerMessage((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  const saveScoreRecord = useCallback(
    async (finalScore: number, finalKills: number, cardCount: number, isWinner: boolean) => {
      const nameToSave = profile.isAdmin
        ? profile.displayName || 'Classified Unit'
        : abbreviatePlayerName(profile.fullName, false);
      const entry: HighScoreEntry = {
        playerName: nameToSave,
        country: profile.country,
        score: finalScore,
        kills: finalKills,
        cardsCollected: cardCount,
        isWinner: isWinner ? 1 : 0,
      };
      try {
        const existing = loadLocalScores();
        const updated = [entry, ...existing].sort((a, b) => b.score - a.score).slice(0, 15);
        localStorage.setItem(LOCAL_SCORES_KEY, JSON.stringify(updated));
        setHighScores(updated);
      } catch {
        // ignore storage errors
      }

      try {
        await fetch('/api/scores', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...entry, deviceId: deviceIdRef.current }),
        });
        refreshHighScores();
      } catch {
        // ignore network error
      }
    },
    [profile, refreshHighScores]
  );

  const localPlayerIdRef = useRef<string | null>(null);
  localPlayerIdRef.current = localPlayerId;
  const scoreRef = useRef(0);
  scoreRef.current = score;
  const killsRef = useRef(0);
  killsRef.current = kills;
  const cardsRef = useRef<number[]>([]);
  cardsRef.current = cardsCollected;

  const queueArenaEvent = useCallback((kind: string, payload: Record<string, unknown>) => {
    const senderId = localPlayerRef.current?.id || localPlayerIdRef.current || 'local';
    const id = crypto.randomUUID();
    seenArenaEventIdsRef.current.add(id);
    if (seenArenaEventIdsRef.current.size > 400) {
      seenArenaEventIdsRef.current.clear();
    }
    pendingArenaEventsRef.current.push({ id, kind, senderId, payload });
  }, []);

  const resetClientMatchToZero = useCallback(
    (nextPhase?: 'playing' | 'title') => {
      if (serverlessRespawnTimerRef.current) {
        window.clearTimeout(serverlessRespawnTimerRef.current);
        serverlessRespawnTimerRef.current = null;
      }
      if (nukeLaunchTimerRef.current) {
        window.clearTimeout(nukeLaunchTimerRef.current);
        nukeLaunchTimerRef.current = null;
      }
      if (radiationTimerRef.current) {
        window.clearInterval(radiationTimerRef.current);
        radiationTimerRef.current = null;
      }
      pendingDeadReportRef.current = null;
      syncWwiiiState(DEFAULT_WWIII_STATE);
      netEventsRef.current.push({ kind: 'wwiii_reset' });
      setActiveBlackbox(null);
      setWinnerInfo(null);
      setGameoverReason(null);
      setScore(0);
      setKills(0);
      setCardsCollected([]);
      setKillFeed([]);
      setRespawning(false);
      setRespawnAtMs(0);
      setRespawnRemainingSec(0);
      setRespawnMessage('');
      pickupsRef.current = createInitialArenaPickups();
      minesRef.current = [];
      companionsRef.current = [];
      fpvDronesRef.current = [];
      recentlyPlacedMinesRef.current.clear();
      recentlyDestroyedMinesRef.current.clear();
      pendingArenaEventsRef.current = [];

      const me = localPlayerRef.current;
      if (me) {
        const sp = pickInitialSpawn(me.vehicleId);
        const vSpec = VEHICLES[me.vehicleId] || VEHICLES.none;
        me.x = sp.x;
        me.y = sp.y;
        me.z = sp.z;
        me.yaw = sp.yaw;
        me.vx = 0;
        me.vy = 0;
        me.vz = 0;
        me.hp = vSpec.maxHp;
        me.maxHp = vSpec.maxHp;
        me.armor = 0;
        me.alive = true;
        me.respawnAt = 0;
        me.cardsCollected = [];
        me.score = 0;
        me.kills = 0;
        me.frozenUntil = 0;
        me.evilEyeReadyAt = 0;
        me.specialReadyAt = 0;
        me.inFpvDrone = false;
        me.inRobotDog = false;
        remotePlayersRef.current = [me];
        pendingSpawnRef.current = { ...sp, isRespawn: true };
        const defW = getDefaultWeaponForCountry(me.country);
        setLocalWeaponId(defW);
        setHud((prev) => ({
          ...prev,
          hp: vSpec.maxHp,
          maxHp: vSpec.maxHp,
          armor: 0,
          ammo: getWeaponInitialAmmo(defW),
          reserve: getWeaponInitialReserve(defW),
          magSize: WEAPONS[defW].magSize,
          weaponId: defW,
          vehicleId: me.vehicleId,
          missileAmmo: vSpec.missileCapacity,
          missileMax: vSpec.missileCapacity,
          missileReloadPct: 100,
          specialCooldownSec: 0,
          evilEyeCooldownSec: 0,
          frozenSec: 0,
          tacMode: 'none',
          fpvActive: false,
          companionActive: false,
          dogActive: false,
          dyingActive: false,
          peekMode: 'none',
          weaponCamActive: false,
        }));
      } else {
        remotePlayersRef.current = [];
      }

      if (nextPhase) {
        setPhase(nextPhase);
        document.body.dataset.state = nextPhase;
      }
    },
    [syncWwiiiState]
  );

  const handleAdminSessionAction = useCallback(
    async (action: 'start' | 'end') => {
      if (!profile.isAdmin || !profile.adminCode) return;
      try {
        const res = await fetch('/api/admin/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: profile.adminCode, action }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string; session?: MatchSessionInfo };
        if (!res.ok || !data.ok) {
          showToast(data.error || 'Failed to update match session.');
          return;
        }
        if (data.session) {
          setSessionInfo(data.session);
        }
        setDeployError('');
        resetClientMatchToZero();
        if (action === 'end') {
          showToast('Session ended — WWIII aftermath, force locks & bans cleared.');
        } else {
          if (!wsConnectedRef.current) {
            queueArenaEvent('admin_session', { action: 'start' });
          }
          showToast('Fresh match session opened — everything reset to 0!');
        }
      } catch {
        showToast('Unable to reach server for session control.');
      }
    },
    [profile.isAdmin, profile.adminCode, queueArenaEvent, resetClientMatchToZero, showToast]
  );

  const connectAndDeploy = useCallback(
    async (overrideProfile?: PlayerProfile, bypassRulesCheck = false) => {
      const p = overrideProfile || profile;
      const rulesAccepted = bypassRulesCheck || acceptedRules;
      if (!p.isAdmin && !bypassRulesCheck) {
        if (!p.fullName.trim()) {
          setDeployError('Enter your full operative name before deploying.');
          return;
        }
        if (!rulesAccepted) {
          setDeployError(`Please accept the rule: "${SESSION_RULE_AGREEMENT}"`);
          return;
        }
      }

      setDeploying(true);
      setDeployError('');

      let resolvedName = p.isAdmin ? p.displayName : p.fullName;
      try {
        const regRes = await fetch('/api/session/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: resolvedName,
            country: p.country,
            isAdmin: p.isAdmin,
            adminCode: p.adminCode,
            acceptedRules: rulesAccepted,
            deviceId: deviceIdRef.current,
            hwSig: hwSigRef.current,
          }),
        });
        const regData = (await regRes.json()) as {
          ok?: boolean;
          error?: string;
          resolvedName?: string;
          session?: MatchSessionInfo;
        };
        if (regData.session) {
          setSessionInfo(regData.session);
        }
        if (!regRes.ok || !regData.ok) {
          setDeployError(regData.error || 'Deployment rejected by session rules.');
          setDeploying(false);
          return;
        }
        if (typeof regData.resolvedName === 'string') {
          resolvedName = regData.resolvedName;
        }
      } catch {
        // Proceed when local server is warming; WS join still verifies authoritatively
      }

      setDeploying(false);

      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      if (serverlessRespawnTimerRef.current) {
        window.clearTimeout(serverlessRespawnTimerRef.current);
        serverlessRespawnTimerRef.current = null;
      }
      if (nukeLaunchTimerRef.current) {
        window.clearTimeout(nukeLaunchTimerRef.current);
        nukeLaunchTimerRef.current = null;
      }
      if (radiationTimerRef.current) {
        window.clearInterval(radiationTimerRef.current);
        radiationTimerRef.current = null;
      }
      pendingDeadReportRef.current = null;
      syncWwiiiState(DEFAULT_WWIII_STATE);
      netEventsRef.current.push({ kind: 'wwiii_reset' });
      seenArenaEventIdsRef.current.clear();
      setWinnerInfo(null);
      setGameoverReason(null);
      setActiveBlackbox(null);
      setRespawning(false);
      setRespawnAtMs(0);
      setRespawnRemainingSec(0);
      setRespawnMessage('');
      setScore(0);
      setKills(0);
      setCardsCollected([]);
      setKillFeed([]);
      setPingMs(null);
      lastPingUiUpdateRef.current = 0;
      setPhase('playing');
      document.body.dataset.state = 'playing';

      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      wsConnectedRef.current = false;

      const fallbackId = `op_${crypto.randomUUID()}`;
      const localOp = createLocalOperativePlayer({
        id: fallbackId,
        name: resolvedName,
        gender: p.gender,
        country: p.country,
        isAdmin: p.isAdmin,
        vehicleId: p.vehicleId,
      });
      localPlayerRef.current = localOp;
      setLocalPlayerId(localOp.id);
      setLocalWeaponId(localOp.weaponId);
      setHud((prev) => ({
        ...prev,
        hp: localOp.maxHp,
        maxHp: localOp.maxHp,
        armor: 0,
        ammo: getWeaponInitialAmmo(localOp.weaponId),
        reserve: getWeaponInitialReserve(localOp.weaponId),
        magSize: WEAPONS[localOp.weaponId].magSize,
        weaponId: localOp.weaponId,
        vehicleId: localOp.vehicleId,
        country: p.country,
        tacMode: 'none',
        satX: 0,
        satZ: 0,
        satZoom: 1,
        fpvActive: false,
        companionActive: false,
        dogActive: false,
        dogHp: 0,
        dogMaxHp: CHINA_ROBOT_DOG_MAX_HP,
        dogSec: 0,
        dyingActive: false,
        peekMode: 'none',
        weaponCamActive: false,
        fps: 0,
        specialCooldownSec: 0,
        evilEyeCooldownSec: 0,
      }));
      pendingSpawnRef.current = {
        x: localOp.x,
        y: localOp.y,
        z: localOp.z,
        yaw: localOp.yaw,
        isRespawn: false,
      };
      pickupsRef.current = createInitialArenaPickups();
      remotePlayersRef.current = [localOp];
      minesRef.current = [];
      companionsRef.current = [];
      fpvDronesRef.current = [];
      pendingArenaEventsRef.current = [];
      lastArenaSyncAtRef.current = Date.now();

      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
        wsRef.current = ws;

        ws.onopen = () => {
          wsConnectedRef.current = true;
          ws.send(
            JSON.stringify({
              type: 'join',
              name: p.isAdmin ? p.displayName : p.fullName,
              gender: p.gender,
              country: p.country,
              isAdmin: p.isAdmin,
              adminCode: p.adminCode,
              vehicleId: p.vehicleId,
              acceptedRules: rulesAccepted,
              deviceId: deviceIdRef.current,
              hwSig: hwSigRef.current,
            })
          );
          ws.send(JSON.stringify({ type: 'ping', t: performance.now() }));
        };

        ws.onerror = () => {
          wsConnectedRef.current = false;
        };

        ws.onclose = () => {
          wsConnectedRef.current = false;
        };

        ws.onmessage = (ev) => {
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(ev.data);
          } catch {
            return;
          }

          if (msg.type === 'pong') {
            const sentAt = Number(msg.t);
            if (Number.isFinite(sentAt)) {
              const rtt = Math.max(1, Math.round(performance.now() - sentAt));
              setPingMs((prev) => (prev === null ? rtt : Math.round(prev * 0.4 + rtt * 0.6)));
            }
            return;
          }

          if (msg.type === 'join_rejected') {
            wsConnectedRef.current = false;
            ws.close();
            wsRef.current = null;
            setDeployError(String(msg.error || 'Deployment blocked by session rules.'));
            if (msg.session) {
              setSessionInfo(msg.session as MatchSessionInfo);
            }
            setPhase('title');
            document.body.dataset.state = 'title';
            refreshSessionStatus();
            return;
          }

          if (msg.type === 'joined') {
            const joinedPlayer = msg.player as NetworkPlayer;
            localPlayerRef.current = joinedPlayer;
            setLocalPlayerId(joinedPlayer.id);
            setLocalWeaponId(joinedPlayer.weaponId || getDefaultWeaponForCountry(joinedPlayer.country));
            if (msg.session) {
              setSessionInfo(msg.session as MatchSessionInfo);
            }
            pendingSpawnRef.current = {
              x: joinedPlayer.x,
              y: joinedPlayer.y,
              z: joinedPlayer.z,
              yaw: joinedPlayer.yaw,
              isRespawn: false,
            };
            const st = msg.state as {
              players: NetworkPlayer[];
              mines: NetworkMine[];
              pickups: NetworkPickup[];
              companions?: NetworkCompanion[];
              fpvDrones?: NetworkFpvDrone[];
              killFeed: KillFeedItem[];
              wwiiiState?: WwiiiState;
            };
            if (st.wwiiiState) {
              syncWwiiiState(st.wwiiiState);
              if (st.wwiiiState.active) {
                setActiveBlackbox(null);
              }
            }
            remotePlayersRef.current = st.players || [];
            minesRef.current = st.mines || [];
            pickupsRef.current = st.pickups || [];
            companionsRef.current = st.companions || [];
            fpvDronesRef.current = st.fpvDrones || [];
            setKillFeed(st.killFeed || []);
            return;
          }

          if (msg.type === 'state') {
            const players = (msg.players as NetworkPlayer[]) || [];
            remotePlayersRef.current = players;
            minesRef.current = (msg.mines as NetworkMine[]) || [];
            pickupsRef.current = (msg.pickups as NetworkPickup[]) || [];
            companionsRef.current = (msg.companions as NetworkCompanion[]) || [];
            fpvDronesRef.current = (msg.fpvDrones as NetworkFpvDrone[]) || [];
            setKillFeed((msg.killFeed as KillFeedItem[]) || []);
            if (msg.wwiiiState) {
              syncWwiiiState(msg.wwiiiState as WwiiiState);
            }

            const me = players.find((pl) => pl.id === localPlayerIdRef.current);
            if (me) {
              setScore(me.score);
              setKills(me.kills);
              setCardsCollected(me.cardsCollected);
              setRespawning(!me.alive);
            }
            return;
          }

          if (msg.type === 'player_eliminated') {
            if (msg.targetId === localPlayerIdRef.current) {
              const noRespawn = Boolean(msg.noRespawn) || wwiiiStateRef.current.active;
              if (noRespawn) {
                setRespawnAtMs(0);
                setRespawnRemainingSec(0);
                setRespawnMessage(
                  typeof msg.respawnMessage === 'string'
                    ? msg.respawnMessage
                    : 'WWIII Fallout — Respawn Disabled'
                );
                setRespawning(true);
              } else {
                const resp = getCountryRespawnSpec(p.country);
                const rAt = Number(msg.respawnAt) || Date.now() + resp.ms;
                const rSec = Number(msg.respawnSec) || resp.seconds;
                const rMsg = typeof msg.respawnMessage === 'string' ? msg.respawnMessage : resp.message;
                setRespawnAtMs(rAt);
                setRespawnRemainingSec(rSec);
                setRespawnMessage(rMsg);
                setRespawning(true);
              }
              refreshSessionStatus();
            }
            return;
          }

          if (msg.type === 'damaged') {
            soundEngine.playHurt();
            return;
          }

          if (msg.type === 'player_fired') {
            if (msg.playerId !== localPlayerIdRef.current && msg.playerId !== `dog_${localPlayerIdRef.current}`) {
              netEventsRef.current.push({
                kind: 'fire',
                playerId: String(msg.playerId || ''),
                weaponId: (msg.weaponId as WeaponId) || 'ak47',
                vehicleId: (msg.vehicleId as VehicleId) || 'none',
                ammoVisualStyle: msg.ammoVisualStyle as VehicleAmmoVisualStyle | undefined,
                fromDog: String(msg.playerId || '').startsWith('dog_') || Boolean(msg.fromDog),
                isSecondary: Boolean(msg.isSecondary),
                isBomb: Boolean(msg.isBomb),
                projectileSpeed:
                  typeof msg.projectileSpeed === 'number' && Number.isFinite(msg.projectileSpeed)
                    ? msg.projectileSpeed
                    : undefined,
                homingTargetId: typeof msg.homingTargetId === 'string' ? msg.homingTargetId : undefined,
                ox: Number(msg.ox) || 0,
                oy: Number(msg.oy) || 0,
                oz: Number(msg.oz) || 0,
                dx: Number(msg.dx) || 0,
                dy: Number(msg.dy) || 0,
                dz: Number(msg.dz) || -1,
              });
            }
            return;
          }

          if (msg.type === 'flares_deployed') {
            const pId = String(msg.playerId || '');
            const flaresUntil = Number(msg.flaresUntil) || Date.now() + 3200;
            const rp = remotePlayersRef.current.find((pl) => pl.id === pId);
            if (rp) rp.flaresUntil = flaresUntil;
            if (pId !== localPlayerIdRef.current) {
              netEventsRef.current.push({
                kind: 'flares_deployed',
                playerId: pId,
                x: Number(msg.x) || 0,
                y: Number(msg.y) || 0,
                z: Number(msg.z) || 0,
                yaw: Number(msg.yaw) || 0,
                flaresUntil,
              });
            }
            return;
          }

          if (msg.type === 'explosion') {
            netEventsRef.current.push({
              kind: 'explosion',
              x: Number(msg.x) || 0,
              y: Number(msg.y) || 0,
              z: Number(msg.z) || 0,
              radius: Number(msg.radius) || 6,
              style: (msg.style as ExplosionStyle) || 'standard',
            });
            return;
          }

          if (msg.type === 'evil_eyes_cast') {
            if (msg.casterId !== localPlayerIdRef.current) {
              netEventsRef.current.push({
                kind: 'evil_eyes_cast',
                casterId: String(msg.casterId || ''),
                casterGender: msg.casterGender === 'female' ? 'female' : msg.casterGender === 'male' ? 'male' : undefined,
                ox: Number(msg.ox) || 0,
                oy: Number(msg.oy) || 1.5,
                oz: Number(msg.oz) || 0,
                dx: Number(msg.dx) || 0,
                dy: Number(msg.dy) || 0,
                dz: Number(msg.dz) || -1,
              });
            }
            return;
          }

          if (msg.type === 'player_frozen') {
            netEventsRef.current.push({
              kind: 'player_frozen',
              targetId: String(msg.targetId || ''),
              casterId: String(msg.casterId || ''),
              frozenUntil: Number(msg.frozenUntil) || Date.now() + 10000,
            });
            if (msg.targetId === localPlayerIdRef.current) {
              showToast('FROZEN BY EVIL EYES FOR 10 SECONDS!');
            }
            return;
          }

          if (msg.type === 'f35_airstrike') {
            netEventsRef.current.push({
              kind: 'f35_airstrike',
              callerId: String(msg.callerId || ''),
              tx: Number(msg.tx) || 0,
              ty: Number(msg.ty) || 0,
              tz: Number(msg.tz) || 0,
              approachYaw: Number(msg.approachYaw) || 0,
            });
            if (msg.callerId === localPlayerIdRef.current) {
              showToast('F-35 Lightning II Inbound on Target!');
            }
            return;
          }

          if (msg.type === 'cruise_missile_strike') {
            netEventsRef.current.push({
              kind: 'cruise_missile_strike',
              callerId: String(msg.callerId || ''),
              tx: Number(msg.tx) || 0,
              ty: Number(msg.ty) || 0,
              tz: Number(msg.tz) || 0,
            });
            if (msg.callerId === localPlayerIdRef.current) {
              showToast('Kalibr Cruise Missile Inbound!');
            }
            return;
          }

          if (msg.type === 'dog_started') {
            const dog = msg.dog as NetworkCompanion;
            netEventsRef.current.push({ kind: 'dog_started', dog });
            showToast('PLA 3D Robot Dog Deployed — Control in 3rd Person!');
            return;
          }

          if (msg.type === 'dog_ended') {
            netEventsRef.current.push({ kind: 'dog_ended', reason: String(msg.reason || 'recalled') });
            if (msg.reason === 'destroyed') {
              showToast('PLA Robot Dog Destroyed — Control Returned!');
            } else if (msg.reason === 'timeout') {
              showToast('PLA Robot Dog Battery Ended — Control Returned!');
            } else {
              showToast('PLA Robot Dog Recalled!');
            }
            return;
          }

          if (msg.type === 'fpv_started') {
            const drone = msg.drone as NetworkFpvDrone;
            netEventsRef.current.push({ kind: 'fpv_started', drone });
            showToast('FPV Kamikaze Link Active — Body Hidden!');
            return;
          }

          if (msg.type === 'fpv_ended') {
            netEventsRef.current.push({ kind: 'fpv_ended', reason: String(msg.reason || 'detonated') });
            if (msg.reason === 'detonated') {
              showToast('FPV Kamikaze Detonated — Control Returned!');
            } else if (msg.reason === 'timeout') {
              showToast('FPV Battery Depleted — Control Returned!');
            }
            return;
          }

          if (msg.type === 'session_updated') {
            if (msg.session) {
              setSessionInfo(msg.session as MatchSessionInfo);
            }
            refreshSessionStatus();
            resetClientMatchToZero();
            if (msg.action === 'end') {
              setPhase((cur) => {
                const next = cur === 'gameover' || (!p.isAdmin && cur === 'playing') ? 'title' : cur;
                document.body.dataset.state = next;
                return next;
              });
              showToast('Admin ended the session — forces & bans unlocked!');
            } else {
              setPhase((cur) => {
                const next = cur === 'gameover' ? 'playing' : cur;
                document.body.dataset.state = next;
                return next;
              });
              showToast('Admin started a fresh match session — all stats reset to 0!');
            }
            return;
          }

          if (msg.type === 'healed') {
            if (typeof msg.hp === 'number' && localPlayerRef.current) {
              localPlayerRef.current.hp = msg.hp;
            }
            if (msg.source !== 'potato') {
              soundEngine.playPickup();
              showToast(`Restored health (${msg.source})`);
            }
            return;
          }

          if (msg.type === 'supply_collected') {
            const supplyType = (msg.supplyType as NetworkPickup['type']) || 'armor';
            const refillAll = Boolean(msg.refillAll);
            netEventsRef.current.push({ kind: 'supply_collected', supplyType, refillAll });
            soundEngine.playPickup();
            if (supplyType === 'armor') {
              showToast('Tactical Armor Restored (+100)!');
            } else if (supplyType === 'ammo') {
              showToast('Ammo Crate: Full Bullets & Rockets Refilled!');
            } else {
              showToast('Medkit Package: Health Restored!');
            }
            return;
          }

          if (msg.type === 'respawn') {
            setRespawning(false);
            setRespawnAtMs(0);
            setRespawnRemainingSec(0);
            setRespawnMessage('');
            pendingSpawnRef.current = {
              x: Number(msg.x) || 0,
              y: Number(msg.y) || 0,
              z: Number(msg.z) || 14,
              yaw: Number(msg.yaw) || 0,
              isRespawn: true,
            };
            refreshSessionStatus();
            return;
          }

          if (msg.type === 'blackbox_result') {
            const ok = Boolean(msg.ok);
            if (ok) {
              soundEngine.playUnlockSuccess();
              if (Array.isArray(msg.cardsCollected)) {
                setCardsCollected(msg.cardsCollected as number[]);
              }
            }
            if (blackboxResolverRef.current) {
              blackboxResolverRef.current({
                ok,
                error: typeof msg.error === 'string' ? msg.error : undefined,
              });
              blackboxResolverRef.current = null;
            }
            return;
          }

          if (msg.type === 'whitebox_result') {
            if (!msg.ok && typeof msg.error === 'string') {
              showToast(msg.error);
            }
            return;
          }

          if (msg.type === 'nuclear_launched') {
            const wsState = msg.wwiiiState as WwiiiState;
            if (wsState) {
              syncWwiiiState(wsState);
              netEventsRef.current.push({
                kind: 'nuclear_launched',
                launcherId: wsState.launcherId || '',
                originX: wsState.originX,
                originY: wsState.originY,
                originZ: wsState.originZ,
                impactX: wsState.impactX,
                impactY: wsState.impactY,
                impactZ: wsState.impactZ,
                launchAt: wsState.launchAt,
                impactAt: wsState.impactAt,
              });
            }
            showToast('RS-24 NUCLEAR ICBM LAUNCHED — IMPACT IMMINENT!');
            return;
          }

          if (msg.type === 'nuclear_detonated') {
            const wsState = msg.wwiiiState as WwiiiState;
            if (wsState) {
              syncWwiiiState(wsState);
              netEventsRef.current.push({
                kind: 'nuclear_detonated',
                impactX: wsState.impactX,
                impactY: wsState.impactY,
                impactZ: wsState.impactZ,
                detonatedAt: wsState.detonatedAt || Date.now(),
              });
            }
            setActiveBlackbox(null);
            showToast('WWIII FALLOUT ACTIVE — RADIATION (-1 SCORE/S) · MISSION DISMISSED!');
            return;
          }

          if (msg.type === 'wwiii_radiation_tick') {
            const nextHp = Number(msg.hp);
            const nextScore = Number(msg.score);
            if (Number.isFinite(nextScore)) {
              setScore(nextScore);
            }
            if (Number.isFinite(nextHp) && localPlayerRef.current) {
              localPlayerRef.current.hp = nextHp;
            }
            soundEngine.playGeigerRadiationTick();
            return;
          }

          if (msg.type === 'wwiii_gameover') {
            if (msg.wwiiiState) {
              syncWwiiiState(msg.wwiiiState as WwiiiState);
            }
            document.exitPointerLock?.();
            setGameoverReason('wwiii');
            setWinnerInfo({
              winnerName: String(msg.launcherName || 'Admin'),
              country: 'russia',
              score: scoreRef.current,
              kills: killsRef.current,
            });
            setPhase('gameover');
            document.body.dataset.state = 'gameover';
            const me = remotePlayersRef.current.find((pl) => pl.id === localPlayerIdRef.current);
            saveScoreRecord(
              me?.score ?? scoreRef.current,
              me?.kills ?? killsRef.current,
              me?.cardsCollected.length ?? cardsRef.current.length,
              false
            );
            return;
          }

          if (msg.type === 'whitebox_opened') {
            const mw = msg.matchWinner as {
              winnerId: string;
              winnerName: string;
              country: string;
              score: number;
              kills: number;
            };
            document.exitPointerLock?.();
            soundEngine.playVictoryFanfare();
            setGameoverReason('whitebox');
            setWinnerInfo(mw);
            setPhase('gameover');
            document.body.dataset.state = 'gameover';

            const me = remotePlayersRef.current.find((pl) => pl.id === localPlayerIdRef.current);
            saveScoreRecord(
              me?.score ?? scoreRef.current,
              me?.kills ?? killsRef.current,
              me?.cardsCollected.length ?? cardsRef.current.length,
              mw.winnerId === localPlayerIdRef.current
            );
            return;
          }

          if (msg.type === 'highscores_reset') {
            try {
              localStorage.removeItem(LOCAL_SCORES_KEY);
            } catch {
              // ignore
            }
            setHighScores([]);
            return;
          }

          if (msg.type === 'match_reset') {
            resetClientMatchToZero();
            if (localPlayerRef.current) {
              localPlayerRef.current.x = Number(msg.x) || 0;
              localPlayerRef.current.y = Number(msg.y) || 0;
              localPlayerRef.current.z = Number(msg.z) || 14;
              localPlayerRef.current.yaw = Number(msg.yaw) || 0;
            }
            pendingSpawnRef.current = {
              x: Number(msg.x) || 0,
              y: Number(msg.y) || 0,
              z: Number(msg.z) || 14,
              yaw: Number(msg.yaw) || 0,
              isRespawn: true,
            };
            setPhase((cur) => {
              const next = cur === 'paused' ? 'paused' : 'playing';
              document.body.dataset.state = next;
              return next;
            });
          }
        };
      } catch {
        wsConnectedRef.current = false;
      }
    },
    [
      acceptedRules,
      profile,
      refreshSessionStatus,
      resetClientMatchToZero,
      saveScoreRecord,
      showToast,
      syncWwiiiState,
    ]
  );

  // ?autostart=1 support
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      setAcceptedRules(true);
      const effectiveProfile = profile.fullName.trim()
        ? profile
        : { ...profile, fullName: 'Operative', displayName: 'Operative' };
      connectAndDeploy(effectiveProfile, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Enter / Space on Title Screen & M mute toggle
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyM' && !(e.target instanceof HTMLInputElement)) {
        setMuted((prev) => {
          const next = !prev;
          soundEngine.setMuted(next);
          return next;
        });
      }
      if (phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
        e.preventDefault();
        connectAndDeploy();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, connectAndDeploy]);

  // Touch drag-to-look on right side of screen
  const touchLookRef = useRef<{ id: number; x: number; y: number } | null>(null);

  const sendWs = useCallback((obj: unknown): boolean => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }, []);

  // Periodic WebSocket RTT ping measurement while playing
  useEffect(() => {
    if (phase !== 'playing') return;
    const timer = window.setInterval(() => {
      if (wsConnectedRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'ping', t: performance.now() }));
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [phase]);

  // High-frequency HTTP-based Supabase arena sync whenever WebSocket is unavailable (Vercel serverless)
  useEffect(() => {
    if (phase !== 'playing') return;
    let cancelled = false;
    let inFlight = false;

    const triggerWwiiiGameoverLocal = (launcherName: string) => {
      if (radiationTimerRef.current) {
        window.clearInterval(radiationTimerRef.current);
        radiationTimerRef.current = null;
      }
      document.exitPointerLock?.();
      setGameoverReason('wwiii');
      setWinnerInfo({
        winnerName: launcherName,
        country: 'russia',
        score: scoreRef.current,
        kills: killsRef.current,
      });
      setPhase('gameover');
      document.body.dataset.state = 'gameover';
      const me = localPlayerRef.current;
      saveScoreRecord(
        me?.score ?? scoreRef.current,
        me?.kills ?? killsRef.current,
        me?.cardsCollected.length ?? cardsRef.current.length,
        false
      );
    };

    const startServerlessRadiationLoop = (launcherName: string) => {
      if (radiationTimerRef.current) {
        window.clearInterval(radiationTimerRef.current);
      }
      radiationTimerRef.current = window.setInterval(() => {
        if (wsConnectedRef.current || !wwiiiStateRef.current.active) return;
        const me = localPlayerRef.current;
        if (!me) return;
        if (me.alive) {
          const tick = stepWwiiiRadiationTick(me.hp, me.score, me.alive);
          me.hp = tick.nextHp;
          me.score = tick.nextScore;
          setScore(me.score);
          soundEngine.playGeigerRadiationTick();
          if (tick.diedFromRadiation) {
            me.alive = false;
            setRespawning(true);
            setRespawnAtMs(0);
            setRespawnRemainingSec(0);
            setRespawnMessage('WWIII Radiation Sickness — Respawn Disabled');
            showToast('Eliminated by WWIII Radiation');
            queueArenaEvent('player_killed', {
              killerId: '',
              victimId: me.id,
              victimName: me.name || 'Operative',
              wasVehicle: me.vehicleId !== 'none',
              source: 'WWIII Nuclear Radiation',
            });
          }
        }
        const anyAlive = remotePlayersRef.current.some((pl) => (pl.id === me.id ? me.alive : pl.alive));
        if (!anyAlive && !me.alive) {
          queueArenaEvent('wwiii_gameover', { launcherName });
          triggerWwiiiGameoverLocal(launcherName);
        }
      }, WWIII_RADIATION_INTERVAL_MS);
    };

    const applyLocalDamage = (rawDmg: number, sourceLabel: string, attackerId?: string, bypassArmor = false) => {
      const me = localPlayerRef.current;
      if (!me || !me.alive || rawDmg <= 0) return;
      const split = applyArmorDamageSplit(me.hp, me.armor ?? 0, rawDmg, me.vehicleId !== 'none', bypassArmor);
      me.armor = split.nextArmor;
      me.hp = split.nextHp;
      soundEngine.playHurt();
      if (me.hp <= 0) {
        me.alive = false;
        if (me.inRobotDog) {
          me.inRobotDog = false;
          companionsRef.current = companionsRef.current.filter((c) => c.ownerId !== me.id);
          netEventsRef.current.push({ kind: 'dog_ended', reason: 'eliminated' });
        }
        if (wwiiiStateRef.current.active) {
          setRespawnAtMs(0);
          setRespawnRemainingSec(0);
          setRespawnMessage('WWIII Fallout — Respawn Disabled');
          setRespawning(true);
          showToast(`Eliminated by ${sourceLabel}`);
          queueArenaEvent('player_killed', {
            killerId: attackerId || '',
            victimId: me.id,
            victimName: me.name || 'Operative',
            wasVehicle: me.vehicleId !== 'none',
            source: sourceLabel,
          });
          const anyAlive = remotePlayersRef.current.some((pl) => pl.id !== me.id && pl.alive);
          if (!anyAlive) {
            triggerWwiiiGameoverLocal('Admin');
          }
          return;
        }
        const resp = getCountryRespawnSpec(me.country);
        const rAt = Date.now() + resp.ms;
        setRespawnAtMs(rAt);
        setRespawnRemainingSec(resp.seconds);
        setRespawnMessage(resp.message);
        setRespawning(true);
        showToast(`Eliminated by ${sourceLabel}`);
        if (!me.isAdmin) {
          pendingDeadReportRef.current = {
            respawnMs: resp.ms,
            respawnMessage: resp.message,
            playerName: me.name,
          };
        }
        queueArenaEvent('player_killed', {
          killerId: attackerId || '',
          victimId: me.id,
          victimName: me.name || 'Operative',
          wasVehicle: me.vehicleId !== 'none',
          source: sourceLabel,
        });

        if (serverlessRespawnTimerRef.current) {
          window.clearTimeout(serverlessRespawnTimerRef.current);
        }
        serverlessRespawnTimerRef.current = window.setTimeout(() => {
          serverlessRespawnTimerRef.current = null;
          const cur = localPlayerRef.current;
          if (!cur || wsConnectedRef.current || wwiiiStateRef.current.active) return;
          const sp = pickInitialSpawn(cur.vehicleId);
          const vSpec = VEHICLES[cur.vehicleId] || VEHICLES.none;
          cur.alive = true;
          cur.hp = vSpec.maxHp;
          cur.armor = 0;
          cur.x = sp.x;
          cur.y = sp.y;
          cur.z = sp.z;
          cur.vx = 0;
          cur.vy = 0;
          cur.vz = 0;
          cur.yaw = sp.yaw;
          cur.bankRoll = 0;
          setRespawning(false);
          setRespawnAtMs(0);
          setRespawnRemainingSec(0);
          setRespawnMessage('');
          pendingSpawnRef.current = { ...sp, isRespawn: true };
        }, resp.ms);
      }
    };
    applyLocalDamageRef.current = applyLocalDamage;

    const timer = window.setInterval(async () => {
      if (cancelled || inFlight || wsConnectedRef.current) return;
      const me = localPlayerRef.current;
      if (!me) return;
      inFlight = true;
      try {
        const eventsOut = pendingArenaEventsRef.current.splice(0, 24);
        const myCompanion = companionsRef.current.find((c) => c.ownerId === me.id) || null;
        const deadReport = pendingDeadReportRef.current;
        pendingDeadReportRef.current = null;

        const reqStart = performance.now();
        const res = await fetch('/api/arena', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            player: me,
            companion: myCompanion,
            deviceId: deviceIdRef.current,
            hwSig: hwSigRef.current,
            deadReport,
            since: lastArenaSyncAtRef.current,
            events: eventsOut,
          }),
        });
        if (!res.ok || cancelled || wsConnectedRef.current) return;
        const rtt = Math.max(1, Math.round(performance.now() - reqStart));
        const uiNow = performance.now();
        if (lastPingUiUpdateRef.current === 0 || uiNow - lastPingUiUpdateRef.current >= 700) {
          lastPingUiUpdateRef.current = uiNow;
          setPingMs((prev) => (prev === null ? rtt : Math.round(prev * 0.4 + rtt * 0.6)));
        }
        const data = (await res.json()) as {
          serverTime?: number;
          players?: NetworkPlayer[];
          companions?: NetworkCompanion[];
          mines?: NetworkMine[];
          session?: MatchSessionInfo;
          wwiiiState?: WwiiiState;
          events?: Array<{ id: string; kind: string; senderId: string; payload: Record<string, unknown> }>;
        };
        if (typeof data.serverTime === 'number') {
          lastArenaSyncAtRef.current = data.serverTime;
        }
        if (data.session) {
          setSessionInfo(data.session);
        }
        if (data.wwiiiState) {
          const prevW = wwiiiStateRef.current;
          const nextW = data.wwiiiState;
          if (nextW.launching && !prevW.launching) {
            netEventsRef.current.push({
              kind: 'nuclear_launched',
              launcherId: nextW.launcherId || '',
              originX: nextW.originX,
              originY: nextW.originY,
              originZ: nextW.originZ,
              impactX: nextW.impactX,
              impactY: nextW.impactY,
              impactZ: nextW.impactZ,
              launchAt: nextW.launchAt,
              impactAt: nextW.impactAt,
            });
            showToast('RS-24 NUCLEAR ICBM LAUNCHED — IMPACT IMMINENT!');
          }
          if (nextW.active && !prevW.active) {
            netEventsRef.current.push({
              kind: 'nuclear_detonated',
              impactX: nextW.impactX,
              impactY: nextW.impactY,
              impactZ: nextW.impactZ,
              detonatedAt: nextW.detonatedAt || Date.now(),
            });
            setActiveBlackbox(null);
            const dist = Math.hypot(me.x - nextW.impactX, me.z - nextW.impactZ);
            const resHit = applyWwiiiNuclearHit(me.hp, me.armor || 0, dist);
            if (resHit.killedImmediately) {
              applyLocalDamage(99999, 'RS-24 Nuclear Blast', nextW.launcherId || 'admin');
            } else {
              me.hp = resHit.nextHp;
              soundEngine.playHurt();
            }
            startServerlessRadiationLoop('Admin');
            showToast('WWIII FALLOUT ACTIVE — RADIATION (-1 SCORE/S) · MISSION DISMISSED!');
          }
          if (!nextW.active && !nextW.launching && (prevW.active || prevW.launching)) {
            resetClientMatchToZero();
          }
          syncWwiiiState(nextW);
        }
        if (Array.isArray(data.players)) {
          const others = data.players.filter((pl) => pl && pl.id !== me.id);
          remotePlayersRef.current = [me, ...others];
        }
        if (Array.isArray(data.companions)) {
          const othersDogs = data.companions.filter((c) => c && c.ownerId !== me.id);
          const ownLocal = companionsRef.current.find((c) => c.ownerId === me.id);
          companionsRef.current = ownLocal && me.inRobotDog ? [ownLocal, ...othersDogs] : othersDogs;
        }
        if (Array.isArray(data.mines)) {
          const nowM = Date.now();
          for (const [did, ts] of recentlyDestroyedMinesRef.current.entries()) {
            if (nowM - ts > 4000) recentlyDestroyedMinesRef.current.delete(did);
          }
          const serverMineMap = new Map<string, NetworkMine>();
          for (const m of data.mines) {
            if (m && m.id && !recentlyDestroyedMinesRef.current.has(m.id)) {
              serverMineMap.set(m.id, m);
              recentlyPlacedMinesRef.current.delete(m.id);
            }
          }
          for (const [pid, pm] of recentlyPlacedMinesRef.current.entries()) {
            if (nowM - (pm.placedAt || nowM) > 4000 || recentlyDestroyedMinesRef.current.has(pid)) {
              recentlyPlacedMinesRef.current.delete(pid);
            } else if (!serverMineMap.has(pid)) {
              serverMineMap.set(pid, pm);
            }
          }
          minesRef.current = Array.from(serverMineMap.values());
        }
        if (Array.isArray(data.events)) {
          for (const ev of data.events) {
            if (!ev || seenArenaEventIdsRef.current.has(ev.id)) continue;
            seenArenaEventIdsRef.current.add(ev.id);
            const p = ev.payload || {};

            if (ev.kind === 'player_killed') {
              const victimName = String(p.victimName || 'Operative');
              const source = String(p.source || 'Combat');
              const wasVehicle = Boolean(p.wasVehicle);
              if (p.killerId === me.id && p.victimId !== me.id) {
                me.kills += 1;
                me.score += wasVehicle ? 350 : 100;
                setKills(me.kills);
                setScore(me.score);
              }
              const killerPl = remotePlayersRef.current.find((pl) => pl.id === p.killerId);
              const kName = killerPl?.name || (p.killerId ? 'Operative' : '');
              setKillFeed((prev) => [
                {
                  id: ev.id,
                  text: kName
                    ? `${kName} ${wasVehicle ? 'destroyed' : 'eliminated'} ${victimName} (${source})`
                    : `${victimName} was eliminated (${source})`,
                  timestamp: Date.now(),
                  accent: wasVehicle ? 'vehicle' : 'kill',
                },
                ...prev.slice(0, 7),
              ]);
              continue;
            }

            if (ev.kind === 'admin_session' || ev.kind === 'match_reset') {
              refreshSessionStatus();
              resetClientMatchToZero();
              if (p.action === 'end') {
                setPhase((cur) => {
                  const next = cur === 'gameover' || (!profile.isAdmin && cur === 'playing') ? 'title' : cur;
                  document.body.dataset.state = next;
                  return next;
                });
                showToast('Admin ended the session — forces & bans cleared.');
              } else {
                setPhase((cur) => {
                  const next = cur === 'gameover' ? 'playing' : cur;
                  document.body.dataset.state = next;
                  return next;
                });
                showToast('Admin started a fresh match session!');
              }
              continue;
            }

            if (ev.senderId === me.id) continue;
            if (ev.kind === 'fire') {
              netEventsRef.current.push({
                kind: 'fire',
                playerId: ev.senderId,
                weaponId: (p.weaponId as WeaponId) || 'ak47',
                vehicleId: (p.vehicleId as VehicleId) || 'none',
                ammoVisualStyle: p.ammoVisualStyle as VehicleAmmoVisualStyle | undefined,
                fromDog: Boolean(p.fromDog),
                isSecondary: Boolean(p.isSecondary),
                isBomb: Boolean(p.isBomb),
                projectileSpeed:
                  typeof p.projectileSpeed === 'number' && Number.isFinite(p.projectileSpeed)
                    ? p.projectileSpeed
                    : undefined,
                homingTargetId: typeof p.homingTargetId === 'string' ? p.homingTargetId : undefined,
                ox: Number(p.ox) || 0,
                oy: Number(p.oy) || 0,
                oz: Number(p.oz) || 0,
                dx: Number(p.dx) || 0,
                dy: Number(p.dy) || 0,
                dz: Number(p.dz) || -1,
              });
            } else if (ev.kind === 'flares_deployed') {
              const flaresUntil = Number(p.flaresUntil) || Date.now() + 3200;
              const rp = remotePlayersRef.current.find((pl) => pl.id === ev.senderId);
              if (rp) rp.flaresUntil = flaresUntil;
              netEventsRef.current.push({
                kind: 'flares_deployed',
                playerId: ev.senderId,
                x: Number(p.x) || 0,
                y: Number(p.y) || 0,
                z: Number(p.z) || 0,
                yaw: Number(p.yaw) || 0,
                flaresUntil,
              });
            } else if (ev.kind === 'explosion') {
              const ex = Number(p.x) || 0;
              const ey = Number(p.y) || 0;
              const ez = Number(p.z) || 0;
              const er = Number(p.radius) || 6;
              const style = (p.style as ExplosionStyle) || 'standard';
              netEventsRef.current.push({ kind: 'explosion', x: ex, y: ey, z: ez, radius: er, style });
              const dist = Math.hypot(me.x - ex, me.y - ey, me.z - ez);
              const flaredJetSafe =
                Boolean(p.isHomingAa) &&
                (me.vehicleId === 'f35' || me.vehicleId === 'su57') &&
                Date.now() < (me.flaresUntil || 0);
              if (style !== 'smoke' && !flaredJetSafe && dist <= er && Number(p.damage) > 0) {
                const falloff = computeBlastFalloff(dist, er);
                applyLocalDamage(
                  Math.round(Number(p.damage) * falloff),
                  String(p.source || 'Explosion'),
                  String(p.attackerId || ev.senderId)
                );
              }
              const ownFpv = me.inFpvDrone ? fpvDronesRef.current.find((d) => d.ownerId === me.id) : null;
              if (style !== 'smoke' && ownFpv && Math.hypot(ownFpv.x - ex, ownFpv.y - ey, ownFpv.z - ez) <= Math.max(er, 5.5)) {
                me.inFpvDrone = false;
                fpvDronesRef.current = fpvDronesRef.current.filter((d) => d.ownerId !== me.id);
                netEventsRef.current.push({ kind: 'fpv_ended', reason: 'destroyed' });
                showToast('FPV Drone Shot Down — Control Returned!');
              }
              const ownDog = companionsRef.current.find((c) => c.ownerId === me.id);
              if (ownDog && me.inRobotDog) {
                const dDist = Math.hypot(ownDog.x - ex, ownDog.y - ey, ownDog.z - ez);
                if (dDist <= er && Number(p.damage) > 0) {
                  ownDog.hp = Math.max(0, ownDog.hp - Math.round(Number(p.damage) * computeBlastFalloff(dDist, er)));
                  if (ownDog.hp <= 0) {
                    me.inRobotDog = false;
                    companionsRef.current = companionsRef.current.filter((c) => c.ownerId !== me.id);
                    netEventsRef.current.push({ kind: 'dog_ended', reason: 'destroyed' });
                    showToast('PLA Robot Dog Destroyed — Control Returned!');
                  }
                }
              }
            } else if (ev.kind === 'f35_airstrike') {
              netEventsRef.current.push({
                kind: 'f35_airstrike',
                callerId: ev.senderId,
                tx: Number(p.tx) || 0,
                ty: Number(p.ty) || 0,
                tz: Number(p.tz) || 0,
                approachYaw: Number(p.approachYaw) || 0,
              });
            } else if (ev.kind === 'cruise_missile_strike') {
              netEventsRef.current.push({
                kind: 'cruise_missile_strike',
                callerId: ev.senderId,
                tx: Number(p.tx) || 0,
                ty: Number(p.ty) || 0,
                tz: Number(p.tz) || 0,
              });
            } else if (ev.kind === 'evil_eyes_cast') {
              netEventsRef.current.push({
                kind: 'evil_eyes_cast',
                casterId: ev.senderId,
                casterGender: p.casterGender === 'female' ? 'female' : p.casterGender === 'male' ? 'male' : undefined,
                ox: Number(p.ox) || 0,
                oy: Number(p.oy) || 1.5,
                oz: Number(p.oz) || 0,
                dx: Number(p.dx) || 0,
                dy: Number(p.dy) || 0,
                dz: Number(p.dz) || -1,
              });
            } else if (ev.kind === 'player_frozen' && p.targetId === me.id) {
              const frozenUntil = Date.now() + EVIL_EYES_FREEZE_MS;
              me.frozenUntil = frozenUntil;
              netEventsRef.current.push({
                kind: 'player_frozen',
                targetId: me.id,
                casterId: ev.senderId,
                frozenUntil,
              });
              showToast('FROZEN BY EVIL EYES FOR 10 SECONDS!');
            } else if (ev.kind === 'fire_hit') {
              const wId = (p.weaponId as WeaponId) || 'ak47';
              const attackerVehicle = (p.vehicleId as VehicleId) || 'none';
              const isSecondary = Boolean(p.isSecondary);
              const fromDog = Boolean(p.fromDog);
              const isHeadshot = Boolean(p.isHeadshot);
              const dmg = fromDog
                ? me.vehicleId !== 'none'
                  ? Math.round(CHINA_ROBOT_DOG_DAMAGE * 0.45)
                  : CHINA_ROBOT_DOG_DAMAGE
                : attackerVehicle !== 'none'
                  ? computeVehicleWeaponDamage(attackerVehicle, isSecondary, me.vehicleId)
                  : computeWeaponDamage(wId, me.vehicleId, 30, isHeadshot);

              if (p.targetId === me.id) {
                const bypassHeadArmor =
                  me.vehicleId === 'none' &&
                  attackerVehicle === 'none' &&
                  !fromDog &&
                  isHeadshot &&
                  (wId === 'awm' || wId === 'barrett');
                const sourceName = fromDog
                  ? 'PLA Robot Dog Turret'
                  : attackerVehicle !== 'none'
                    ? isSecondary
                      ? `${VEHICLES[attackerVehicle].name} Missile`
                      : VEHICLES[attackerVehicle].name
                    : `${WEAPONS[wId]?.name || 'Hostile Fire'}${
                        isHeadshot ? (bypassHeadArmor ? ' Direct Headshot Kill' : ' Headshot') : ''
                      }`;
                applyLocalDamage(dmg, sourceName, String(p.attackerId || ev.senderId), bypassHeadArmor);
              }
              const ownDog = companionsRef.current.find((c) => c.ownerId === me.id);
              if (ownDog && p.hitCompanionId === ownDog.id) {
                ownDog.hp = Math.max(0, ownDog.hp - dmg);
                if (ownDog.hp <= 0) {
                  me.inRobotDog = false;
                  companionsRef.current = companionsRef.current.filter((c) => c.ownerId !== me.id);
                  netEventsRef.current.push({ kind: 'dog_ended', reason: 'destroyed' });
                  showToast('PLA Robot Dog Destroyed — Control Returned!');
                }
              }
            } else if (ev.kind === 'mine_placed') {
              const mId = String(p.id || ev.id);
              if (!recentlyDestroyedMinesRef.current.has(mId) && !minesRef.current.some((m) => m.id === mId)) {
                minesRef.current = [
                  ...minesRef.current,
                  {
                    id: mId,
                    ownerId: String(p.ownerId || ev.senderId),
                    x: Number(p.x) || 0,
                    y: Number(p.y) || 0,
                    z: Number(p.z) || 0,
                    placedAt: Number(p.placedAt) || Date.now(),
                  },
                ];
              }
            } else if (ev.kind === 'mine_destroyed') {
              const ids = Array.isArray(p.ids)
                ? p.ids.map((v) => String(v))
                : p.id
                  ? [String(p.id)]
                  : [];
              if (ids.length > 0) {
                const delSet = new Set(ids);
                const nowDel = Date.now();
                for (const id of ids) {
                  recentlyDestroyedMinesRef.current.set(id, nowDel);
                  recentlyPlacedMinesRef.current.delete(id);
                }
                minesRef.current = minesRef.current.filter((m) => !delSet.has(m.id));
              }
            } else if (ev.kind === 'vehicle_ram' && p.targetId === me.id) {
              const vId = (p.vehicleId as VehicleId) || 't90';
              const crushDmg = computeVehicleCrushDamage(
                vId,
                Number(p.speed) || 8,
                Number(p.alignment) || 1
              );
              if (crushDmg > 0) {
                applyLocalDamage(
                  crushDmg,
                  VEHICLES[vId]?.name || 'Heavy Vehicle Crush',
                  ev.senderId
                );
              }
            } else if (ev.kind === 'wwiii_gameover') {
              triggerWwiiiGameoverLocal(String(p.launcherName || 'Admin'));
            }
          }
        }
      } catch {
        // Ignore intermittent HTTP sync errors; local gameplay keeps running
      } finally {
        inFlight = false;
      }
    }, 140);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    phase,
    profile.isAdmin,
    queueArenaEvent,
    refreshSessionStatus,
    resetClientMatchToZero,
    saveScoreRecord,
    showToast,
    syncWwiiiState,
  ]);

  const handleSubmitBlackboxKey = useCallback(
    async (boxId: number, key: string): Promise<{ ok: boolean; error?: string }> => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        return new Promise<{ ok: boolean; error?: string }>((resolve) => {
          blackboxResolverRef.current = resolve;
          wsRef.current!.send(JSON.stringify({ type: 'unlock_blackbox', boxId, key }));
        });
      }

      try {
        const res = await fetch('/api/blackbox/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ boxId, key }),
        });
        const data = (await res.json()) as { valid?: boolean; error?: string };
        if (res.ok && data.valid) {
          soundEngine.playUnlockSuccess();
          setCardsCollected((prev) => {
            if (prev.includes(boxId)) return prev;
            const next = [...prev, boxId].sort((a, b) => a - b);
            if (localPlayerRef.current) {
              localPlayerRef.current.cardsCollected = next;
              localPlayerRef.current.score += 150;
            }
            setScore((s) => s + 150);
            return next;
          });
          return { ok: true };
        }
        return { ok: false, error: data.error || 'Incorrect decryption key.' };
      } catch {
        return { ok: false, error: 'Unable to verify decryption key right now.' };
      }
    },
    []
  );

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  };

  const handleResetHighScores = useCallback(async (): Promise<boolean> => {
    if (!profile.isAdmin || !profile.adminCode) return false;
    try {
      const res = await fetch('/api/admin/reset-highscores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: profile.adminCode }),
      });
      if (!res.ok) {
        showToast('Failed to reset Hall of Operatives database.');
        return false;
      }
      try {
        localStorage.removeItem(LOCAL_SCORES_KEY);
      } catch {
        // ignore storage errors
      }
      setHighScores([]);
      showToast('Hall of Operatives database cleared.');
      return true;
    } catch {
      showToast('Unable to reach server to reset Hall of Operatives.');
      return false;
    }
  }, [profile.isAdmin, profile.adminCode, showToast]);

  return (
    <div
      className="relative w-screen h-screen overflow-hidden"
      onTouchStart={(e) => {
        if (phase !== 'playing' || activeBlackbox) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.clientX > window.innerWidth * 0.4 && !touchLookRef.current) {
            touchLookRef.current = { id: t.identifier, x: t.clientX, y: t.clientY };
          }
        }
      }}
      onTouchMove={(e) => {
        if (!touchLookRef.current) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === touchLookRef.current.id) {
            touchInputRef.current.lookDx += t.clientX - touchLookRef.current.x;
            touchInputRef.current.lookDy += t.clientY - touchLookRef.current.y;
            touchLookRef.current.x = t.clientX;
            touchLookRef.current.y = t.clientY;
          }
        }
      }}
      onTouchEnd={(e) => {
        const cur = touchLookRef.current;
        if (!cur) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === cur.id) {
            touchLookRef.current = null;
          }
        }
      }}
    >
      <GameCanvas
        phase={phase}
        respawning={respawning}
        localPlayerId={localPlayerId}
        localVehicleId={profile.isAdmin ? profile.vehicleId : 'none'}
        localWeaponId={localWeaponId}
        localCountry={profile.country}
        localGender={profile.gender}
        remotePlayersRef={remotePlayersRef}
        minesRef={minesRef}
        pickupsRef={pickupsRef}
        companionsRef={companionsRef}
        fpvDronesRef={fpvDronesRef}
        netEventsRef={netEventsRef}
        matchWinnerActive={Boolean(winnerInfo)}
        modalOpen={Boolean(activeBlackbox) || phase !== 'playing'}
        touchInputRef={touchInputRef}
        pendingSpawnRef={pendingSpawnRef}
        onHudUpdate={setHud}
        onWeaponChange={setLocalWeaponId}
        onInteractBlackbox={(box) => {
          if (wwiiiStateRef.current.active) return;
          setActiveBlackbox(box);
        }}
        onInteractWhitebox={() => {
          if (wwiiiStateRef.current.active) return;
          if (sendWs({ type: 'unlock_whitebox' })) return;
          if (!canUnlockWhitebox(cardsRef.current)) {
            showToast(`Collect all 20 Blackbox secret cards first! (${cardsRef.current.length}/20)`);
            return;
          }
          const me = localPlayerRef.current;
          const mw = {
            winnerId: me?.id || localPlayerIdRef.current || 'local',
            winnerName:
              me?.name ||
              (profile.isAdmin
                ? profile.displayName || 'Classified Unit'
                : abbreviatePlayerName(profile.fullName, false)),
            country: profile.country,
            score: scoreRef.current + 1000,
            kills: killsRef.current,
          };
          setScore(mw.score);
          document.exitPointerLock?.();
          soundEngine.playVictoryFanfare();
          setGameoverReason('whitebox');
          setWinnerInfo(mw);
          setPhase('gameover');
          document.body.dataset.state = 'gameover';
          saveScoreRecord(mw.score, mw.kills, cardsRef.current.length, true);
        }}
        onSendMove={(x, y, z, yaw, pitch, weaponId, crouched, peekMode, isLoud, vx, vy, vz, bankRoll, turretYaw = 0) => {
          if (
            sendWs({
              type: 'move',
              x,
              y,
              z,
              yaw,
              pitch,
              weaponId,
              crouched,
              peekMode,
              isLoud,
              vx,
              vy,
              vz,
              bankRoll,
              turretYaw,
            })
          ) {
            return;
          }
          const me = localPlayerRef.current;
          if (!me) return;
          const now = Date.now();
          me.x = x;
          me.y = y;
          me.z = z;
          me.vx = vx;
          me.vy = vy;
          me.vz = vz;
          me.yaw = yaw;
          me.pitch = pitch;
          me.bankRoll = bankRoll;
          me.turretYaw = turretYaw;
          me.weaponId = weaponId;
          me.crouched = crouched;
          me.peekMode = canVehicleAerialRoll(me.vehicleId)
            ? normalizePeekStance(peekMode)
            : sanitizePeekStanceForWeapon(peekMode, weaponId);
          me.isLoud = isLoud;
          if (me.frozenUntil && now >= me.frozenUntil) {
            me.frozenUntil = undefined;
          }

          respawnDueArenaPickups(pickupsRef.current, now, wwiiiStateRef.current.active);
          if (!wwiiiStateRef.current.active && me.alive && me.hp < me.maxHp && now - lastCampfireHealRef.current >= 1000) {
            for (const p of pickupsRef.current) {
              if (p.type === 'campfire' && Math.hypot(x - p.x, z - p.z) < 4.2) {
                me.hp = Math.min(me.maxHp, me.hp + 14);
                lastCampfireHealRef.current = now;
                soundEngine.playPickup();
                showToast('Restored health (Campfire)');
                break;
              }
            }
          }

          companionsRef.current = companionsRef.current.filter((c) => c.hp > 0 && now < c.expiresAt);
          if (!remotePlayersRef.current.some((pl) => pl.id === me.id)) {
            remotePlayersRef.current = [me, ...remotePlayersRef.current];
          }
        }}
        onSendFire={(payload) => {
          if (sendWs({ type: 'fire', ...payload })) return;
          queueArenaEvent('fire', {
            ...payload,
            vehicleId: localPlayerRef.current?.vehicleId || 'none',
          });
        }}
        onDeployFlares={(flaresUntil) => {
          const me = localPlayerRef.current;
          if (me) me.flaresUntil = flaresUntil;
          if (sendWs({ type: 'deploy_flares' })) return;
          if (me) {
            queueArenaEvent('flares_deployed', {
              x: me.x,
              y: me.y,
              z: me.z,
              yaw: me.yaw,
              flaresUntil,
            });
          }
        }}
        onEatPotato={() => {
          if (sendWs({ type: 'eat_potato' })) return;
          const me = localPlayerRef.current;
          if (!me) return;
          if (
            !canEatPotatoHeal({
              country: me.country,
              vehicleId: me.vehicleId,
              weaponId: 'potato',
              alive: me.alive,
              frozen: Boolean(me.frozenUntil && Date.now() < me.frozenUntil),
            })
          ) {
            return;
          }
          const healRes = applyPotatoHeal(me.hp, me.maxHp, POTATO_HEAL_HP);
          if (healRes.healed > 0) {
            me.hp = healRes.nextHp;
          }
        }}
        onSendFireHit={(weaponId, hitPlayerId, isSecondary, hitCompanionId, fromDog, isHeadshot) => {
          if (
            sendWs({
              type: 'fire_hit',
              weaponId,
              hitPlayerId,
              hitCompanionId,
              fromDog: Boolean(fromDog),
              isSecondary: Boolean(isSecondary),
              isHeadshot: Boolean(isHeadshot),
            })
          ) {
            return;
          }
          if (hitPlayerId || hitCompanionId) {
            queueArenaEvent('fire_hit', {
              attackerId: localPlayerRef.current?.id || 'local',
              targetId: hitPlayerId,
              hitCompanionId,
              weaponId,
              vehicleId: localPlayerRef.current?.vehicleId || 'none',
              fromDog: Boolean(fromDog),
              isSecondary: Boolean(isSecondary),
              isHeadshot: Boolean(isHeadshot),
            });
          }
        }}
        onSendExplosion={(x, y, z, radius, weaponId, isSecondary, style) => {
          if (
            sendWs({
              type: 'explosion_hit',
              x,
              y,
              z,
              radius,
              weaponId,
              isSecondary: Boolean(isSecondary),
              style,
            })
          ) {
            return;
          }
          const me = localPlayerRef.current;
          const vId = me?.vehicleId || 'none';
          const vSpec = VEHICLES[vId];
          const isVehicleBlast = vId !== 'none' && (Boolean(isSecondary) || vSpec.isKamikaze);
          if (vId !== 'none' && !isSecondary && !vSpec.isKamikaze) {
            return;
          }
          const dmg =
            weaponId === 'smoke'
              ? 0
              : isVehicleBlast
                ? computeVehicleWeaponDamage(vId, Boolean(isSecondary), 'none')
                : computeWeaponDamage(weaponId, 'none', 0);
          queueArenaEvent('explosion', {
            attackerId: me?.id || 'local',
            x,
            y,
            z,
            radius,
            damage: dmg,
            isHomingAa: vId === 'none' && (weaponId === 'igla' || weaponId === 'aa' || weaponId === 'qw2' || weaponId === 'starstreak'),
            style: weaponId === 'smoke' ? 'smoke' : style || (vId !== 'none' ? vSpec.explosionStyle || 'standard' : 'standard'),
            source: isVehicleBlast
              ? Boolean(isSecondary)
                ? vId === 'su30'
                  ? `${vSpec.name} Gravity Bomb`
                  : `${vSpec.name} Missile`
                : vSpec.name
              : WEAPONS[weaponId]?.name || 'Explosion',
          });
        }}
        onPlaceMine={(x, z) => {
          if (sendWs({ type: 'place_mine', x, z })) return;
          const placedAt = Date.now();
          const mine: NetworkMine = {
            id: crypto.randomUUID(),
            ownerId: localPlayerRef.current?.id || 'local',
            x,
            y: groundHeightAt(x, z) + 0.08,
            z,
            placedAt,
          };
          recentlyPlacedMinesRef.current.set(mine.id, mine);
          minesRef.current = [...minesRef.current, mine];
          queueArenaEvent('mine_placed', { ...mine });
        }}
        onDetonateMine={(mineId, x, y, z, destroyedByWeapon) => {
          if (wsConnectedRef.current) {
            sendWs({ type: destroyedByWeapon ? 'destroy_mine' : 'detonate_mine', mineId });
            return;
          }
          const triggerMineRecursive = (targetId: string, depth: number) => {
            if (depth > 3) return;
            const found = minesRef.current.find((m) => m.id === targetId);
            if (!found) return;
            recentlyDestroyedMinesRef.current.set(found.id, Date.now());
            recentlyPlacedMinesRef.current.delete(found.id);
            minesRef.current = minesRef.current.filter((m) => m.id !== found.id);

            const mx = found.x;
            const my = found.y || y;
            const mz = found.z;
            soundEngine.playExplosion(1.0);
            netEventsRef.current.push({
              kind: 'explosion',
              x: mx,
              y: my + 0.35,
              z: mz,
              radius: MINE_BLAST_RADIUS,
              style: 'standard',
            });
            queueArenaEvent('mine_destroyed', { id: found.id });
            queueArenaEvent('explosion', {
              attackerId: destroyedByWeapon ? localPlayerRef.current?.id || found.ownerId : found.ownerId,
              x: mx,
              y: my + 0.35,
              z: mz,
              radius: MINE_BLAST_RADIUS,
              damage: WEAPONS.mine.damage,
              style: 'standard',
              source: 'Proximity Mine',
            });

            const me = localPlayerRef.current;
            if (me && me.alive) {
              const dist = Math.hypot(me.x - mx, me.y - my, me.z - mz);
              if (dist <= MINE_BLAST_RADIUS) {
                const falloff = computeBlastFalloff(dist, MINE_BLAST_RADIUS);
                const dmg = Math.round(computeWeaponDamage('mine', me.vehicleId, 0) * falloff);
                applyLocalDamageRef.current?.(dmg, 'Proximity Mine', found.ownerId);
              }
            }
            if (me && me.inRobotDog) {
              const ownDog = companionsRef.current.find((c) => c.ownerId === me.id);
              if (ownDog) {
                const dDist = Math.hypot(ownDog.x - mx, ownDog.y - my, ownDog.z - mz);
                if (dDist <= MINE_BLAST_RADIUS) {
                  ownDog.hp = Math.max(
                    0,
                    ownDog.hp - Math.round(WEAPONS.mine.damage * computeBlastFalloff(dDist, MINE_BLAST_RADIUS))
                  );
                  if (ownDog.hp <= 0) {
                    me.inRobotDog = false;
                    companionsRef.current = companionsRef.current.filter((c) => c.ownerId !== me.id);
                    netEventsRef.current.push({ kind: 'dog_ended', reason: 'destroyed' });
                    showToast('PLA Robot Dog Destroyed by Mine!');
                  }
                }
              }
            }

            const nearby = minesRef.current.filter(
              (other) => Math.hypot(other.x - mx, other.y - my, other.z - mz) <= MINE_BLAST_RADIUS
            );
            for (const nm of nearby) {
              triggerMineRecursive(nm.id, depth + 1);
            }
          };

          triggerMineRecursive(mineId, 1);
        }}
        onCastEvilEyes={(ox, oy, oz, dx, dy, dz) => {
          if (sendWs({ type: 'cast_evil_eyes', ox, oy, oz, dx, dy, dz })) return;
          queueArenaEvent('evil_eyes_cast', {
            ox,
            oy,
            oz,
            dx,
            dy,
            dz,
            casterGender: localPlayerRef.current?.gender || profile.gender,
          });
        }}
        onSendEvilEyesHit={(targetId) => {
          if (sendWs({ type: 'evil_eyes_hit', targetId })) return;
          queueArenaEvent('player_frozen', { targetId });
        }}
        onCallUsaAirstrike={(tx, tz) => {
          if (sendWs({ type: 'usa_airstrike', tx, tz })) return;
          const me = localPlayerRef.current;
          const ty = groundHeightAt(tx, tz);
          const approachYaw = Math.atan2(tx - (me?.x || 0), tz - (me?.z || 0));
          const callerId = me?.id || localPlayerIdRef.current || 'local';
          netEventsRef.current.push({
            kind: 'f35_airstrike',
            callerId,
            tx,
            ty,
            tz,
            approachYaw,
          });
          queueArenaEvent('f35_airstrike', { tx, ty, tz, approachYaw });
          showToast('F-35 Lightning II Inbound on Target!');
          setTimeout(() => {
            netEventsRef.current.push({
              kind: 'explosion',
              x: tx,
              y: ty + 0.6,
              z: tz,
              radius: USA_F35_STRIKE_RADIUS,
              style: 'standard',
            });
            queueArenaEvent('explosion', {
              attackerId: callerId,
              x: tx,
              y: ty + 0.6,
              z: tz,
              radius: USA_F35_STRIKE_RADIUS,
              damage: USA_F35_STRIKE_DAMAGE,
              style: 'standard',
              source: 'USA F-35 Strike',
            });
          }, 650);
        }}
        onCallRussiaCruiseMissile={(tx, tz) => {
          if (sendWs({ type: 'russia_cruise_missile', tx, tz })) return;
          const ty = groundHeightAt(tx, tz);
          const callerId = localPlayerRef.current?.id || localPlayerIdRef.current || 'local';
          netEventsRef.current.push({
            kind: 'cruise_missile_strike',
            callerId,
            tx,
            ty,
            tz,
          });
          queueArenaEvent('cruise_missile_strike', { tx, ty, tz });
          showToast('Kalibr Cruise Missile Inbound!');
          setTimeout(() => {
            netEventsRef.current.push({
              kind: 'explosion',
              x: tx,
              y: ty + 0.8,
              z: tz,
              radius: RUSSIA_CRUISE_RADIUS,
              style: 'standard',
            });
            queueArenaEvent('explosion', {
              attackerId: callerId,
              x: tx,
              y: ty + 0.8,
              z: tz,
              radius: RUSSIA_CRUISE_RADIUS,
              damage: RUSSIA_CRUISE_DAMAGE,
              style: 'standard',
              source: 'Kalibr Cruise Missile',
            });
          }, 1550);
        }}
        onSummonChinaDog={() => {
          if (sendWs({ type: 'china_summon_dog' })) return;
          const me = localPlayerRef.current;
          if (!me) return;
          me.inRobotDog = true;
          me.crouched = true;
          const dog = createLocalCompanion(me);
          companionsRef.current = [...companionsRef.current.filter((c) => c.ownerId !== me.id), dog];
          showToast('PLA 3D Robot Dog Deployed — Control in 3rd Person!');
        }}
        onMoveChinaDog={(x, y, z, yaw, pitch, moving) => {
          if (sendWs({ type: 'dog_move', x, y, z, yaw, pitch, moving })) return;
          const me = localPlayerRef.current;
          if (!me) return;
          const dog = companionsRef.current.find((c) => c.ownerId === me.id);
          if (dog) {
            dog.x = x;
            dog.y = y;
            dog.z = z;
            dog.yaw = yaw;
            dog.pitch = pitch;
            dog.moving = moving;
          }
        }}
        onFireChinaDog={(payload) => {
          if (sendWs({ type: 'dog_fire', ...payload })) return;
          queueArenaEvent('fire', {
            weaponId: 'qbz191',
            vehicleId: 'none',
            ammoVisualStyle: 'rifle',
            fromDog: true,
            isSecondary: false,
            ...payload,
          });
        }}
        onEndChinaDog={() => {
          if (sendWs({ type: 'dog_end' })) return;
          const me = localPlayerRef.current;
          if (me) {
            me.inRobotDog = false;
            companionsRef.current = companionsRef.current.filter((c) => c.ownerId !== me.id);
          }
          showToast('PLA Robot Dog Recalled!');
        }}
        onLaunchUkFpv={() => {
          if (sendWs({ type: 'uk_launch_fpv' })) return;
          if (localPlayerRef.current) {
            localPlayerRef.current.inFpvDrone = true;
            localPlayerRef.current.crouched = true;
          }
          showToast('FPV Kamikaze Link Active — Body Hidden!');
        }}
        onMoveUkFpv={(x, y, z, yaw, pitch) => {
          sendWs({ type: 'uk_fpv_move', x, y, z, yaw, pitch });
        }}
        onDetonateUkFpv={(x, y, z, aborted) => {
          if (sendWs({ type: 'uk_fpv_detonate', x, y, z, aborted })) return;
          if (localPlayerRef.current) {
            localPlayerRef.current.inFpvDrone = false;
          }
          if (!aborted) {
            const ty = Math.max(groundHeightAt(x, z) + 0.4, y);
            queueArenaEvent('explosion', {
              attackerId: localPlayerRef.current?.id || 'local',
              x,
              y: ty,
              z,
              radius: 13,
              damage: 240,
              style: 'standard',
              source: 'UK FPV Kamikaze',
            });
            showToast('FPV Kamikaze Detonated — Control Returned!');
          } else {
            showToast('FPV Kamikaze Aborted — Control Returned!');
          }
        }}
        onCollectSupply={(pickupId) => {
          if (sendWs({ type: 'collect_supply', pickupId })) return;
          const me = localPlayerRef.current;
          const pickup = pickupsRef.current.find((p) => p.id === pickupId);
          if (!me || !pickup) return;
          const res = applyLocalSupplyPickup(pickup, me, Date.now(), wwiiiStateRef.current.active);
          if (!res.collected) return;
          netEventsRef.current.push({
            kind: 'supply_collected',
            supplyType: pickup.type,
            refillAll: res.refillAll,
          });
          soundEngine.playPickup();
          if (pickup.type === 'armor') {
            showToast('Tactical Armor Restored (+100)!');
          } else if (pickup.type === 'ammo') {
            showToast('Ammo Crate: Full Bullets & Rockets Refilled!');
          } else {
            showToast('Medkit Package: Health Restored!');
          }
        }}
        onPauseRequest={() => setPhase('paused')}
        wwiiiState={wwiiiState}
        onSendVehicleRam={(targetPlayerId, speed, alignment) => {
          if (sendWs({ type: 'vehicle_ram', targetPlayerId, speed, alignment })) return;
          queueArenaEvent('vehicle_ram', {
            targetId: targetPlayerId,
            vehicleId: localPlayerRef.current?.vehicleId || profile.vehicleId,
            speed,
            alignment,
          });
        }}
        onLaunchNukeTarget={(tx, tz) => {
          if (sendWs({ type: 'admin_launch_nuke', tx, tz })) return;
          if (!profile.isAdmin || wwiiiStateRef.current.active || wwiiiStateRef.current.launching) return;
          const me = localPlayerRef.current;
          const launchAt = Date.now();
          const impactAt = launchAt + WWIII_NUKE_FLIGHT_MS;
          const originX = me?.x ?? 0;
          const originY = me?.y ?? groundHeightAt(0, 14);
          const originZ = me?.z ?? 14;
          const impactY = groundHeightAt(tx, tz);
          const launcherId = me?.id || localPlayerIdRef.current || 'admin';
          const launchState: WwiiiState = {
            active: false,
            launching: true,
            launcherId,
            originX,
            originY,
            originZ,
            impactX: tx,
            impactY,
            impactZ: tz,
            launchAt,
            impactAt,
            detonatedAt: 0,
            gameoverReason: null,
          };
          syncWwiiiState(launchState);
          netEventsRef.current.push({
            kind: 'nuclear_launched',
            launcherId,
            originX,
            originY,
            originZ,
            impactX: tx,
            impactY,
            impactZ: tz,
            launchAt,
            impactAt,
          });
          queueArenaEvent('nuclear_launched', { ...launchState });
          showToast('RS-24 NUCLEAR ICBM LAUNCHED — WATCHING IN 3RD PERSON!');
          if (nukeLaunchTimerRef.current) window.clearTimeout(nukeLaunchTimerRef.current);
          nukeLaunchTimerRef.current = window.setTimeout(() => {
            nukeLaunchTimerRef.current = null;
            const detAt = Date.now();
            const activeState: WwiiiState = {
              ...launchState,
              launching: false,
              active: true,
              detonatedAt: detAt,
            };
            syncWwiiiState(activeState);
            setActiveBlackbox(null);
            netEventsRef.current.push({
              kind: 'nuclear_detonated',
              impactX: tx,
              impactY,
              impactZ: tz,
              detonatedAt: detAt,
            });
            queueArenaEvent('nuclear_detonated', { ...activeState });
            showToast('WWIII FALLOUT ACTIVE — RADIATION (-1 SCORE/S) · MISSION DISMISSED!');

            const curMe = localPlayerRef.current;
            if (curMe && curMe.alive) {
              const dist = Math.hypot(curMe.x - tx, curMe.z - tz);
              const hit = applyWwiiiNuclearHit(curMe.hp, curMe.armor || 0, dist);
              if (hit.killedImmediately) {
                applyLocalDamageRef.current?.(99999, 'RS-24 Nuclear Blast', launcherId);
              } else {
                curMe.hp = hit.nextHp;
                soundEngine.playHurt();
              }
            }
            if (radiationTimerRef.current) window.clearInterval(radiationTimerRef.current);
            radiationTimerRef.current = window.setInterval(() => {
              if (wsConnectedRef.current || !wwiiiStateRef.current.active) return;
              const pl = localPlayerRef.current;
              if (!pl) return;
              if (pl.alive) {
                const tick = stepWwiiiRadiationTick(pl.hp, pl.score, pl.alive);
                pl.hp = tick.nextHp;
                pl.score = tick.nextScore;
                setScore(pl.score);
                soundEngine.playGeigerRadiationTick();
                if (tick.diedFromRadiation) {
                  pl.alive = false;
                  setRespawning(true);
                  setRespawnAtMs(0);
                  setRespawnRemainingSec(0);
                  setRespawnMessage('WWIII Radiation Sickness — Respawn Disabled');
                  showToast('Eliminated by WWIII Radiation');
                }
              }
              const anyAlive = remotePlayersRef.current.some((other) =>
                other.id === pl.id ? pl.alive : other.alive
              );
              if (!anyAlive && !pl.alive) {
                if (radiationTimerRef.current) {
                  window.clearInterval(radiationTimerRef.current);
                  radiationTimerRef.current = null;
                }
                document.exitPointerLock?.();
                setGameoverReason('wwiii');
                setWinnerInfo({
                  winnerName: pl.name || 'Admin',
                  country: 'russia',
                  score: scoreRef.current,
                  kills: killsRef.current,
                });
                setPhase('gameover');
                document.body.dataset.state = 'gameover';
              }
            }, WWIII_RADIATION_INTERVAL_MS);
          }, WWIII_NUKE_FLIGHT_MS);
        }}
      />

      {phase === 'title' && (
        <TitleScreen
          profile={profile}
          onChangeProfile={updateProfile}
          onDeploy={() => connectAndDeploy()}
          highScores={highScores}
          muted={muted}
          onToggleMute={handleToggleMute}
          onResetHighScores={handleResetHighScores}
          sessionInfo={sessionInfo}
          acceptedRules={acceptedRules}
          onChangeAcceptedRules={(val) => {
            setAcceptedRules(val);
            setDeployError('');
          }}
          deployError={deployError}
          deploying={deploying}
          onAdminStartSession={() => handleAdminSessionAction('start')}
          onAdminEndSession={() => handleAdminSessionAction('end')}
        />
      )}

      {phase === 'playing' && (
        <GameHud
          hud={hud}
          pingMs={pingMs}
          players={remotePlayersRef.current}
          cardsCollected={cardsCollected}
          score={score}
          kills={kills}
          killFeed={killFeed}
          muted={muted}
          onToggleMute={handleToggleMute}
          onPause={() => {
            document.exitPointerLock?.();
            setPhase('paused');
          }}
          onSelectWeapon={setLocalWeaponId}
          touchInputRef={touchInputRef}
          respawning={respawning}
          respawnRemainingSec={respawnRemainingSec}
          respawnMessage={respawnMessage}
          wwiiiState={wwiiiState}
        />
      )}

      {activeBlackbox && phase === 'playing' && !wwiiiState.active && (
        <BlackboxModal
          box={activeBlackbox}
          alreadyCollected={cardsCollected.includes(activeBlackbox.id)}
          onSubmitKey={handleSubmitBlackboxKey}
          onClose={() => setActiveBlackbox(null)}
        />
      )}

      {phase === 'paused' && (
        <PauseModal
          isAdmin={profile.isAdmin}
          adminAlias={profile.displayName}
          adminVehicle={profile.vehicleId}
          onAdminReconfigure={(alias, vid) => {
            const normVid = normalizeVehicleId(vid);
            const next = { ...profile, displayName: alias, vehicleId: normVid };
            updateProfile(next);
            if (!sendWs({ type: 'admin_reconfigure', name: alias, vehicleId: normVid })) {
              if (localPlayerRef.current) {
                const effVid = profile.isAdmin ? normVid : 'none';
                const vSpec = VEHICLES[effVid] || VEHICLES.none;
                localPlayerRef.current.name = alias;
                localPlayerRef.current.vehicleId = effVid;
                localPlayerRef.current.maxHp = vSpec.maxHp;
                localPlayerRef.current.hp = vSpec.maxHp;
                localPlayerRef.current.turretYaw = 0;
              }
            }
            setPhase('playing');
          }}
          onResetHighScores={handleResetHighScores}
          onAdminStartSession={() => handleAdminSessionAction('start')}
          onAdminEndSession={() => handleAdminSessionAction('end')}
          onResume={() => setPhase('playing')}
          onReturnTitle={() => {
            wsRef.current?.close();
            wsRef.current = null;
            wsConnectedRef.current = false;
            resetClientMatchToZero('title');
            refreshSessionStatus();
          }}
        />
      )}

      {phase === 'gameover' && winnerInfo && (
        <VictoryModal
          winnerName={winnerInfo.winnerName}
          winnerCountry={winnerInfo.country}
          score={score}
          kills={kills}
          cardsCollected={cardsCollected.length}
          highScores={highScores}
          gameoverReason={gameoverReason}
          onPlayAgain={() => {
            if (!sendWs({ type: 'reset_match' })) {
              queueArenaEvent('match_reset', {});
              connectAndDeploy();
            }
          }}
          onReturnTitle={() => {
            wsRef.current?.close();
            wsRef.current = null;
            wsConnectedRef.current = false;
            resetClientMatchToZero('title');
            refreshSessionStatus();
          }}
        />
      )}

      {bannerMessage && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-40 pointer-events-none bg-[#0d1117]/95 border border-amber-500/70 px-4 py-2 rounded text-xs font-semibold text-amber-300 shadow-lg">
          {bannerMessage}
        </div>
      )}
    </div>
  );
}
