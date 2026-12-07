import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bot,
  Crosshair,
  Eye,
  EyeOff,
  Flashlight,
  Pause,
  Plane,
  Radio,
  RotateCcw,
  Satellite,
  Shield,
  Snowflake,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  canVehicleAerialRoll,
  canVehicleDeployFlares,
  canVehicleIndependentTurret,
  formatFpsRate,
  formatPingRate,
  getCompassHeading,
  getCountrySpecialSpec,
  getCountryWeapons,
  getFpsStatusTone,
  getPingStatusTone,
  isBomberVehicle,
  isGrenadeThrowable,
  type TelemetryTone,
  isSniperWeapon,
  VEHICLES,
  WEAPONS,
} from '../game/rules.ts';
import type { HudLiveSnapshot, TouchInputState } from './GameCanvas.tsx';
import type {
  CountryCode,
  KillFeedItem,
  NetworkPlayer,
  WeaponId,
  WwiiiState,
} from '../game/types.ts';

function getToneTextClass(tone: TelemetryTone): string {
  if (tone === 'good') return 'text-emerald-400';
  if (tone === 'warn') return 'text-amber-400';
  if (tone === 'bad') return 'text-rose-400';
  return 'text-slate-300';
}

function formatCooldown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function SpecialIcon({ country, className }: { country: CountryCode; className?: string }) {
  switch (country) {
    case 'usa':
      return <Plane className={className} />;
    case 'russia':
      return <Satellite className={className} />;
    case 'china':
      return <Bot className={className} />;
    case 'uk':
      return <Radio className={className} />;
    case 'algeria':
    default:
      return <Eye className={className} />;
  }
}

interface GameHudProps {
  hud: HudLiveSnapshot;
  pingMs: number | null;
  players: NetworkPlayer[];
  cardsCollected: number[];
  score: number;
  kills: number;
  killFeed: KillFeedItem[];
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onSelectWeapon: (w: WeaponId) => void;
  touchInputRef: React.MutableRefObject<TouchInputState>;
  respawning: boolean;
  respawnRemainingSec: number;
  respawnMessage: string;
  wwiiiState?: WwiiiState;
}

export function GameHud({
  hud,
  pingMs,
  players,
  cardsCollected,
  score,
  kills,
  killFeed,
  muted,
  onToggleMute,
  onPause,
  onSelectWeapon,
  touchInputRef,
  respawning,
  respawnRemainingSec,
  respawnMessage,
  wwiiiState,
}: GameHudProps) {
  const [tacCursor, setTacCursor] = useState<{ x: number; y: number } | null>(null);
  const wwiiiActive = Boolean(wwiiiState?.active);
  const wwiiiLaunching = Boolean(wwiiiState?.launching);

  const hpPct = Math.max(0, Math.min(100, Math.round((hud.hp / Math.max(1, hud.maxHp)) * 100)));
  const countryWeapons = getCountryWeapons(hud.country);
  const specialSpec = getCountrySpecialSpec(hud.country);
  const weaponSpec = WEAPONS[hud.weaponId];
  const vehicleSpec = VEHICLES[hud.vehicleId];
  const showHitmarker = performance.now() - hud.hitmarkerAt < 180;
  const isSniperOpticActive =
    hud.adsZoom && isSniperWeapon(hud.weaponId) && hud.vehicleId === 'none' && hud.tacMode === 'none' && !hud.fpvActive && !hud.dogActive;
  const heading = getCompassHeading(hud.yaw);
  const onFoot = hud.vehicleId === 'none';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 md:p-5">
      {/* WWIII Orange-Red Radiation Perimeter Vignette */}
      {wwiiiActive && (
        <div
          data-testid="wwiii-radiation-vignette"
          className="fixed inset-0 pointer-events-none"
          style={{ boxShadow: 'inset 0 0 120px rgba(234, 88, 12, 0.34)' }}
        />
      )}

      {/* Critical Low HP vignette */}
      {hpPct <= 30 && !respawning && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{ boxShadow: 'inset 0 0 110px rgba(239, 68, 68, 0.55)' }}
        />
      )}

      {/* Incoming ICBM Nuclear Missile Warning */}
      {wwiiiLaunching && (
        <div
          data-testid="wwiii-launch-alert"
          className="fixed top-12 left-1/2 -translate-x-1/2 z-30 pointer-events-none bg-rose-950/95 border-2 border-amber-400 px-5 py-1.5 rounded shadow-xl flex items-center gap-2.5 text-xs sm:text-sm font-display font-bold text-amber-300 tracking-wider animate-pulse whitespace-nowrap"
        >
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>RS-24 NUCLEAR ICBM INBOUND — BRACE FOR DETONATION</span>
        </div>
      )}

      {/* USA & Russia Exclusive Weapon-Mounted Corner Camera Square (Blind-Fire PiP) */}
      {hud.weaponCamActive && !respawning && (
        <div
          data-testid="weapon-corner-cam"
          className="fixed right-4 top-20 sm:top-24 z-20 pointer-events-none flex flex-col items-end gap-1"
        >
          <div className="bg-[#090f18]/90 border border-emerald-400/60 px-2 py-0.5 rounded-t flex items-center gap-2 text-[10px] font-mono-tabular text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span className="font-bold">
              {hud.country === 'russia' ? 'RU' : 'US'} RAIL-CAM ·{' '}
              {hud.peekMode === 'blind_left' ? 'LEFT CORNER' : 'RIGHT CORNER'}
            </span>
          </div>
          <div
            id="weapon-corner-cam-feed"
            data-testid="weapon-corner-cam-feed"
            className="relative w-36 h-36 sm:w-[188px] sm:h-[188px] border-2 border-emerald-400/80 shadow-[0_0_24px_rgba(16,185,129,0.22)] bg-transparent"
          >
            {/* Corner brackets & tactical bore-sight reticle over live WebGL PiP feed */}
            <svg viewBox="0 0 100 100" className="w-full h-full">
              <path d="M4 16 V4 H16 M84 4 H96 V16 M4 84 V96 H16 M84 96 H96 V84" fill="none" stroke="#34d399" strokeWidth="2.2" />
              <circle cx="50" cy="50" r="10" fill="none" stroke="rgba(52, 211, 153, 0.65)" strokeWidth="1" strokeDasharray="3 2" />
              <line x1="50" y1="35" x2="50" y2="45" stroke="#34d399" strokeWidth="1.2" />
              <line x1="50" y1="55" x2="50" y2="65" stroke="#34d399" strokeWidth="1.2" />
              <line x1="35" y1="50" x2="45" y2="50" stroke="#34d399" strokeWidth="1.2" />
              <line x1="55" y1="50" x2="65" y2="50" stroke="#34d399" strokeWidth="1.2" />
              <circle cx="50" cy="50" r="1.4" fill="#ef4444" />
            </svg>
            <span className="absolute bottom-1 right-1.5 bg-black/75 px-1 rounded text-[9px] font-mono-tabular text-emerald-300">
              {hud.peekMode === 'blind_left' ? '[QQ / AA] EXIT' : '[EE] EXIT'}
            </span>
          </div>
        </div>
      )}

      {/* USA UAV Support & Russia Orbital Satellite Live Overhead Strike Interface */}
      {hud.tacMode !== 'none' && !respawning && (
        <div
          data-testid="tac-targeting-overlay"
          onMouseMove={(e) => {
            if ((e.target as HTMLElement | null)?.closest('button, [data-testid="sat-optics-panel"]')) {
              setTacCursor(null);
            } else {
              setTacCursor({ x: e.clientX, y: e.clientY });
            }
          }}
          onClick={(e) => {
            if ((e.target as HTMLElement | null)?.closest('button, [data-testid="sat-optics-panel"]')) return;
            touchInputRef.current.tacTargetClick = { clientX: e.clientX, clientY: e.clientY };
          }}
          className="fixed inset-0 z-30 pointer-events-auto cursor-crosshair select-none flex flex-col justify-between p-4"
          style={{
            backgroundImage:
              hud.tacMode === 'usa_uav'
                ? 'radial-gradient(circle at center, rgba(14, 165, 233, 0.04) 0%, rgba(4, 12, 24, 0.48) 85%)'
                : 'radial-gradient(circle at center, rgba(239, 68, 68, 0.04) 0%, rgba(12, 8, 12, 0.52) 85%)',
          }}
        >
          {/* Top Aerial Recon Bar */}
          <div className="flex items-center justify-between gap-3 bg-[#090f18]/92 border border-white/20 px-4 py-2.5 rounded">
            <div className="flex items-center gap-2.5">
              {hud.tacMode === 'usa_uav' ? (
                <Plane className="w-5 h-5 text-sky-400" />
              ) : (
                <Satellite className="w-5 h-5 text-rose-400" />
              )}
              <div>
                <div className="font-display text-xs sm:text-sm font-bold tracking-wider text-white">
                  {hud.tacMode === 'usa_uav'
                    ? 'USA UAV LOCAL RECON — CLICK TARGET FOR F-35 AIRSTRIKE'
                    : hud.tacMode === 'admin_nuke_sat'
                    ? 'ADMIN NUCLEAR COMMAND — CLICK TARGET TO LAUNCH RS-24 ICBM'
                    : 'RUSSIA ORBITAL SATELLITE — CLICK MAP TARGET FOR KALIBR CRUISE MISSILE'}
                </div>
                <div className="text-[11px] font-mono-tabular text-slate-300">
                  {hud.tacMode === 'usa_uav'
                    ? `CENTERED AT (${hud.x}, ${hud.z}) · 58m STRIKE ZONE · AUTOMATIC F-35 FLYBY`
                    : hud.tacMode === 'admin_nuke_sat'
                    ? 'FULL 450m × 450m ISLAND TARGETING · 3RD-PERSON ICBM CHASE · WWIII FALLOUT'
                    : 'FULL 450m × 450m ISLAND COVERAGE · PRECISION CRUISE MISSILE WARHEAD'}
                </div>
              </div>
            </div>
            <button
              type="button"
              tabIndex={-1}
              data-testid="tac-cancel-btn"
              onClick={(e) => {
                e.stopPropagation();
                touchInputRef.current.tacCancelPressed = true;
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/10 hover:bg-rose-600/80 border border-white/20 text-xs font-semibold text-white transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel [ESC]</span>
            </button>
          </div>

          {/* Center UAV Sector Ring or Full Satellite Grid */}
          <div className="fixed inset-0 pointer-events-none flex items-center justify-center">
            {hud.tacMode === 'usa_uav' ? (
              <div className="w-[min(66vw,66vh)] h-[min(66vw,66vh)] rounded-full border-2 border-dashed border-sky-400/65 flex items-center justify-center relative">
                <div className="w-3 h-3 rounded-full bg-amber-400 ring-4 ring-amber-400/30" />
                <span className="absolute -bottom-6 text-[10px] font-mono-tabular text-sky-300 bg-black/75 px-2 py-0.5 rounded">
                  SOLDIER ORIGIN · 58m UAV SNAPSHOT
                </span>
              </div>
            ) : (
              <div className="w-[min(76vw,76vh)] h-[min(76vw,76vh)] border border-rose-400/45 relative flex items-center justify-center">
                <div className="w-px h-full bg-rose-400/20" />
                <div className="h-px w-full bg-rose-400/20 absolute" />
                <span className="absolute -bottom-6 text-[10px] font-mono-tabular text-rose-300 bg-black/75 px-2 py-0.5 rounded">
                  {hud.tacMode === 'admin_nuke_sat' ? 'NUCLEAR SAT-CAM' : 'ORBITAL SAT-CAM'} · ZOOM {hud.satZoom.toFixed(1)}x · CENTER ({hud.satX}, {hud.satZ})
                </span>
              </div>
            )}
          </div>

          {/* Russia & Admin Nuclear Orbital Satellite Zoom & 4-Way Pan Console */}
          {(hud.tacMode === 'russia_sat' || hud.tacMode === 'admin_nuke_sat') && (
            <div
              data-testid="sat-optics-panel"
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              className="fixed right-4 top-20 z-40 pointer-events-auto flex flex-col gap-2 bg-[#0b1019]/92 border border-rose-400/40 rounded-lg p-3 shadow-lg w-44"
            >
              <div className="flex items-center justify-between gap-2 text-[10px] font-mono-tabular text-rose-300 uppercase tracking-wider">
                <span>SAT OPTICS</span>
                <span data-testid="sat-zoom-label" className="text-white font-bold">
                  {hud.satZoom.toFixed(1)}x
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="sat-zoom-in-btn"
                  title="Zoom In (+)"
                  onClick={(e) => {
                    e.stopPropagation();
                    touchInputRef.current.satZoomDelta = (touchInputRef.current.satZoomDelta || 0) - 25;
                  }}
                  className="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-white/10 hover:bg-rose-500/35 border border-white/20 text-xs font-semibold text-white cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                  <span>+</span>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="sat-zoom-out-btn"
                  title="Zoom Out (-)"
                  onClick={(e) => {
                    e.stopPropagation();
                    touchInputRef.current.satZoomDelta = (touchInputRef.current.satZoomDelta || 0) + 25;
                  }}
                  className="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-white/10 hover:bg-rose-500/35 border border-white/20 text-xs font-semibold text-white cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                  <span>-</span>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="sat-reset-btn"
                  title="Reset Satellite View (0)"
                  onClick={(e) => {
                    e.stopPropagation();
                    touchInputRef.current.satResetPressed = true;
                  }}
                  className="flex items-center justify-center px-2 py-1.5 rounded bg-white/10 hover:bg-white/20 border border-white/20 text-xs text-slate-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1 pt-1 border-t border-white/10">
                <div />
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="sat-pan-up"
                  title="Move Satellite Up / North (W)"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    touchInputRef.current.satPanY = -1;
                  }}
                  onPointerUp={() => {
                    touchInputRef.current.satPanY = 0;
                  }}
                  onPointerLeave={() => {
                    touchInputRef.current.satPanY = 0;
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    touchInputRef.current.satStepZ = (touchInputRef.current.satStepZ || 0) - 18;
                  }}
                  className="flex items-center justify-center p-2 rounded bg-white/10 hover:bg-rose-500/35 border border-white/20 text-white cursor-pointer"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <div />
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="sat-pan-left"
                  title="Move Satellite Left / West (A)"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    touchInputRef.current.satPanX = -1;
                  }}
                  onPointerUp={() => {
                    touchInputRef.current.satPanX = 0;
                  }}
                  onPointerLeave={() => {
                    touchInputRef.current.satPanX = 0;
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    touchInputRef.current.satStepX = (touchInputRef.current.satStepX || 0) - 18;
                  }}
                  className="flex items-center justify-center p-2 rounded bg-white/10 hover:bg-rose-500/35 border border-white/20 text-white cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div
                  data-testid="sat-coords-label"
                  className="flex items-center justify-center text-[9px] font-mono-tabular text-slate-300 text-center"
                >
                  {hud.satX},{hud.satZ}
                </div>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="sat-pan-right"
                  title="Move Satellite Right / East (D)"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    touchInputRef.current.satPanX = 1;
                  }}
                  onPointerUp={() => {
                    touchInputRef.current.satPanX = 0;
                  }}
                  onPointerLeave={() => {
                    touchInputRef.current.satPanX = 0;
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    touchInputRef.current.satStepX = (touchInputRef.current.satStepX || 0) + 18;
                  }}
                  className="flex items-center justify-center p-2 rounded bg-white/10 hover:bg-rose-500/35 border border-white/20 text-white cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
                <div />
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="sat-pan-down"
                  title="Move Satellite Down / South (S)"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    touchInputRef.current.satPanY = 1;
                  }}
                  onPointerUp={() => {
                    touchInputRef.current.satPanY = 0;
                  }}
                  onPointerLeave={() => {
                    touchInputRef.current.satPanY = 0;
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    touchInputRef.current.satStepZ = (touchInputRef.current.satStepZ || 0) + 18;
                  }}
                  className="flex items-center justify-center p-2 rounded bg-white/10 hover:bg-rose-500/35 border border-white/20 text-white cursor-pointer"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                <div />
              </div>
            </div>
          )}

          {/* Live Cursor Target Reticle */}
          {tacCursor && (
            <div
              className="fixed pointer-events-none -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
              style={{ left: tacCursor.x, top: tacCursor.y }}
            >
              <Crosshair
                className={`w-9 h-9 ${hud.tacMode === 'usa_uav' ? 'text-sky-300' : 'text-rose-400'}`}
              />
              <span className="mt-1 bg-black/85 border border-white/20 px-1.5 py-0.5 rounded text-[9px] font-mono-tabular text-amber-300 whitespace-nowrap">
                {hud.tacMode === 'usa_uav'
                  ? 'CLICK: CALL F-35'
                  : hud.tacMode === 'admin_nuke_sat'
                  ? 'CLICK: LAUNCH NUCLEAR ICBM'
                  : 'CLICK: LAUNCH CRUISE MISSILE'}
              </span>
            </div>
          )}

          <div className="self-center bg-[#090f18]/90 border border-white/15 px-4 py-1.5 rounded text-[11px] font-mono-tabular text-slate-300">
            {hud.tacMode === 'admin_nuke_sat'
              ? '[WASD / Arrows] Move · [Wheel / +/-] Zoom · [Click] Launch RS-24 Nuclear ICBM · [RMB / ESC] Abort'
              : hud.tacMode === 'russia_sat'
              ? '[WASD / Arrows] Move · [Wheel / +/-] Zoom · [Click] Launch Cruise Missile · [RMB / ESC] Abort'
              : 'Click anywhere on the live aerial feed to designate impact coordinates · [RMB / ESC] Abort'}
          </div>
        </div>
      )}

      {/* China PLA B1 3D Robot Dog Remote 3rd-Person HUD */}
      {hud.dogActive && !respawning && (
        <div
          data-testid="robot-dog-hud"
          className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4"
          style={{ boxShadow: 'inset 0 0 85px rgba(34, 211, 238, 0.22)' }}
        >
          <div className="self-center bg-[#09131c]/92 border border-cyan-400/60 px-4 py-1.5 rounded flex items-center gap-3 font-mono-tabular text-xs">
            <Bot className="w-4 h-4 text-cyan-400 animate-pulse" />
            <span className="font-bold text-cyan-300 tracking-wider">PLA 3D B1 ROBOT DOG · 3RD-PERSON REMOTE</span>
            <span className="text-slate-400">·</span>
            <span className="text-white">HP {hud.dogHp}/{hud.dogMaxHp}</span>
            <span className="text-slate-400">·</span>
            <span className="text-amber-300">LINK {hud.dogSec}s</span>
          </div>

          <div className="self-center flex items-center gap-2 pointer-events-auto mb-16">
            <button
              type="button"
              tabIndex={-1}
              data-testid="dog-return-btn"
              onClick={() => { touchInputRef.current.dogRecallPressed = true; }}
              className="px-3.5 py-1.5 rounded bg-[#090f18]/90 hover:bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-xs font-display font-bold tracking-wider"
            >
              [LMB] Fire Turret · [G / ESC] Return to Operative
            </button>
          </div>
        </div>
      )}

      {/* UK FPV Kamikaze Drone First-Person Goggle OSD */}
      {hud.fpvActive && !respawning && (
        <div
          data-testid="fpv-hud-overlay"
          className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4"
          style={{ boxShadow: 'inset 0 0 95px rgba(16, 185, 129, 0.28)' }}
        >
          <div className="self-center bg-[#091310]/92 border border-emerald-400/60 px-4 py-1.5 rounded flex items-center gap-3 font-mono-tabular text-xs">
            <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
            <span className="font-bold text-emerald-300 tracking-wider">FPV KAMIKAZE LINK ACTIVE</span>
            <span className="text-slate-400">·</span>
            <span className="text-amber-300">SOLDIER HIDDEN</span>
            <span className="text-slate-400">·</span>
            <span className="text-white">BAT {hud.fpvRemainingSec}s</span>
          </div>

          <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center">
            <div className="w-28 h-20 border-x-2 border-emerald-400/65 flex items-center justify-center">
              <div className="w-4 h-px bg-emerald-400" />
              <div className="w-1.5 h-1.5 rounded-full bg-rose-500 mx-2" />
              <div className="w-4 h-px bg-emerald-400" />
            </div>
            <div className="mt-2 text-[10px] font-mono-tabular text-emerald-300 bg-black/70 px-2 py-0.5 rounded">
              SPD {hud.fpvSpeed} m/s · ALT {hud.fpvAltitude}m
            </div>
          </div>

          <div className="self-center flex items-center gap-2 pointer-events-auto mb-16">
            <button
              type="button"
              tabIndex={-1}
              data-testid="fpv-detonate-btn"
              onClick={() => { touchInputRef.current.fpvDetonatePressed = true; }}
              className="px-3.5 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-display font-bold tracking-wider"
            >
              [LMB / G] DETONATE WARHEAD
            </button>
            <button
              type="button"
              tabIndex={-1}
              data-testid="fpv-abort-btn"
              onClick={() => { touchInputRef.current.fpvAbortPressed = true; }}
              className="px-3 py-1.5 rounded bg-[#090f18]/90 hover:bg-white/15 border border-white/25 text-slate-200 text-xs font-semibold"
            >
              [ESC] Return to Shooter
            </button>
          </div>
        </div>
      )}

      {/* Frozen by Algerian Evil Eyes full-screen frost lock */}
      {hud.frozenSec > 0 && !respawning && (
        <div
          data-testid="evil-eyes-frozen-overlay"
          className="fixed inset-0 z-20 pointer-events-none flex items-start justify-center pt-24"
          style={{ boxShadow: 'inset 0 0 130px rgba(56, 189, 248, 0.72)' }}
        >
          <div className="bg-[#081326]/95 border-2 border-sky-400 px-5 py-2.5 rounded flex items-center gap-2.5 text-sky-200 shadow-lg">
            <Snowflake className="w-5 h-5 text-sky-400 animate-spin" />
            <span className="font-display font-bold tracking-wider text-sm">
              FROZEN BY EVIL EYES · {hud.frozenSec.toFixed(1)}s — CANNOT MOVE OR FIRE
            </span>
          </div>
        </div>
      )}

      {/* Dodge Warning when incoming Evil Eyes orb approaches */}
      {hud.incomingEvilEye && hud.frozenSec <= 0 && !respawning && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-20 pointer-events-none bg-[#0a1628]/95 border border-sky-400 px-4 py-1.5 rounded text-xs font-display font-bold text-sky-300 tracking-wider">
          INCOMING EVIL EYES — DODGE OR TAKE COVER!
        </div>
      )}

      {/* AWM / Barrett Real Optical Mil-Dot Sniper Scope Overlay */}
      {isSniperOpticActive && (
        <div
          data-testid="sniper-scope-overlay"
          className="fixed inset-0 z-0 pointer-events-none flex items-center justify-center"
        >
          <div
            className="relative w-[min(78vw,78vh)] h-[min(78vw,78vh)] rounded-full border-[3px] border-slate-900 ring-1 ring-amber-400/50 overflow-hidden"
            style={{
              boxShadow:
                '0 0 0 9999px rgba(4, 7, 11, 0.94), inset 0 0 42px rgba(0, 0, 0, 0.72)',
            }}
          >
            <svg viewBox="0 0 400 400" className="w-full h-full">
              <circle
                cx="200"
                cy="200"
                r="194"
                fill="none"
                stroke="rgba(16, 185, 129, 0.14)"
                strokeWidth="2"
              />
              <line x1="0" y1="200" x2="105" y2="200" stroke="#0b0f14" strokeWidth="5" />
              <line x1="295" y1="200" x2="400" y2="200" stroke="#0b0f14" strokeWidth="5" />
              <line x1="200" y1="295" x2="200" y2="400" stroke="#0b0f14" strokeWidth="5" />
              <line x1="200" y1="0" x2="200" y2="95" stroke="#0b0f14" strokeWidth="4" />

              <line x1="105" y1="200" x2="295" y2="200" stroke="rgba(15, 23, 42, 0.92)" strokeWidth="1.2" />
              <line x1="200" y1="95" x2="200" y2="295" stroke="rgba(15, 23, 42, 0.92)" strokeWidth="1.2" />

              {[-60, -45, -30, -15, 15, 30, 45, 60].map((off) => (
                <g key={off}>
                  <circle cx={200 + off} cy="200" r="1.9" fill="#0f172a" />
                  <circle cx="200" cy={200 + off} r="1.9" fill="#0f172a" />
                </g>
              ))}

              {[222, 238, 256, 276].map((yPos, idx) => (
                <line
                  key={yPos}
                  x1={200 - (14 - idx * 2)}
                  y1={yPos}
                  x2={200 + (14 - idx * 2)}
                  y2={yPos}
                  stroke="rgba(15, 23, 42, 0.85)"
                  strokeWidth="1.4"
                />
              ))}

              <path
                d="M 48 296 L 106 296 M 48 296 Q 76 266 106 254"
                fill="none"
                stroke="rgba(245, 158, 11, 0.65)"
                strokeWidth="1.4"
              />

              <circle cx="200" cy="200" r="2.1" fill="#ef4444" />
              {showHitmarker && (
                <path
                  d="M188 188L195 195M212 188L205 195M188 212L195 205M212 212L205 205"
                  stroke="#ef4444"
                  strokeWidth="2.4"
                />
              )}
            </svg>

            <div className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-black/75 border border-white/15 px-2.5 py-0.5 rounded text-[11px] font-mono-tabular text-amber-300">
              <span data-testid="scope-mag-label">{hud.scopeMagLabel}</span>
              <span className="text-slate-500">·</span>
              <span>{hud.scopeRangeMeters !== null ? `${hud.scopeRangeMeters}m` : '--- m'}</span>
            </div>

            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 pointer-events-auto">
              <button
                type="button"
                tabIndex={-1}
                data-testid="scope-zoom-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  touchInputRef.current.cycleScopePressed = true;
                }}
                className="bg-black/80 hover:bg-amber-500/20 border border-amber-400/50 px-2.5 py-0.5 rounded text-[10px] font-mono-tabular font-semibold text-amber-300"
              >
                ZOOM [SCROLL / Z]
              </button>
              <div
                className={`px-2 py-0.5 rounded text-[10px] font-mono-tabular border ${
                  hud.holdingBreath
                    ? 'bg-emerald-950/90 border-emerald-400 text-emerald-300'
                    : 'bg-black/75 border-white/15 text-slate-300'
                }`}
              >
                {hud.holdingBreath ? 'BREATH HELD' : 'HOLD [SHIFT] STEADY'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Top Perimeter Clusters */}
      <div className="relative z-10 flex flex-wrap sm:flex-nowrap items-start justify-between gap-2 sm:gap-4">
        <div className="flex items-start gap-1.5 sm:gap-3 min-w-0">
          <div className="space-y-2">
            <div className="cryzen-hud-box px-2 py-1 sm:px-3 sm:py-1.5 rounded flex items-center gap-2 sm:gap-3">
              <div>
                <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-400">
                  {wwiiiActive ? 'Mission' : 'Cards'}
                </div>
                <div
                  data-testid="hud-mission-status"
                  className={`font-mono-tabular text-sm sm:text-lg font-bold leading-tight whitespace-nowrap ${
                    wwiiiActive ? 'text-rose-400' : 'text-amber-400'
                  }`}
                >
                  {wwiiiActive ? 'DISMISSED' : `${cardsCollected.length} / 20`}
                </div>
              </div>
              <div className="h-6 sm:h-7 w-px bg-white/12" />
              <div>
                <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-400">Players</div>
                <div className="font-mono-tabular text-sm sm:text-lg font-bold text-white leading-tight">
                  {players.length}
                </div>
              </div>
            </div>

            {wwiiiActive && (
              <div
                data-testid="wwiii-radiation-banner"
                className="cryzen-hud-box px-2.5 py-1 rounded border-orange-500/70 bg-orange-950/85 flex items-center gap-2 text-[10px] sm:text-[11px] font-mono-tabular text-orange-200"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                <span>WWIII RADIATION · -1 SCORE/S · AMMO ONLY · NO RESPAWN</span>
              </div>
            )}

            {(hud.companionActive || hud.dogActive) && !respawning && (
              <div
                data-testid="companion-hud"
                className="cryzen-hud-box px-2.5 py-1 rounded border-cyan-400/50 flex items-center gap-2 text-[11px] font-mono-tabular text-cyan-200"
              >
                <Bot className="w-3.5 h-3.5 text-cyan-400" />
                <span>
                  PLA ROBOT DOG {hud.dogActive ? hud.dogHp : hud.companionHp}/
                  {hud.dogActive ? hud.dogMaxHp : hud.companionMaxHp} HP ·{' '}
                  {hud.dogActive ? hud.dogSec : hud.companionSec}s
                </span>
              </div>
            )}

            <div className="hidden sm:flex flex-col gap-1 max-w-[280px]">
              {killFeed.slice(0, 3).map((item) => (
                <div
                  key={item.id}
                  className="bg-black/65 px-2.5 py-1 rounded text-[11px] text-slate-200 truncate border border-white/10"
                >
                  {item.text}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Top-Center: Tactical Bearing Compass + Live FPS & Ping Telemetry */}
        <div className="order-3 basis-full flex justify-center sm:order-none sm:basis-auto">
          <div
            data-testid="top-telemetry-bar"
            className="cryzen-hud-box px-2.5 sm:px-3 py-1 rounded flex items-center gap-2 sm:gap-2.5 font-mono-tabular text-[11px]"
          >
            <div className="hidden sm:flex items-center gap-1.5">
              <span className="font-bold text-amber-400">{heading.cardinal}</span>
              <span className="text-slate-300">{String(heading.degrees).padStart(3, '0')}°</span>
            </div>
            <div className="hidden sm:block h-3.5 w-px bg-white/15" />
            <div className="flex items-center gap-1" title="Frames Per Second">
              <span className="text-[10px] uppercase tracking-wider text-slate-400">FPS</span>
              <span
                data-testid="hud-fps"
                className={`font-bold ${getToneTextClass(getFpsStatusTone(hud.fps))}`}
              >
                {formatFpsRate(hud.fps)}
              </span>
            </div>
            <div className="h-3.5 w-px bg-white/15" />
            <div className="flex items-center gap-1" title="Network Round-Trip Ping">
              <span className="text-[10px] uppercase tracking-wider text-slate-400">PING</span>
              <span
                data-testid="hud-ping"
                className={`font-bold ${getToneTextClass(getPingStatusTone(pingMs))}`}
              >
                {formatPingRate(pingMs)}
              </span>
            </div>
          </div>
        </div>

        {/* Top-Right: Score + Kills + Utility Buttons */}
        <div className="flex items-start gap-1.5 sm:gap-2.5 shrink-0">
          <div className="cryzen-hud-box px-2 py-1 sm:px-3.5 sm:py-1.5 rounded flex items-center gap-2.5 sm:gap-4">
            <div className="text-right">
              <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-400">Kills</div>
              <div className="font-mono-tabular text-sm sm:text-lg font-bold text-white leading-tight">
                {kills}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-400">Score</div>
              <div className="font-mono-tabular text-sm sm:text-lg font-bold text-amber-400 leading-tight">
                {score}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label="Toggle Mute"
              className="cryzen-hud-box w-8 h-8 sm:w-10 sm:h-10 rounded flex items-center justify-center text-slate-200 hover:border-amber-400/70"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              aria-label="Pause Game"
              className="cryzen-hud-box w-8 h-8 sm:w-10 sm:h-10 rounded flex items-center justify-center text-slate-200 hover:border-amber-400/70"
            >
              <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Exact Center Crosshair (hidden during scope, overhead recon, or FPV flight) */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center">
        {!isSniperOpticActive && hud.tacMode === 'none' && !hud.fpvActive && (
          <svg viewBox="0 0 32 32" className="w-7 h-7">
            <circle cx="16" cy="16" r="1.6" fill="#f8fafc" />
            <path d="M16 5V11M16 21V27M5 16H11M21 16H27" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" />
            {showHitmarker && (
              <path d="M9 9L13 13M23 9L19 13M9 23L13 19M23 23L19 19" stroke="#ef4444" strokeWidth="2.2" />
            )}
          </svg>
        )}

        {hud.aaLockTargetName && !respawning && (
          <div
            data-testid="aa-lock-indicator"
            className="mt-3 bg-emerald-950/90 border border-emerald-400/80 px-2.5 py-0.5 rounded text-[10px] font-mono-tabular font-bold tracking-wider text-emerald-300"
          >
            AA LOCK: {hud.aaLockTargetName.toUpperCase()}
          </div>
        )}

        {hud.aaMissileIncoming && !respawning && (
          <div
            data-testid="aa-incoming-warning"
            className="mt-3 bg-rose-950/95 border border-rose-500 px-3 py-1 rounded text-[11px] font-mono-tabular font-bold tracking-wider text-rose-200"
          >
            {canVehicleDeployFlares(hud.vehicleId)
              ? 'MISSILE INCOMING · PRESS [F] TO DEPLOY FLARES'
              : 'MISSILE LOCK WARNING · NO FLARES AVAILABLE'}
          </div>
        )}

        {respawning && (
          <div
            data-testid="respawn-countdown-overlay"
            className="mt-6 max-w-md text-center bg-black/90 border border-rose-500/70 px-5 py-3 rounded shadow-xl space-y-1"
          >
            <div className="text-base font-display font-bold text-rose-400 tracking-wider">
              {wwiiiActive || respawnRemainingSec <= 0
                ? 'KIA · WWIII FALLOUT — NO RESPAWN'
                : `KIA · RESPAWNING IN ${Math.max(1, respawnRemainingSec)}s`}
            </div>
            {(wwiiiActive || respawnMessage) && (
              <div className="text-xs font-medium text-amber-300">
                {wwiiiActive
                  ? 'Nuclear radiation eliminated respawn. Match ends once remaining corner survivors perish.'
                  : respawnMessage}
              </div>
            )}
          </div>
        )}

        {!wwiiiActive && !respawning && hud.tacMode === 'none' && !hud.fpvActive && hud.nearbyBlackbox && (
          <div className="mt-8 bg-[#0d1117]/95 border border-amber-500/70 px-3.5 py-1.5 rounded text-xs font-semibold text-amber-300">
            Press [E] to Inspect {hud.nearbyBlackbox.codeName}
          </div>
        )}

        {!wwiiiActive && !respawning && hud.tacMode === 'none' && !hud.fpvActive && hud.nearWhitebox && (
          <div
            data-testid="whitebox-prompt"
            className="mt-8 bg-[#0d1117]/95 border border-white/70 px-3.5 py-1.5 rounded text-xs font-semibold text-white"
          >
            Press [E] to open whitebox
          </div>
        )}
      </div>

      {/* Bottom Perimeter Clusters */}
      <div className="relative z-10 flex flex-col gap-2">
        {/* Touch Controls (visible on touch/mobile screens) */}
        <div className="flex md:hidden items-end justify-between pointer-events-auto pb-1">
          <div className="grid grid-cols-3 gap-1 w-28 h-28">
            <div />
            <button
              type="button"
              onTouchStart={() => { touchInputRef.current.moveY = 1; }}
              onTouchEnd={() => { touchInputRef.current.moveY = 0; }}
              className="cryzen-hud-box rounded flex items-center justify-center text-xs font-bold"
            >
              W
            </button>
            <div />
            <button
              type="button"
              onTouchStart={() => { touchInputRef.current.moveX = -1; }}
              onTouchEnd={() => { touchInputRef.current.moveX = 0; }}
              className="cryzen-hud-box rounded flex items-center justify-center text-xs font-bold"
            >
              A
            </button>
            <button
              type="button"
              onTouchStart={() => { touchInputRef.current.moveY = -1; }}
              onTouchEnd={() => { touchInputRef.current.moveY = 0; }}
              className="cryzen-hud-box rounded flex items-center justify-center text-xs font-bold"
            >
              S
            </button>
            <button
              type="button"
              onTouchStart={() => { touchInputRef.current.moveX = 1; }}
              onTouchEnd={() => { touchInputRef.current.moveX = 0; }}
              className="cryzen-hud-box rounded flex items-center justify-center text-xs font-bold"
            >
              D
            </button>
          </div>
          <div className="flex flex-wrap justify-end gap-1.5 max-w-[215px]">
            {onFoot ? (
              <>
                <button
                  type="button"
                  onClick={() => { touchInputRef.current.specialPressed = true; }}
                  title={`${specialSpec.label} [G]`}
                  aria-label={`${specialSpec.label} [G]`}
                  className={`cryzen-hud-box px-2.5 py-2 rounded text-[11px] font-bold flex items-center gap-1 ${
                    hud.specialCooldownSec === 0 ? 'text-sky-300 border-sky-400/60' : 'text-slate-400'
                  }`}
                >
                  <SpecialIcon country={hud.country} className="w-4 h-4 text-sky-400" />
                  <span>{hud.specialCooldownSec === 0 ? '[G]' : formatCooldown(hud.specialCooldownSec)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { touchInputRef.current.flashlightTogglePressed = true; }}
                  className="cryzen-hud-box px-2.5 py-2 rounded text-[11px] font-bold text-slate-200"
                >
                  LIGHT
                </button>
                <button
                  type="button"
                  onClick={() => { touchInputRef.current.crouchTogglePressed = true; }}
                  className="cryzen-hud-box px-2.5 py-2 rounded text-[11px] font-bold text-slate-200"
                >
                  CRCH
                </button>
                {hud.country === 'algeria' && hud.weaponId === 'potato' ? (
                  <button
                    type="button"
                    data-testid="touch-eat-potato-btn"
                    onClick={() => { touchInputRef.current.eatPotatoPressed = true; }}
                    className="cryzen-hud-box px-2.5 py-2 rounded text-[11px] font-bold text-emerald-300 border-emerald-400/60"
                  >
                    EAT +2
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => { touchInputRef.current.adsTogglePressed = true; }}
                    className="cryzen-hud-box px-2.5 py-2 rounded text-[11px] font-bold text-sky-300"
                  >
                    SCOPE
                  </button>
                )}
              </>
            ) : !vehicleSpec.isKamikaze ? (
              <>
                {canVehicleDeployFlares(hud.vehicleId) && (
                  <button
                    type="button"
                    onClick={() => { touchInputRef.current.flarePressed = true; }}
                    data-testid="touch-flares-btn"
                    className={`cryzen-hud-box px-2.5 py-2.5 rounded text-xs font-bold ${
                      hud.flaresActive
                        ? 'text-amber-300 border-amber-400/70'
                        : hud.flareReadySec === 0
                        ? 'text-emerald-300 border-emerald-400/60'
                        : 'text-slate-400'
                    }`}
                  >
                    {hud.flaresActive ? 'FLARING' : hud.flareReadySec > 0 ? `FLR ${hud.flareReadySec}s` : 'FLARES [F]'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => { touchInputRef.current.secondaryFirePressed = true; }}
                  className="cryzen-hud-box px-3 py-2.5 rounded text-xs font-bold text-sky-300 border-sky-400/50"
                >
                  {isBomberVehicle(hud.vehicleId) ? `BOMB (${hud.missileAmmo})` : `MISSILE (${hud.missileAmmo})`}
                </button>
              </>
            ) : null}
            <button
              type="button"
              onTouchStart={() => { touchInputRef.current.interactPressed = true; }}
              className="cryzen-hud-box px-2.5 py-2.5 rounded text-xs font-bold text-amber-400"
            >
              USE
            </button>
            <button
              type="button"
              onTouchStart={() => { touchInputRef.current.jumpPressed = true; }}
              className="cryzen-hud-box px-2.5 py-2.5 rounded text-xs font-bold text-white"
            >
              {hud.vehicleId !== 'none' ? 'CLIMB' : 'JUMP'}
            </button>
            <button
              type="button"
              onTouchStart={() => { touchInputRef.current.firing = true; }}
              onTouchEnd={() => { touchInputRef.current.firing = false; }}
              className="bg-amber-500 text-slate-950 px-3.5 py-2.5 rounded text-xs font-bold"
            >
              FIRE
            </button>
          </div>
        </div>

        <div className="flex items-end justify-between gap-2 sm:gap-4">
          {/* Bottom-Left: HP Bar, Stamina & Stealth/Flashlight Gear Status */}
          <div className="cryzen-hud-box p-2.5 sm:p-3 rounded w-52 sm:w-64 md:w-72 space-y-1.5 sm:space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[10px] sm:text-[11px] uppercase tracking-wider text-slate-300 truncate">
                {hud.vehicleId !== 'none' ? vehicleSpec.name : 'Vitality'}
              </span>
              <span className="font-mono-tabular text-base sm:text-xl font-bold text-white whitespace-nowrap">
                {hud.hp} <span className="text-[11px] sm:text-xs text-slate-400">/ {hud.maxHp}</span>
              </span>
            </div>
            <div className="h-2 sm:h-2.5 bg-black/70 rounded-sm overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${
                  hpPct > 50 ? 'bg-emerald-500' : hpPct > 25 ? 'bg-amber-500' : 'bg-rose-500'
                }`}
                style={{ width: `${hpPct}%` }}
              />
            </div>
            {onFoot ? (
              <>
                <div className="space-y-1 pt-0.5" data-testid="armor-hud">
                  <div className="flex items-center justify-between text-[10px] font-mono-tabular">
                    <span className="flex items-center gap-1 uppercase tracking-wider text-sky-300">
                      <Shield className="w-3 h-3 text-sky-400" />
                      <span>Armor</span>
                    </span>
                    <span className="font-bold text-sky-200">
                      {hud.armor} <span className="text-slate-400">/ {hud.maxArmor}</span>
                    </span>
                  </div>
                  <div className="h-1.5 bg-black/70 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-sky-400 transition-all duration-150"
                      style={{ width: `${Math.max(0, Math.min(100, Math.round((hud.armor / Math.max(1, hud.maxArmor)) * 100)))}%` }}
                    />
                  </div>
                </div>
                <div className="h-1 bg-black/60 rounded-sm overflow-hidden">
                  <div className="h-full bg-emerald-400/75" style={{ width: `${hud.stamina}%` }} />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-400 pt-0.5">
                  <span className="flex items-center gap-1">
                    {hud.isStealthed && <EyeOff className="w-3 h-3 text-emerald-400" />}
                    <span className={hud.isStealthed ? 'text-emerald-400' : 'text-amber-300'}>
                      {hud.crouched ? 'CROUCH [C]' : hud.isStealthed ? 'STEALTH' : 'EXPOSED'}
                    </span>
                  </span>
                  {hud.peekMode !== 'none' && (
                    <span
                      data-testid="peek-stance-badge"
                      className={
                        hud.peekMode === 'blind_left' || hud.peekMode === 'blind_right'
                          ? 'text-emerald-300 font-bold'
                          : 'text-sky-300 font-bold'
                      }
                    >
                      {hud.peekMode === 'peek_left'
                        ? 'PEEK L'
                        : hud.peekMode === 'peek_right'
                        ? 'PEEK R'
                        : hud.peekMode === 'blind_left'
                        ? 'BLIND L [QQ]'
                        : 'BLIND R [EE]'}
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    <Flashlight className={`w-3 h-3 ${hud.flashlightOn ? 'text-amber-300' : 'text-slate-500'}`} />
                    <span>[F]</span>
                  </span>
                </div>
              </>
            ) : (
              <div className="space-y-1 pt-0.5" data-testid="vehicle-telemetry">
                <div className="h-1 bg-black/60 rounded-sm overflow-hidden">
                  <div
                    className={`h-full transition-all duration-100 ${
                      hud.afterburner ? 'bg-amber-400' : 'bg-sky-400'
                    }`}
                    style={{ width: `${hud.throttlePct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-300">
                  <span>SPD {hud.airspeed}</span>
                  <span>ALT {hud.altitude}m</span>
                  <span className={hud.afterburner ? 'text-amber-400 font-bold' : 'text-slate-400'}>
                    {hud.afterburner ? 'AB ON' : `THR ${hud.throttlePct}%`}
                  </span>
                </div>
                {canVehicleAerialRoll(hud.vehicleId) && (
                  <div
                    data-testid="aerial-roll-status"
                    className={`text-[10px] font-mono-tabular font-semibold ${
                      hud.peekMode === 'blind_left' || hud.peekMode === 'blind_right'
                        ? 'text-amber-300'
                        : hud.peekMode === 'peek_left' || hud.peekMode === 'peek_right'
                        ? 'text-sky-300'
                        : 'text-slate-400'
                    }`}
                  >
                    {hud.peekMode === 'blind_left'
                      ? 'AIR DRIBBLE L [QQ/AA]'
                      : hud.peekMode === 'blind_right'
                      ? 'AIR DRIBBLE R [EE]'
                      : hud.peekMode === 'peek_left'
                      ? 'INVERT L [Q/A]'
                      : hud.peekMode === 'peek_right'
                      ? 'INVERT R [E]'
                      : 'Q/E INVERT · QQ/EE DRIBBLE'}
                  </div>
                )}
                {canVehicleIndependentTurret(hud.vehicleId) && (
                  <div
                    data-testid="tank-turret-status"
                    className="text-[10px] font-mono-tabular font-semibold text-emerald-300"
                  >
                    {(() => {
                      const rawDeg = ((-hud.turretYaw * 180) / Math.PI) % 360;
                      const relDeg = Math.round(((rawDeg + 540) % 360) - 180);
                      return `TURRET ${relDeg >= 0 ? `+${relDeg}` : relDeg}° [Q/E]`;
                    })()}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom-Center: Compact Country Weapon Bar & Compact [G] Special Icon (tablet & desktop) */}
          {onFoot && hud.tacMode === 'none' && (
            <div className="hidden md:flex items-center gap-1.5 pointer-events-auto">
              <div className="flex items-center gap-1" data-testid="weapon-bar">
                {countryWeapons.map((wId, idx) => {
                  const w = WEAPONS[wId];
                  const active = hud.weaponId === wId;
                  return (
                    <button
                      key={wId}
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectWeapon(wId);
                      }}
                      className={`px-2 py-1.5 rounded border text-left transition-colors ${
                        active
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'cryzen-hud-box text-slate-300 hover:border-white/30'
                      }`}
                    >
                      <div className="text-[10px] font-mono-tabular opacity-75">[{idx === 9 ? 0 : idx + 1}]</div>
                      <div className="text-[11px] font-semibold whitespace-nowrap">{w.name}</div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                tabIndex={-1}
                data-testid="special-ability-btn"
                title={
                  hud.specialCooldownSec === 0
                    ? `${specialSpec.label} [G] — Ready`
                    : `${specialSpec.label} [G] — ${formatCooldown(hud.specialCooldownSec)}`
                }
                aria-label={`${specialSpec.label} [G]`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  touchInputRef.current.specialPressed = true;
                }}
                className={`flex flex-col items-center justify-center min-w-[50px] px-2 py-1 rounded border font-mono-tabular transition-colors ${
                  hud.tacMode !== 'none' || hud.fpvActive || hud.dogActive
                    ? 'bg-amber-500 text-slate-950 border-amber-300'
                    : hud.specialCooldownSec === 0
                    ? 'bg-sky-950/90 border-sky-400 text-sky-200 hover:bg-sky-900/90'
                    : 'cryzen-hud-box text-slate-400 border-white/15'
                }`}
              >
                <div className="flex items-center gap-1 text-[10px] leading-none">
                  <span className="opacity-75">[G]</span>
                  <span className="font-bold">{specialSpec.shortTag}</span>
                </div>
                {hud.specialCooldownSec === 0 ? (
                  <SpecialIcon country={hud.country} className="w-4 h-4 text-sky-300 mt-0.5" />
                ) : (
                  <div className="flex items-center gap-1 mt-0.5 text-[10px] font-bold text-amber-300">
                    <SpecialIcon country={hud.country} className="w-3 h-3 text-slate-400" />
                    <span>{formatCooldown(hud.specialCooldownSec)}</span>
                  </div>
                )}
              </button>
            </div>
          )}

          {/* Bottom-Right: Ammo / Vehicle Weapon */}
          <div className="cryzen-hud-box p-2.5 sm:p-3 rounded min-w-[148px] sm:min-w-[190px] text-right">
            {hud.vehicleId !== 'none' ? (
              <div className="space-y-1">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-amber-400">
                    [LMB] {vehicleSpec.weaponName}
                  </div>
                  <div className="font-mono-tabular text-sm sm:text-base font-bold text-white leading-tight">
                    {vehicleSpec.isKamikaze ? 'ARMED DETONATOR' : 'CANNON READY'}
                  </div>
                </div>
                {hud.missileMax > 0 && (
                  <div className="border-t border-white/10 pt-1">
                    <div className="text-[10px] uppercase tracking-wider text-sky-300">
                      [RMB / G] {vehicleSpec.secondaryWeaponName}
                    </div>
                    <div className="flex items-center justify-end gap-2 font-mono-tabular text-sm font-bold text-white">
                      {hud.vehicleId === 'nuclear_truck' ? (
                        <span className={wwiiiActive || wwiiiLaunching || hud.missileAmmo <= 0 ? 'text-rose-400' : 'text-amber-300'}>
                          {wwiiiLaunching ? 'IN FLIGHT' : wwiiiActive || hud.missileAmmo <= 0 ? 'DETONATED' : '1 ARMED [SAT]'}
                        </span>
                      ) : (
                        <>
                          {hud.missileAmmo < hud.missileMax && (
                            <span className="text-[10px] text-slate-400">{hud.missileReloadPct}%</span>
                          )}
                          <span className="text-sky-300">
                            {hud.missileAmmo} / {hud.missileMax}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                )}
                {canVehicleDeployFlares(hud.vehicleId) && (
                  <div className="border-t border-white/10 pt-1 flex items-center justify-between gap-2 text-[10px] font-mono-tabular">
                    <span className="text-slate-400 uppercase">[F] Thermal Flares</span>
                    <span
                      data-testid="vehicle-flare-status"
                      className={
                        hud.flaresActive
                          ? 'text-amber-300 font-bold'
                          : hud.flareReadySec === 0
                          ? 'text-emerald-400 font-bold'
                          : 'text-slate-400'
                      }
                    >
                      {hud.flaresActive
                        ? 'DEPLOYING'
                        : hud.flareReadySec === 0
                        ? 'READY'
                        : `${hud.flareReadySec}s`}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-end">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      const idx = Math.max(0, countryWeapons.indexOf(hud.weaponId));
                      onSelectWeapon(countryWeapons[(idx + 1) % countryWeapons.length]);
                    }}
                    className="lg:hidden pointer-events-auto text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/10 text-slate-200 border border-white/15"
                  >
                    SWAP
                  </button>
                  <div className="text-[11px] font-semibold text-amber-400">{weaponSpec.name}</div>
                </div>
                <div className="font-mono-tabular text-xl sm:text-2xl font-bold text-white leading-tight" data-testid="ammo-hud">
                  {hud.reloading ? (
                    <span className="text-sm text-amber-300">RELOADING...</span>
                  ) : weaponSpec.infiniteAmmo ? (
                    <span className="text-amber-300">∞</span>
                  ) : hud.weaponId === 'mine' ? (
                    hud.ammo <= 0 ? (
                      <span className="text-sm text-rose-400">0 / 0 · RESPAWN FOR MINE</span>
                    ) : (
                      <>
                        {hud.ammo} <span className="text-xs sm:text-sm text-slate-400">/ 1</span>
                      </>
                    )
                  ) : isGrenadeThrowable(hud.weaponId) ? (
                    hud.ammo <= 0 ? (
                      <span className="text-sm text-rose-400">0 / 2 · EMPTY</span>
                    ) : (
                      <>
                        {hud.ammo} <span className="text-xs sm:text-sm text-slate-400">/ 2</span>
                      </>
                    )
                  ) : hud.ammo === 0 && hud.reserve === 0 ? (
                    <span className="text-sm text-rose-400">0 / 0 · FIND BULLETS</span>
                  ) : (
                    <>
                      {hud.ammo}{' '}
                      <span
                        className={`text-xs sm:text-sm ${
                          hud.reserve === 0 ? 'text-amber-400/90' : 'text-slate-400'
                        }`}
                      >
                        / {hud.reserve}
                      </span>
                    </>
                  )}
                </div>
                <div className="text-[9px] font-mono-tabular uppercase tracking-wider text-slate-400">
                  {hud.weaponId === 'potato' && hud.country === 'algeria' ? (
                    <span data-testid="potato-action-hint" className="text-emerald-300 font-semibold">
                      [LMB] Throw · [RMB] Eat (+2 HP)
                    </span>
                  ) : weaponSpec.infiniteAmmo ? (
                    'Unlimited Throwable'
                  ) : hud.weaponId === 'mine' ? (
                    '1 Per Life · Respawn Only'
                  ) : hud.weaponId === 'smoke' ? (
                    '[LMB] Throw Smoke · 2 Max'
                  ) : hud.weaponId === 'grenade' ? (
                    '[LMB] Throw Frag · 2 Max'
                  ) : (
                    'In Mag · Reserve Bullets'
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
