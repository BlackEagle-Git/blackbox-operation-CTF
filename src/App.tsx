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
  ARMOR_MAX,
  getDefaultWeaponForCountry,
  getWeaponInitialAmmo,
  getWeaponInitialReserve,
  WEAPONS,
} from './game/rules.ts';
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

  const connectAndDeploy = useCallback(
    (overrideProfile?: PlayerProfile) => {
      const p = overrideProfile || profile;
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setWinnerInfo(null);
      setActiveBlackbox(null);
      setRespawning(false);
      setPhase('playing');
      document.body.dataset.state = 'playing';

      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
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

      ws.onmessage = (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }

        if (msg.type === 'joined') {
          const joinedPlayer = msg.player as NetworkPlayer;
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

  const sendWs = useCallback((obj: unknown) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(obj));
    }
  }, []);

  const handleSubmitBlackboxKey = useCallback(
    (boxId: number, key: string) => {
      return new Promise<{ ok: boolean; error?: string }>((resolve) => {
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
          resolve({ ok: false, error: 'Not connected to match server.' });
          return;
        }
        blackboxResolverRef.current = resolve;
        wsRef.current.send(JSON.stringify({ type: 'unlock_blackbox', boxId, key }));
      });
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
        onInteractWhitebox={() => sendWs({ type: 'unlock_whitebox' })}
        onSendMove={(x, y, z, yaw, pitch, weaponId, crouched, isLoud) =>
          sendWs({ type: 'move', x, y, z, yaw, pitch, weaponId, crouched, isLoud })
        }
        onSendFire={(payload) => sendWs({ type: 'fire', ...payload })}
        onSendFireHit={(weaponId, hitPlayerId, isSecondary, hitCompanionId) =>
          sendWs({
            type: 'fire_hit',
            weaponId,
            hitPlayerId,
            hitCompanionId,
            isSecondary: Boolean(isSecondary),
          })
        }
        onSendExplosion={(x, y, z, radius, weaponId, isSecondary) =>
          sendWs({
            type: 'explosion_hit',
            x,
            y,
            z,
            radius,
            weaponId,
            isSecondary: Boolean(isSecondary),
          })
        }
        onPlaceMine={(x, z) => sendWs({ type: 'place_mine', x, z })}
        onCastEvilEyes={(ox, oy, oz, dx, dy, dz) =>
          sendWs({ type: 'cast_evil_eyes', ox, oy, oz, dx, dy, dz })
        }
        onSendEvilEyesHit={(targetId) => sendWs({ type: 'evil_eyes_hit', targetId })}
        onCallUsaAirstrike={(tx, tz) => sendWs({ type: 'usa_airstrike', tx, tz })}
        onCallRussiaCruiseMissile={(tx, tz) => sendWs({ type: 'russia_cruise_missile', tx, tz })}
        onSummonChinaFighter={() => sendWs({ type: 'china_summon_fighter' })}
        onLaunchUkFpv={() => sendWs({ type: 'uk_launch_fpv' })}
        onMoveUkFpv={(x, y, z, yaw, pitch) => sendWs({ type: 'uk_fpv_move', x, y, z, yaw, pitch })}
        onDetonateUkFpv={(x, y, z, aborted) => sendWs({ type: 'uk_fpv_detonate', x, y, z, aborted })}
        onCollectSupply={(pickupId) => sendWs({ type: 'collect_supply', pickupId })}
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
            sendWs({ type: 'admin_reconfigure', name: alias, vehicleId: vid });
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
          onPlayAgain={() => sendWs({ type: 'reset_match' })}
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
