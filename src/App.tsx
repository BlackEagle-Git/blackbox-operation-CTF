import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleAuthProvider } from './lib/firebase.ts';
import { GameCanvas } from './components/GameCanvas.tsx';
import type { HudLiveSnapshot, RemoteVisualEvent, TouchInputState } from './components/GameCanvas.tsx';
import { TitleScreen } from './components/TitleScreen.tsx';
import { GameHud } from './components/GameHud.tsx';
import { BlackboxModal } from './components/BlackboxModal.tsx';
import { PauseModal, VictoryModal } from './components/StatusModals.tsx';
import {
  abbreviatePlayerName,
  applyArmorDamageSplit,
  ARMOR_MAX,
  canUnlockWhitebox,
  computeWeaponDamage,
  EVIL_EYES_FREEZE_MS,
  getDefaultWeaponForCountry,
  getWeaponInitialAmmo,
  getWeaponInitialReserve,
  RUSSIA_CRUISE_DAMAGE,
  RUSSIA_CRUISE_RADIUS,
  USA_F35_STRIKE_DAMAGE,
  USA_F35_STRIKE_RADIUS,
  VEHICLES,
  WEAPONS,
} from './game/rules.ts';
import {
  applyLocalSupplyPickup,
  createInitialArenaPickups,
  createLocalCompanion,
  createLocalOperativePlayer,
  pickInitialSpawn,
  respawnDueArenaPickups,
  stepLocalCompanion,
} from './game/serverlessArena.ts';
import { groundHeightAt } from './game/worldLayout.ts';
import { soundEngine } from './game/audio.ts';
import type {
  BlackboxChallengePublic,
  GamePhase,
  HighScoreEntry,
  KillFeedItem,
  NetworkCompanion,
  NetworkFpvDrone,
  NetworkMine,
  NetworkPickup,
  NetworkPlayer,
  PlayerProfile,
  VehicleId,
  WeaponId,
} from './game/types.ts';

const PROFILE_STORAGE_KEY = 'blackbox_player_profile';
const LOCAL_SCORES_KEY = 'blackbox_local_scores';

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
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const authTokenRef = useRef<string | null>(null);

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
  const [killFeed, setKillFeed] = useState<KillFeedItem[]>([]);
  const [activeBlackbox, setActiveBlackbox] = useState<BlackboxChallengePublic | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [winnerInfo, setWinnerInfo] = useState<{
    winnerName: string;
    country: string;
    score: number;
    kills: number;
  } | null>(null);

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
      companionMaxHp: 0,
      companionSec: 0,
    };
  });

  const wsRef = useRef<WebSocket | null>(null);
  const wsConnectedRef = useRef<boolean>(false);
  const localPlayerRef = useRef<NetworkPlayer | null>(null);
  const pendingArenaEventsRef = useRef<
    Array<{ id: string; kind: string; senderId: string; payload: Record<string, unknown> }>
  >([]);
  const seenArenaEventIdsRef = useRef<Set<string>>(new Set());
  const lastArenaSyncAtRef = useRef<number>(Date.now());
  const lastCampfireHealRef = useRef<number>(0);
  const lastCompanionStepRef = useRef<number>(Date.now());
  const remotePlayersRef = useRef<NetworkPlayer[]>([]);
  const minesRef = useRef<NetworkMine[]>([]);
  const pickupsRef = useRef<NetworkPickup[]>([]);
  const companionsRef = useRef<NetworkCompanion[]>([]);
  const fpvDronesRef = useRef<NetworkFpvDrone[]>([]);
  const netEventsRef = useRef<RemoteVisualEvent[]>([]);
  const pendingSpawnRef = useRef<{ x: number; y: number; z: number; yaw: number; isRespawn?: boolean } | null>(null);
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

  // Persist non-sensitive operative profile in browser cache
  const updateProfile = useCallback((next: PlayerProfile) => {
    setProfile(next);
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
  }, [profile.country]);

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

  // Firebase Auth listener (stores token in memory only)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setAuthEmail(user.email || 'Authenticated Operative');
        try {
          const token = await user.getIdToken();
          authTokenRef.current = token;
          const res = await fetch('/api/user/profile', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.ok) {
            const data = await res.json();
            if (data.profile?.displayName && !profile.fullName) {
              updateProfile({
                ...profile,
                fullName: data.profile.displayName,
                displayName: data.profile.displayName,
                gender: data.profile.gender === 'female' ? 'female' : 'male',
                country: data.profile.country || 'usa',
              });
            }
          }
        } catch {
          // keep local profile
        }
      } else {
        setAuthEmail(null);
        authTokenRef.current = null;
      }
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

      if (authTokenRef.current) {
        try {
          await fetch('/api/scores', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authTokenRef.current}`,
            },
            body: JSON.stringify(entry),
          });
          refreshHighScores();
        } catch {
          // ignore network error
        }
      }
    },
    [profile, refreshHighScores]
  );

  const queueArenaEvent = useCallback((kind: string, payload: Record<string, unknown>) => {
    const senderId = localPlayerRef.current?.id || localPlayerIdRef.current || 'local';
    const id = crypto.randomUUID();
    seenArenaEventIdsRef.current.add(id);
    if (seenArenaEventIdsRef.current.size > 400) {
      seenArenaEventIdsRef.current.clear();
    }
    pendingArenaEventsRef.current.push({ id, kind, senderId, payload });
  }, []);

  const connectAndDeploy = useCallback(
    (overrideProfile?: PlayerProfile) => {
      const p = overrideProfile || profile;
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setWinnerInfo(null);
      setActiveBlackbox(null);
      setRespawning(false);
      setScore(0);
      setKills(0);
      setCardsCollected([]);
      setPhase('playing');
      document.body.dataset.state = 'playing';

      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      wsConnectedRef.current = false;

      // Immediately initialize local operative & random ground supply drops so serverless deployments (Vercel)
      // work with zero delay while WebSocket connects if available.
      const fallbackId = `op_${crypto.randomUUID()}`;
      const localOp = createLocalOperativePlayer({
        id: fallbackId,
        name: p.isAdmin ? p.displayName : p.fullName,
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
            })
          );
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

        if (msg.type === 'joined') {
          const joinedPlayer = msg.player as NetworkPlayer;
          localPlayerRef.current = joinedPlayer;
          setLocalPlayerId(joinedPlayer.id);
          setLocalWeaponId(joinedPlayer.weaponId || getDefaultWeaponForCountry(joinedPlayer.country));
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
          };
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

          const me = players.find((pl) => pl.id === localPlayerIdRef.current);
          if (me) {
            setScore(me.score);
            setKills(me.kills);
            setCardsCollected(me.cardsCollected);
            setRespawning(!me.alive);
          }
          return;
        }

        if (msg.type === 'damaged') {
          soundEngine.playHurt();
          return;
        }

        if (msg.type === 'player_fired') {
          if (msg.playerId !== localPlayerIdRef.current) {
            netEventsRef.current.push({
              kind: 'fire',
              playerId: String(msg.playerId || ''),
              weaponId: (msg.weaponId as WeaponId) || 'ak47',
              vehicleId: (msg.vehicleId as VehicleId) || 'none',
              isSecondary: Boolean(msg.isSecondary),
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

        if (msg.type === 'explosion') {
          netEventsRef.current.push({
            kind: 'explosion',
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            z: Number(msg.z) || 0,
            radius: Number(msg.radius) || 6,
          });
          return;
        }

        if (msg.type === 'evil_eyes_cast') {
          if (msg.casterId !== localPlayerIdRef.current) {
            netEventsRef.current.push({
              kind: 'evil_eyes_cast',
              casterId: String(msg.casterId || ''),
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

        if (msg.type === 'companion_summoned') {
          netEventsRef.current.push({
            kind: 'companion_summoned',
            ownerId: String(msg.ownerId || ''),
          });
          if (msg.ownerId === localPlayerIdRef.current) {
            showToast('PLA Humanoid Fighter Deployed!');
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

        if (msg.type === 'healed') {
          soundEngine.playPickup();
          showToast(`Restored health (${msg.source})`);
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
            showToast('Bullet & Mine Crate: Full Ammo Refilled!');
          } else {
            showToast('Medkit Package: Health Restored!');
          }
          return;
        }

        if (msg.type === 'respawn') {
          setRespawning(false);
          pendingSpawnRef.current = {
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            z: Number(msg.z) || 14,
            yaw: Number(msg.yaw) || 0,
            isRespawn: true,
          };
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
          setWinnerInfo(null);
          setCardsCollected([]);
          setScore(0);
          setKills(0);
          setRespawning(false);
          pendingSpawnRef.current = {
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            z: Number(msg.z) || 14,
            yaw: Number(msg.yaw) || 0,
          };
          setPhase('playing');
          document.body.dataset.state = 'playing';
        }
        };
      } catch {
        wsConnectedRef.current = false;
      }
    },
    [profile, saveScoreRecord, showToast]
  );

  const localPlayerIdRef = useRef<string | null>(null);
  localPlayerIdRef.current = localPlayerId;
  const scoreRef = useRef(0);
  scoreRef.current = score;
  const killsRef = useRef(0);
  killsRef.current = kills;
  const cardsRef = useRef<number[]>([]);
  cardsRef.current = cardsCollected;

  // ?autostart=1 support
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      connectAndDeploy();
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

  // HTTP-based Supabase arena multiplayer sync whenever WebSocket is unavailable (e.g. Vercel serverless)
  useEffect(() => {
    if (phase !== 'playing') return;
    let cancelled = false;
    let inFlight = false;

    const applyLocalDamage = (rawDmg: number, sourceLabel: string) => {
      const me = localPlayerRef.current;
      if (!me || !me.alive) return;
      const split = applyArmorDamageSplit(me.hp, me.armor ?? 0, rawDmg, me.vehicleId !== 'none');
      me.armor = split.nextArmor;
      me.hp = split.nextHp;
      soundEngine.playHurt();
      if (me.hp <= 0) {
        me.alive = false;
        setRespawning(true);
        showToast(`Eliminated by ${sourceLabel}`);
        setTimeout(() => {
          const cur = localPlayerRef.current;
          if (!cur || wsConnectedRef.current) return;
          const sp = pickInitialSpawn(cur.vehicleId);
          const vSpec = VEHICLES[cur.vehicleId] || VEHICLES.none;
          cur.alive = true;
          cur.hp = vSpec.maxHp;
          cur.armor = 0;
          cur.x = sp.x;
          cur.y = sp.y;
          cur.z = sp.z;
          cur.yaw = sp.yaw;
          setRespawning(false);
          pendingSpawnRef.current = { ...sp, isRespawn: true };
        }, 2800);
      }
    };

    const timer = window.setInterval(async () => {
      if (cancelled || inFlight || wsConnectedRef.current) return;
      const me = localPlayerRef.current;
      if (!me) return;
      inFlight = true;
      try {
        const eventsOut = pendingArenaEventsRef.current.splice(0, 20);
        const res = await fetch('/api/arena', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            player: me,
            since: lastArenaSyncAtRef.current,
            events: eventsOut,
          }),
        });
        if (!res.ok || cancelled || wsConnectedRef.current) return;
        const data = (await res.json()) as {
          serverTime?: number;
          players?: NetworkPlayer[];
          events?: Array<{ id: string; kind: string; senderId: string; payload: Record<string, unknown> }>;
        };
        if (typeof data.serverTime === 'number') {
          lastArenaSyncAtRef.current = data.serverTime;
        }
        if (Array.isArray(data.players)) {
          const others = data.players.filter((pl) => pl && pl.id !== me.id);
          remotePlayersRef.current = [me, ...others];
        }
        if (Array.isArray(data.events)) {
          for (const ev of data.events) {
            if (!ev || seenArenaEventIdsRef.current.has(ev.id)) continue;
            seenArenaEventIdsRef.current.add(ev.id);
            if (ev.senderId === me.id) continue;
            const p = ev.payload || {};
            if (ev.kind === 'fire') {
              netEventsRef.current.push({
                kind: 'fire',
                playerId: ev.senderId,
                weaponId: (p.weaponId as WeaponId) || 'ak47',
                vehicleId: (p.vehicleId as VehicleId) || 'none',
                isSecondary: Boolean(p.isSecondary),
                ox: Number(p.ox) || 0,
                oy: Number(p.oy) || 0,
                oz: Number(p.oz) || 0,
                dx: Number(p.dx) || 0,
                dy: Number(p.dy) || 0,
                dz: Number(p.dz) || -1,
              });
            } else if (ev.kind === 'explosion') {
              const ex = Number(p.x) || 0;
              const ey = Number(p.y) || 0;
              const ez = Number(p.z) || 0;
              const er = Number(p.radius) || 6;
              netEventsRef.current.push({ kind: 'explosion', x: ex, y: ey, z: ez, radius: er });
              const dist = Math.hypot(me.x - ex, me.y - ey, me.z - ez);
              if (dist <= er && Number(p.damage) > 0) {
                const falloff = Math.max(0.25, 1 - dist / Math.max(1, er));
                applyLocalDamage(Math.round(Number(p.damage) * falloff), String(p.source || 'Explosion'));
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
            } else if (ev.kind === 'fire_hit' && p.targetId === me.id) {
              const wId = (p.weaponId as WeaponId) || 'ak47';
              const dmg = computeWeaponDamage(wId, me.vehicleId, 30);
              applyLocalDamage(dmg, WEAPONS[wId]?.name || 'Hostile Fire');
            } else if (ev.kind === 'mine_placed') {
              minesRef.current = [
                ...minesRef.current.slice(-24),
                {
                  id: String(p.id || ev.id),
                  ownerId: ev.senderId,
                  x: Number(p.x) || 0,
                  y: Number(p.y) || 0,
                  z: Number(p.z) || 0,
                },
              ];
            }
          }
        }
      } catch {
        // Ignore intermittent HTTP sync errors; local gameplay keeps running
      } finally {
        inFlight = false;
      }
    }, 450);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [phase, showToast]);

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

  const handleSignInGoogle = async () => {
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch {
      showToast('Google Sign-In was cancelled or blocked.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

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
        localPlayerId={localPlayerId}
        localVehicleId={profile.isAdmin ? profile.vehicleId : 'none'}
        localWeaponId={localWeaponId}
        localCountry={profile.country}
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
        onInteractBlackbox={(box) => setActiveBlackbox(box)}
        onInteractWhitebox={() => {
          if (sendWs({ type: 'unlock_whitebox' })) return;
          if (!canUnlockWhitebox(cardsRef.current)) {
            showToast(`Collect all 20 Blackbox secret cards first! (${cardsRef.current.length}/20)`);
            return;
          }
          const me = localPlayerRef.current;
          const mw = {
            winnerId: me?.id || localPlayerIdRef.current || 'local',
            winnerName: me?.name || (profile.isAdmin ? profile.displayName || 'Classified Unit' : abbreviatePlayerName(profile.fullName, false)),
            country: profile.country,
            score: scoreRef.current + 1000,
            kills: killsRef.current,
          };
          setScore(mw.score);
          document.exitPointerLock?.();
          soundEngine.playVictoryFanfare();
          setWinnerInfo(mw);
          setPhase('gameover');
          document.body.dataset.state = 'gameover';
          saveScoreRecord(mw.score, mw.kills, cardsRef.current.length, true);
        }}
        onSendMove={(x, y, z, yaw, pitch, weaponId, crouched, isLoud) => {
          if (sendWs({ type: 'move', x, y, z, yaw, pitch, weaponId, crouched, isLoud })) return;
          const me = localPlayerRef.current;
          if (!me) return;
          const now = Date.now();
          me.x = x;
          me.y = y;
          me.z = z;
          me.yaw = yaw;
          me.pitch = pitch;
          me.weaponId = weaponId;
          me.crouched = crouched;
          me.isLoud = isLoud;
          if (me.frozenUntil && now >= me.frozenUntil) {
            me.frozenUntil = undefined;
          }

          // Local Campfire healing & supply respawn & PLA Humanoid escort stepping
          respawnDueArenaPickups(pickupsRef.current, now);
          if (me.alive && me.hp < me.maxHp && now - lastCampfireHealRef.current >= 1000) {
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

          const stepDt = Math.min(0.15, Math.max(0.016, (now - lastCompanionStepRef.current) / 1000));
          lastCompanionStepRef.current = now;
          companionsRef.current = companionsRef.current.filter(
            (c) => c.hp > 0 && now < c.expiresAt
          );
          for (const comp of companionsRef.current) {
            if (comp.ownerId === me.id) {
              stepLocalCompanion(comp, me, remotePlayersRef.current, stepDt);
            }
          }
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
        onSendFireHit={(weaponId, hitPlayerId, isSecondary, hitCompanionId) => {
          if (
            sendWs({
              type: 'fire_hit',
              weaponId,
              hitPlayerId,
              hitCompanionId,
              isSecondary: Boolean(isSecondary),
            })
          ) {
            return;
          }
          if (hitPlayerId) {
            queueArenaEvent('fire_hit', {
              targetId: hitPlayerId,
              weaponId,
              vehicleId: localPlayerRef.current?.vehicleId || 'none',
              isSecondary: Boolean(isSecondary),
            });
          }
        }}
        onSendExplosion={(x, y, z, radius, weaponId, isSecondary) => {
          if (
            sendWs({
              type: 'explosion_hit',
              x,
              y,
              z,
              radius,
              weaponId,
              isSecondary: Boolean(isSecondary),
            })
          ) {
            return;
          }
          const dmg = computeWeaponDamage(weaponId, 'none', 8);
          queueArenaEvent('explosion', {
            x,
            y,
            z,
            radius,
            damage: dmg,
            source: WEAPONS[weaponId]?.name || 'Explosion',
          });
        }}
        onPlaceMine={(x, z) => {
          if (sendWs({ type: 'place_mine', x, z })) return;
          const mine: NetworkMine = {
            id: crypto.randomUUID(),
            ownerId: localPlayerRef.current?.id || 'local',
            x,
            y: groundHeightAt(x, z),
            z,
          };
          minesRef.current = [...minesRef.current.slice(-24), mine];
          queueArenaEvent('mine_placed', { ...mine });
        }}
        onCastEvilEyes={(ox, oy, oz, dx, dy, dz) => {
          if (sendWs({ type: 'cast_evil_eyes', ox, oy, oz, dx, dy, dz })) return;
          queueArenaEvent('evil_eyes_cast', { ox, oy, oz, dx, dy, dz });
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
            });
            queueArenaEvent('explosion', {
              x: tx,
              y: ty + 0.6,
              z: tz,
              radius: USA_F35_STRIKE_RADIUS,
              damage: USA_F35_STRIKE_DAMAGE,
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
            });
            queueArenaEvent('explosion', {
              x: tx,
              y: ty + 0.8,
              z: tz,
              radius: RUSSIA_CRUISE_RADIUS,
              damage: RUSSIA_CRUISE_DAMAGE,
              source: 'Kalibr Cruise Missile',
            });
          }, 1550);
        }}
        onSummonChinaFighter={() => {
          if (sendWs({ type: 'china_summon_fighter' })) return;
          const me = localPlayerRef.current;
          if (!me) return;
          const comp = createLocalCompanion(me);
          companionsRef.current = [
            ...companionsRef.current.filter((c) => c.ownerId !== me.id),
            comp,
          ];
          netEventsRef.current.push({ kind: 'companion_summoned', ownerId: me.id });
          showToast('PLA Humanoid Fighter Deployed!');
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
              x,
              y: ty,
              z,
              radius: 13,
              damage: 115,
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
          const res = applyLocalSupplyPickup(pickup, me);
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
            showToast('Bullet & Mine Crate: Full Ammo Refilled!');
          } else {
            showToast('Medkit Package: Health Restored!');
          }
        }}
        onPauseRequest={() => setPhase('paused')}
      />

      {phase === 'title' && (
        <TitleScreen
          profile={profile}
          onChangeProfile={updateProfile}
          onDeploy={() => connectAndDeploy()}
          highScores={highScores}
          authEmail={authEmail}
          onSignInGoogle={handleSignInGoogle}
          onSignOut={handleSignOut}
          muted={muted}
          onToggleMute={handleToggleMute}
          onResetHighScores={handleResetHighScores}
        />
      )}

      {phase === 'playing' && (
        <GameHud
          hud={hud}
          players={remotePlayersRef.current}
          companions={companionsRef.current}
          localPlayerId={localPlayerId}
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
        />
      )}

      {activeBlackbox && phase === 'playing' && (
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
            const next = { ...profile, displayName: alias, vehicleId: vid };
            updateProfile(next);
            if (!sendWs({ type: 'admin_reconfigure', name: alias, vehicleId: vid })) {
              if (localPlayerRef.current) {
                const effVid = profile.isAdmin ? vid : 'none';
                const vSpec = VEHICLES[effVid] || VEHICLES.none;
                localPlayerRef.current.name = alias;
                localPlayerRef.current.vehicleId = effVid;
                localPlayerRef.current.maxHp = vSpec.maxHp;
                localPlayerRef.current.hp = vSpec.maxHp;
              }
            }
            setPhase('playing');
          }}
          onResetHighScores={handleResetHighScores}
          onResume={() => setPhase('playing')}
          onReturnTitle={() => {
            wsRef.current?.close();
            wsRef.current = null;
            setPhase('title');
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
          onPlayAgain={() => {
            if (!sendWs({ type: 'reset_match' })) {
              connectAndDeploy();
            }
          }}
          onReturnTitle={() => {
            wsRef.current?.close();
            wsRef.current = null;
            setPhase('title');
          }}
        />
      )}

      {bannerMessage && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-40 pointer-events-none bg-[#0d1117]/95 border border-amber-500/70 px-4 py-2 rounded text-xs font-semibold text-amber-300 shadow-lg">
          {bannerMessage}
        </div>
      )}
    </div>
  );
}
