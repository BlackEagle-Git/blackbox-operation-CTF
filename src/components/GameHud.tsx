import { EyeOff, Flashlight, Pause, Volume2, VolumeX } from 'lucide-react';
import { getCompassHeading, WEAPON_ORDER, WEAPONS, VEHICLES } from '../game/rules.ts';
import type { HudLiveSnapshot, TouchInputState } from './GameCanvas.tsx';
import type { KillFeedItem, NetworkPlayer, WeaponId } from '../game/types.ts';

interface GameHudProps {
  hud: HudLiveSnapshot;
  players: NetworkPlayer[];
  localPlayerId: string | null;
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
}

export function GameHud({
  hud,
  players,
  localPlayerId,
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
}: GameHudProps) {
  const hpPct = Math.max(0, Math.min(100, Math.round((hud.hp / Math.max(1, hud.maxHp)) * 100)));
  const weaponSpec = WEAPONS[hud.weaponId];
  const vehicleSpec = VEHICLES[hud.vehicleId];
  const showHitmarker = performance.now() - hud.hitmarkerAt < 180;
  const isSniperOpticActive =
    hud.adsZoom &&
    (hud.weaponId === 'awm' || hud.weaponId === 'barrett') &&
    hud.vehicleId === 'none';
  const heading = getCompassHeading(hud.yaw);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 md:p-5">
      {/* Critical Low HP vignette */}
      {hpPct <= 30 && !respawning && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{ boxShadow: 'inset 0 0 110px rgba(239, 68, 68, 0.55)' }}
        />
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
            {/* Full Precision Ballistic Mil-Dot SVG Reticle */}
            <svg viewBox="0 0 400 400" className="w-full h-full">
              {/* Outer lens curvature shadow ring */}
              <circle
                cx="200"
                cy="200"
                r="194"
                fill="none"
                stroke="rgba(16, 185, 129, 0.14)"
                strokeWidth="2"
              />
              {/* Thick Outer Post Bars (classic sniper heavy duplex outer edges) */}
              <line x1="0" y1="200" x2="105" y2="200" stroke="#0b0f14" strokeWidth="5" />
              <line x1="295" y1="200" x2="400" y2="200" stroke="#0b0f14" strokeWidth="5" />
              <line x1="200" y1="295" x2="200" y2="400" stroke="#0b0f14" strokeWidth="5" />
              <line x1="200" y1="0" x2="200" y2="95" stroke="#0b0f14" strokeWidth="4" />

              {/* Fine Inner Reticle Wires */}
              <line x1="105" y1="200" x2="295" y2="200" stroke="rgba(15, 23, 42, 0.92)" strokeWidth="1.2" />
              <line x1="200" y1="95" x2="200" y2="295" stroke="rgba(15, 23, 42, 0.92)" strokeWidth="1.2" />

              {/* Horizontal & Vertical Mil-Dot Ticks (-4 to +4 mil) */}
              {[-60, -45, -30, -15, 15, 30, 45, 60].map((off) => (
                <g key={off}>
                  <circle cx={200 + off} cy="200" r="1.9" fill="#0f172a" />
                  <circle cx="200" cy={200 + off} r="1.9" fill="#0f172a" />
                </g>
              ))}

              {/* Ballistic Drop Compensation (BDC) Lower Stadia Ticks */}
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

              {/* Stadiametric Rangefinder Curve (Lower Left) */}
              <path
                d="M 48 296 L 106 296 M 48 296 Q 76 266 106 254"
                fill="none"
                stroke="rgba(245, 158, 11, 0.65)"
                strokeWidth="1.4"
              />

              {/* Illuminated Central Precision Dot */}
              <circle cx="200" cy="200" r="2.1" fill="#ef4444" />
              {showHitmarker && (
                <path
                  d="M188 188L195 195M212 188L205 195M188 212L195 205M212 212L205 205"
                  stroke="#ef4444"
                  strokeWidth="2.4"
                />
              )}
            </svg>

            {/* Optical Scope Telemetry Badges inside lens edge */}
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
      <div className="relative z-10 flex items-start justify-between gap-2 sm:gap-4">
        {/* Top-Left: Stealth-Aware Radar (keeps Blackboxes AND Whitebox cave hidden!) + Secret Cards */}
        <div className="flex items-start gap-1.5 sm:gap-3 min-w-0">
          <div className="cryzen-hud-box w-16 h-16 sm:w-24 sm:h-24 md:w-28 md:h-28 rounded relative overflow-hidden shrink-0">
            <svg viewBox="-140 -140 280 280" className="w-full h-full">
              <circle cx="0" cy="0" r="136" fill="#0d141b" stroke="rgba(255,255,255,0.16)" strokeWidth="3" />
              <line x1="-140" y1="0" x2="140" y2="0" stroke="rgba(255,255,255,0.06)" strokeWidth="2" />
              <line x1="0" y1="-140" x2="0" y2="140" stroke="rgba(255,255,255,0.06)" strokeWidth="2" />
              {/* Radar only shows LOUD targets (vehicles, sprinting, gunfire) — crouching/hiding stays off radar! */}
              {players.map((p) => {
                if (p.id === localPlayerId || !p.alive) return null;
                if (p.vehicleId === 'none' && !p.isLoud) return null;
                return (
                  <circle
                    key={p.id}
                    cx={p.x}
                    cy={p.z}
                    r={p.vehicleId !== 'none' ? 8 : 5}
                    fill="#ef4444"
                  />
                );
              })}
              {/* Local Player Position */}
              <circle cx={hud.x} cy={hud.z} r="6.5" fill={hud.isStealthed ? '#34d399' : '#f59e0b'} />
            </svg>
            <span className="hidden sm:block absolute bottom-1 right-1.5 text-[10px] font-mono-tabular text-slate-400">
              {hud.x},{hud.z}
            </span>
          </div>

          <div className="space-y-2">
            <div className="cryzen-hud-box px-2 py-1 sm:px-3 sm:py-1.5 rounded flex items-center gap-2 sm:gap-3">
              <div>
                <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-400">Cards</div>
                <div className="font-mono-tabular text-sm sm:text-lg font-bold text-amber-400 leading-tight whitespace-nowrap">
                  {cardsCollected.length} / 20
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

            {/* Compact Killfeed */}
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

        {/* Top-Center: Compact Tactical Bearing Compass */}
        <div className="hidden sm:flex cryzen-hud-box px-3 py-1 rounded items-center gap-2 font-mono-tabular">
          <span className="text-[11px] font-bold text-amber-400">{heading.cardinal}</span>
          <span className="text-[11px] text-slate-300">{String(heading.degrees).padStart(3, '0')}°</span>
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

      {/* Exact Center Crosshair (hidden during full sniper optical scope) & Contextual Prompts */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center">
        {!isSniperOpticActive && (
          <svg viewBox="0 0 32 32" className="w-7 h-7">
            <circle cx="16" cy="16" r="1.6" fill="#f8fafc" />
            <path d="M16 5V11M16 21V27M5 16H11M21 16H27" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" />
            {showHitmarker && (
              <path d="M9 9L13 13M23 9L19 13M9 23L13 19M23 23L19 19" stroke="#ef4444" strokeWidth="2.2" />
            )}
          </svg>
        )}

        {respawning && (
          <div className="mt-6 bg-black/85 border border-rose-500/60 px-4 py-2 rounded text-sm font-display font-bold text-rose-400">
            ELIMINATED · RESPAWNING...
          </div>
        )}

        {!respawning && hud.nearbyBlackbox && (
          <div className="mt-8 bg-[#0d1117]/95 border border-amber-500/70 px-3.5 py-1.5 rounded text-xs font-semibold text-amber-300">
            Press [E] to Inspect {hud.nearbyBlackbox.codeName}
          </div>
        )}

        {!respawning && hud.nearWhitebox && (
          <div className="mt-8 bg-[#0d1117]/95 border border-white/70 px-3.5 py-1.5 rounded text-xs font-semibold text-white">
            Press [E] to Open Whitebox Sanctuary ({cardsCollected.length}/20 Cards)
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
          <div className="flex flex-wrap justify-end gap-1.5 max-w-[205px]">
            {hud.vehicleId === 'none' ? (
              <>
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
                <button
                  type="button"
                  onClick={() => { touchInputRef.current.adsTogglePressed = true; }}
                  className="cryzen-hud-box px-2.5 py-2 rounded text-[11px] font-bold text-sky-300"
                >
                  SCOPE
                </button>
              </>
            ) : !vehicleSpec.isKamikaze ? (
              <button
                type="button"
                onClick={() => { touchInputRef.current.secondaryFirePressed = true; }}
                className="cryzen-hud-box px-3 py-2.5 rounded text-xs font-bold text-sky-300 border-sky-400/50"
              >
                MISSILE ({hud.missileAmmo})
              </button>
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
          <div className="cryzen-hud-box p-2.5 sm:p-3 rounded w-44 sm:w-56 md:w-64 space-y-1.5 sm:space-y-2">
            <div className="flex items-baseline justify-between">
              <span className="text-[10px] sm:text-[11px] uppercase tracking-wider text-slate-400 truncate pr-1">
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
            {hud.vehicleId === 'none' ? (
              <>
                <div className="h-1 bg-black/60 rounded-sm overflow-hidden">
                  <div className="h-full bg-sky-400" style={{ width: `${hud.stamina}%` }} />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-400 pt-0.5">
                  <span className="flex items-center gap-1">
                    {hud.isStealthed && <EyeOff className="w-3 h-3 text-emerald-400" />}
                    <span className={hud.isStealthed ? 'text-emerald-400' : 'text-amber-300'}>
                      {hud.crouched ? 'CROUCH [C]' : hud.isStealthed ? 'STEALTH' : 'EXPOSED'}
                    </span>
                  </span>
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
              </div>
            )}
          </div>

          {/* Bottom-Center: Compact Weapon Bar (desktop) */}
          {hud.vehicleId === 'none' && (
            <div className="hidden lg:flex items-center gap-1 pointer-events-auto">
              {WEAPON_ORDER.map((wId) => {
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
                    <div className="text-[10px] font-mono-tabular opacity-75">[{w.slot}]</div>
                    <div className="text-[11px] font-semibold whitespace-nowrap">{w.name}</div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Bottom-Right: Ammo / Vehicle Weapon (tap on mobile to cycle weapons) */}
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
                      {hud.missileAmmo < hud.missileMax && (
                        <span className="text-[10px] text-slate-400">{hud.missileReloadPct}%</span>
                      )}
                      <span className="text-sky-300">
                        {hud.missileAmmo} / {hud.missileMax}
                      </span>
                    </div>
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
                      const idx = WEAPON_ORDER.indexOf(hud.weaponId);
                      onSelectWeapon(WEAPON_ORDER[(idx + 1) % WEAPON_ORDER.length]);
                    }}
                    className="lg:hidden pointer-events-auto text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/10 text-slate-200 border border-white/15"
                  >
                    SWAP
                  </button>
                  <div className="text-[11px] font-semibold text-amber-400">{weaponSpec.name}</div>
                </div>
                <div className="font-mono-tabular text-xl sm:text-2xl font-bold text-white leading-tight">
                  {hud.reloading ? (
                    <span className="text-sm text-amber-300">RELOADING...</span>
                  ) : (
                    <>
                      {hud.ammo} <span className="text-xs sm:text-sm text-slate-400">/ {hud.magSize}</span>
                    </>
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
