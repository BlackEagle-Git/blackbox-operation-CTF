import { useState } from 'react';
import {
  AlertTriangle,
  Download,
  Lock,
  Play,
  Shield,
  Smartphone,
  Square,
  Trash2,
  Trophy,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import {
  abbreviatePlayerName,
  ADMIN_VEHICLES,
  getCountryRespawnSpec,
  getCountrySpecialSpec,
  getCountryWeapons,
  SESSION_RULE_AGREEMENT,
  SKINS,
  VEHICLES,
  WEAPONS,
} from '../game/rules.ts';
import type {
  CountryCode,
  Gender,
  HighScoreEntry,
  MatchSessionInfo,
  PlayerProfile,
  VehicleId,
} from '../game/types.ts';

interface TitleScreenProps {
  profile: PlayerProfile;
  onChangeProfile: (next: PlayerProfile) => void;
  onDeploy: () => void;
  highScores: HighScoreEntry[];
  authEmail: string | null;
  onSignInGoogle: () => void;
  onSignOut: () => void;
  muted: boolean;
  onToggleMute: () => void;
  onResetHighScores?: () => Promise<boolean>;
  sessionInfo: MatchSessionInfo | null;
  acceptedRules: boolean;
  onChangeAcceptedRules: (accepted: boolean) => void;
  deployError: string;
  deploying?: boolean;
  onAdminStartSession?: () => Promise<void>;
  onAdminEndSession?: () => Promise<void>;
}

const COUNTRIES: Array<{ code: CountryCode; label: string }> = [
  { code: 'usa', label: 'USA' },
  { code: 'russia', label: 'Russia' },
  { code: 'china', label: 'China' },
  { code: 'algeria', label: 'Algeria' },
  { code: 'uk', label: 'UK' },
];

function FlagIcon({ country }: { country: CountryCode }) {
  if (country === 'usa') {
    return (
      <svg viewBox="0 0 24 16" className="w-5 h-3.5 shrink-0 rounded-[2px]">
        <rect width="24" height="16" fill="#b22234" />
        <rect y="2" width="24" height="2" fill="#fff" />
        <rect y="6" width="24" height="2" fill="#fff" />
        <rect y="10" width="24" height="2" fill="#fff" />
        <rect y="14" width="24" height="2" fill="#fff" />
        <rect width="10" height="9" fill="#3c3b6e" />
      </svg>
    );
  }
  if (country === 'russia') {
    return (
      <svg viewBox="0 0 24 16" className="w-5 h-3.5 shrink-0 rounded-[2px]">
        <rect width="24" height="5.3" fill="#ffffff" />
        <rect y="5.3" width="24" height="5.4" fill="#0039a6" />
        <rect y="10.7" width="24" height="5.3" fill="#d52b1e" />
      </svg>
    );
  }
  if (country === 'china') {
    return (
      <svg viewBox="0 0 24 16" className="w-5 h-3.5 shrink-0 rounded-[2px]">
        <rect width="24" height="16" fill="#de2910" />
        <circle cx="5.5" cy="5.5" r="2.2" fill="#ffde00" />
      </svg>
    );
  }
  if (country === 'algeria') {
    return (
      <svg viewBox="0 0 24 16" className="w-5 h-3.5 shrink-0 rounded-[2px]">
        <rect width="12" height="16" fill="#006233" />
        <rect x="12" width="12" height="16" fill="#ffffff" />
        <circle cx="12" cy="8" r="3.4" fill="#d21034" />
        <circle cx="13" cy="8" r="2.7" fill="#ffffff" />
        <circle cx="13.5" cy="8" r="0.9" fill="#d21034" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 16" className="w-5 h-3.5 shrink-0 rounded-[2px]">
      <rect width="24" height="16" fill="#012169" />
      <path d="M0 0L24 16M24 0L0 16" stroke="#fff" strokeWidth="2.5" />
      <path d="M12 0V16M0 8H24" stroke="#fff" strokeWidth="4" />
      <path d="M12 0V16M0 8H24" stroke="#c8102e" strokeWidth="2.2" />
    </svg>
  );
}

export function TitleScreen({
  profile,
  onChangeProfile,
  onDeploy,
  highScores,
  authEmail,
  onSignInGoogle,
  onSignOut,
  muted,
  onToggleMute,
  onResetHighScores,
  sessionInfo,
  acceptedRules,
  onChangeAcceptedRules,
  deployError,
  deploying,
  onAdminStartSession,
  onAdminEndSession,
}: TitleScreenProps) {
  const [adminPassInput, setAdminPassInput] = useState(profile.adminCode || '');
  const [adminError, setAdminError] = useState('');
  const [verifyingAdmin, setVerifyingAdmin] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resettingHall, setResettingHall] = useState(false);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [pwaDismissed, setPwaDismissed] = useState(false);
  const { canPromptInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();

  const isTypingAdmin = profile.fullName.trim().toLowerCase() === 'admin';
  const abbreviatedPreview = profile.isAdmin
    ? profile.displayName || '(Hidden Identity)'
    : abbreviatePlayerName(profile.fullName, false);
  const lockedCountry = !profile.isAdmin ? sessionInfo?.lockedCountry ?? null : null;
  const isBanned = !profile.isAdmin && Boolean(sessionInfo?.banned);
  const sessionEnded = !profile.isAdmin && sessionInfo !== null && !sessionInfo.active;
  const effectiveCountry = lockedCountry || profile.country;

  const handleNameChange = (val: string) => {
    const lower = val.trim().toLowerCase();
    onChangeProfile({
      ...profile,
      fullName: val,
      displayName: profile.isAdmin ? profile.displayName : abbreviatePlayerName(val, false),
      isAdmin: lower === 'admin' ? profile.isAdmin : false,
      vehicleId: lower === 'admin' ? profile.vehicleId : 'none',
    });
    setAdminError('');
  };

  const handleVerifyAdmin = async () => {
    setVerifyingAdmin(true);
    setAdminError('');
    try {
      const res = await fetch('/api/admin/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: adminPassInput }),
      });
      const data = await res.json();
      if (data.valid) {
        onChangeProfile({
          ...profile,
          isAdmin: true,
          adminCode: adminPassInput,
          displayName: '',
        });
      } else {
        setAdminError('Access code rejected.');
      }
    } catch {
      setAdminError('Unable to verify access code.');
    } finally {
      setVerifyingAdmin(false);
    }
  };

  const handleConfirmResetHall = async () => {
    if (!onResetHighScores) return;
    setResettingHall(true);
    await onResetHighScores();
    setResettingHall(false);
    setConfirmingReset(false);
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-3.5 sm:p-5 md:p-8 pointer-events-none overflow-y-auto">
      {/* Top Row: Bespoke SVG Emblem Lockup + Sound & Account */}
      <div className="flex items-center justify-between gap-2 sm:gap-4">
        <div className="pointer-events-auto shrink-0 flex items-center gap-2.5 bg-[#0b1018]/80 border border-white/10 px-2.5 py-1.5 rounded">
          <svg
            viewBox="0 0 285 74"
            className="w-[155px] sm:w-[215px] md:w-[255px] h-auto"
            aria-label="Blackbox Operation"
          >
            <rect x="2" y="8" width="52" height="52" rx="4" fill="#111827" stroke="#f59e0b" strokeWidth="2.5" />
            <circle cx="28" cy="34" r="14" fill="none" stroke="#f59e0b" strokeWidth="2" />
            <path d="M28 15V23M28 45V53M9 34H17M39 34H47" stroke="#f59e0b" strokeWidth="2" />
            <rect x="23" y="29" width="10" height="10" fill="#f59e0b" />
            <text
              x="68"
              y="36"
              fill="#f8fafc"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="700"
              fontSize="28"
              letterSpacing="2"
            >
              BLACKBOX
            </text>
            <text
              x="69"
              y="58"
              fill="#f59e0b"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="600"
              fontSize="16"
              letterSpacing="5.5"
            >
              OPERATION
            </text>
          </svg>
          <span
            data-testid="version-badge"
            className="hidden sm:inline-flex items-center px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 font-mono-tabular text-[11px] font-bold tracking-wider text-amber-300"
          >
            v1.1.0
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto shrink-0">
          {authEmail ? (
            <button
              type="button"
              onClick={onSignOut}
              className="cryzen-hud-box px-2.5 sm:px-3 py-2 text-xs font-medium text-slate-200 hover:border-amber-500/60 transition-colors flex items-center gap-1.5 sm:gap-2 rounded"
            >
              <UserCheck className="w-4 h-4 text-emerald-400" />
              <span className="max-w-[90px] sm:max-w-[140px] truncate">{authEmail}</span>
              <span className="hidden sm:inline text-slate-400">· Sign out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignInGoogle}
              className="cryzen-hud-box px-2.5 sm:px-3 py-2 text-xs font-medium text-slate-200 hover:border-amber-500/60 transition-colors rounded whitespace-nowrap"
            >
              <span className="hidden sm:inline">Save Progress with Google</span>
              <span className="sm:hidden">Sign In</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
            className="cryzen-hud-box w-9 h-9 flex items-center justify-center rounded text-slate-200 hover:border-amber-500/60 transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main Content: Left Deployment Loadout + Calm Center Forest Vista + Right High Scores */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-end justify-between gap-6 my-auto py-4">
        {/* Deployment Card */}
        <div className="cryzen-panel pointer-events-auto w-full max-w-[420px] rounded p-5 space-y-3.5">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-lg font-bold tracking-wide text-white">
                Operative Account
              </h2>
              <span
                data-testid="session-status-badge"
                className={`px-1.5 py-0.5 rounded border font-mono-tabular text-[10px] font-bold ${
                  sessionInfo?.active === false
                    ? 'bg-rose-500/15 border-rose-400/50 text-rose-300'
                    : 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                }`}
              >
                {sessionInfo?.active === false ? 'SESSION ENDED' : 'MATCH LIVE'}
              </span>
            </div>
            <span className="font-mono-tabular text-xs text-amber-400">
              {abbreviatedPreview}
            </span>
          </div>

          {!isInstalled && !pwaDismissed && (
            <div
              data-testid="pwa-install-banner"
              className="bg-[#090c11] border border-sky-500/45 rounded p-2.5 flex items-start justify-between gap-2.5"
            >
              <div className="flex items-start gap-2 min-w-0">
                <Smartphone className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <div className="text-[11px] leading-snug text-slate-200">
                  <div className="font-semibold text-sky-300">
                    Install App (Smooth Standalone Mode)
                  </div>
                  <p className="text-slate-400 mt-0.5">
                    {isIOS
                      ? 'Tap Share → "Add to Home Screen" before deploying to avoid browser & extension lag.'
                      : 'Install Blackbox Operation before deploying for dedicated standalone WebGL performance without browser extension lag.'}
                  </p>
                  {canPromptInstall && (
                    <button
                      type="button"
                      data-testid="pwa-install-btn"
                      onClick={() => { void promptInstall(); }}
                      className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-[11px] transition-colors"
                    >
                      <Download className="w-3 h-3" />
                      <span>Install App</span>
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Dismiss install tip"
                onClick={() => setPwaDismissed(true)}
                className="text-slate-500 hover:text-slate-200 p-0.5 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {isBanned && (
            <div
              data-testid="session-ban-alert"
              className="bg-rose-950/75 border border-rose-500 rounded p-3 flex items-start gap-2.5 text-xs text-rose-200"
            >
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-rose-300 uppercase tracking-wide">Banned From Match Session</div>
                <p className="mt-0.5 text-[11px] text-rose-200/90">
                  {sessionInfo?.banReason ||
                    'You attempted to create a new account while waiting for respawn / match end.'}
                </p>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="full-name-input" className="block text-xs font-medium text-slate-300">
              {profile.isAdmin
                ? 'Account Login (Admin)'
                : 'Operative Account Name (displayed above your head)'}
            </label>
            <input
              id="full-name-input"
              type="text"
              value={profile.fullName}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="Enter operative name (e.g. Debab Mohammed)"
              className="w-full bg-[#090c11] border border-white/15 rounded px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          {isTypingAdmin && !profile.isAdmin && (
            <div className="bg-[#090c11] border border-amber-500/40 rounded p-3 space-y-2">
              <label htmlFor="admin-code-input" className="block text-xs font-medium text-amber-400">
                Admin Authorization Code
              </label>
              <div className="flex gap-2">
                <input
                  id="admin-code-input"
                  type="password"
                  value={adminPassInput}
                  onChange={(e) => setAdminPassInput(e.target.value)}
                  placeholder="Enter access code"
                  className="flex-1 bg-[#0d1117] border border-white/15 rounded px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={handleVerifyAdmin}
                  disabled={verifyingAdmin}
                  className="px-3 py-1.5 bg-amber-500 text-slate-950 font-semibold text-xs rounded hover:bg-amber-400 transition-colors"
                >
                  {verifyingAdmin ? '...' : 'Unlock'}
                </button>
              </div>
              {adminError && <p className="text-xs text-rose-400">{adminError}</p>}
            </div>
          )}

          {profile.isAdmin && (
            <div className="bg-[#090c11] border border-amber-500/50 rounded p-3 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-400">
                <Shield className="w-3.5 h-3.5" />
                <span>Admin Mode Active</span>
              </div>
              <div className="space-y-1">
                <label htmlFor="admin-alias-input" className="block text-xs text-slate-300">
                  Disguise Callsign (optional, leave empty to hide overhead name)
                </label>
                <input
                  id="admin-alias-input"
                  type="text"
                  value={profile.displayName}
                  onChange={(e) => onChangeProfile({ ...profile, displayName: e.target.value })}
                  placeholder="Leave empty or enter alias"
                  className="w-full bg-[#0d1117] border border-white/15 rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="admin-vehicle-select" className="block text-xs text-slate-300">
                  Deploy Unit / Vehicle
                </label>
                <select
                  id="admin-vehicle-select"
                  value={profile.vehicleId}
                  onChange={(e) =>
                    onChangeProfile({ ...profile, vehicleId: e.target.value as VehicleId })
                  }
                  className="w-full bg-[#0d1117] border border-white/15 rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
                >
                  {ADMIN_VEHICLES.map((vid) => (
                    <option key={vid} value={vid}>
                      {VEHICLES[vid].name} ({VEHICLES[vid].maxHp} HP)
                    </option>
                  ))}
                </select>
              </div>

              {/* Admin Match Session Lifecycle Controls */}
              {(onAdminStartSession || onAdminEndSession) && (
                <div className="pt-1.5 border-t border-white/10 space-y-1.5">
                  <div className="text-[11px] text-slate-400">Match Session Control</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {onAdminStartSession && (
                      <button
                        type="button"
                        data-testid="admin-start-session-btn"
                        disabled={sessionBusy}
                        onClick={async () => {
                          setSessionBusy(true);
                          await onAdminStartSession();
                          setSessionBusy(false);
                        }}
                        className="flex items-center justify-center gap-1 px-2 py-1.5 rounded bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/30 text-[11px] font-semibold"
                      >
                        <Play className="w-3 h-3" />
                        <span>Create Session</span>
                      </button>
                    )}
                    {onAdminEndSession && (
                      <button
                        type="button"
                        data-testid="admin-end-session-btn"
                        disabled={sessionBusy}
                        onClick={async () => {
                          setSessionBusy(true);
                          await onAdminEndSession();
                          setSessionBusy(false);
                        }}
                        className="flex items-center justify-center gap-1 px-2 py-1.5 rounded bg-rose-500/20 border border-rose-500/50 text-rose-300 hover:bg-rose-500/30 text-[11px] font-semibold"
                      >
                        <Square className="w-3 h-3" />
                        <span>End Session</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {onResetHighScores && (
                <div className="pt-1 border-t border-white/10 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">Hall of Operatives DB</span>
                  {confirmingReset ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleConfirmResetHall}
                        disabled={resettingHall}
                        className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold transition-colors"
                      >
                        {resettingHall ? 'Clearing...' : 'Confirm Reset'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingReset(false)}
                        className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-slate-300 text-[11px]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="admin-reset-hall-btn"
                      onClick={() => setConfirmingReset(true)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-rose-500/15 border border-rose-500/45 text-rose-300 hover:bg-rose-500/25 text-[11px] font-semibold transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Reset Hall</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Gender Selector */}
          <div className="grid grid-cols-2 gap-2">
            {(['male', 'female'] as Gender[]).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => onChangeProfile({ ...profile, gender: g })}
                className={`py-2 px-3 rounded text-xs font-semibold border transition-colors ${
                  profile.gender === g
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-[#090c11] text-slate-300 border-white/12 hover:border-white/30'
                }`}
              >
                {g === 'male' ? 'Armed Male' : 'Armed Female'}
              </button>
            ))}
          </div>

          {/* Nation / Arm Flag Skin Selector (Locked once chosen per session for non-admins) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-300">
              <span>Military Uniform &amp; National Arsenal</span>
              {lockedCountry && (
                <span className="inline-flex items-center gap-1 text-[10px] font-mono-tabular text-amber-300">
                  <Lock className="w-3 h-3" />
                  <span>LOCKED ({lockedCountry.toUpperCase()})</span>
                </span>
              )}
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {COUNTRIES.map((c) => {
                const isSelected = effectiveCountry === c.code;
                const isDisabled = Boolean(lockedCountry && lockedCountry !== c.code);
                return (
                  <button
                    key={c.code}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => onChangeProfile({ ...profile, country: c.code })}
                    title={isDisabled ? 'Military force locked for this game session' : SKINS[c.code].label}
                    className={`flex flex-col items-center gap-1 py-2 px-1 rounded border text-[11px] font-medium transition-colors ${
                      isSelected
                        ? 'bg-white/12 border-amber-500 text-white'
                        : isDisabled
                        ? 'bg-[#090c11]/40 border-white/5 text-slate-600 cursor-not-allowed'
                        : 'bg-[#090c11] border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <FlagIcon country={c.code} />
                    <span>{c.label}</span>
                  </button>
                );
              })}
            </div>
            <div
              data-testid="country-arsenal-preview"
              className="bg-[#090c11] border border-white/10 rounded px-2.5 py-1.5 text-[11px] text-slate-300 leading-relaxed"
            >
              <span className="text-amber-400 font-semibold">Arsenal: </span>
              <span>
                {getCountryWeapons(effectiveCountry)
                  .map((wId) => WEAPONS[wId].name)
                  .join(' · ')}
              </span>
              {(() => {
                const sp = getCountrySpecialSpec(effectiveCountry);
                const resp = getCountryRespawnSpec(effectiveCountry);
                const cdLabel =
                  sp.cooldownMs >= 60000
                    ? `${Math.round(sp.cooldownMs / 60000)}m CD`
                    : `${Math.round(sp.cooldownMs / 1000)}s CD`;
                return (
                  <>
                    <div className="text-sky-300 font-medium pt-0.5">
                      Special [G]: {sp.label} ({cdLabel}) · {sp.description}
                    </div>
                    <div className="text-slate-400 text-[10px]">
                      Respawn Countdown: {resp.seconds}s
                      {resp.message ? ` — "${resp.message}"` : ''}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {!profile.isAdmin && (
            <label className="flex items-start gap-2.5 bg-[#090c11] border border-white/12 rounded p-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                data-testid="session-rules-checkbox"
                checked={acceptedRules}
                onChange={(e) => onChangeAcceptedRules(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-amber-500 rounded shrink-0"
              />
              <span className="text-[11px] leading-snug text-slate-200">
                {SESSION_RULE_AGREEMENT}
              </span>
            </label>
          )}

          {deployError && (
            <p data-testid="deploy-error-msg" className="text-xs font-medium text-rose-400">
              {deployError}
            </p>
          )}

          <button
            type="button"
            data-start="true"
            disabled={isBanned || sessionEnded || deploying}
            onClick={onDeploy}
            className="w-full py-3 px-4 rounded bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 active:translate-y-px text-slate-950 font-display font-bold text-base tracking-wider uppercase transition-all"
          >
            {deploying
              ? 'Verifying Session...'
              : isBanned
              ? 'Banned From Session'
              : sessionEnded
              ? 'Waiting For Admin Session'
              : 'Deploy to Forest'}
          </button>
        </div>

        {/* High Score Table (Desktop right-hand corner, compact) */}
        <div className="cryzen-panel pointer-events-auto hidden md:block w-[320px] rounded p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <div className="flex items-center gap-2 text-sm font-display font-bold text-white">
              <Trophy className="w-4 h-4 text-amber-400" />
              <span>Hall of Operatives</span>
            </div>
            {profile.isAdmin && onResetHighScores ? (
              confirmingReset ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleConfirmResetHall}
                    disabled={resettingHall}
                    className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold"
                  >
                    {resettingHall ? '...' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingReset(false)}
                    className="px-1.5 py-0.5 rounded bg-white/10 text-slate-300 text-[11px]"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingReset(true)}
                  title="Reset Hall of Operatives database"
                  className="flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-rose-300 hover:bg-rose-500/25 text-[11px] font-semibold transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )
            ) : (
              <span className="text-xs text-slate-400">Top Scores</span>
            )}
          </div>
          {highScores.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              No Whitebox Laptop victories recorded yet. Be the first Prince of the Game.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[210px] overflow-y-auto">
              {highScores.slice(0, 7).map((entry, idx) => (
                <div
                  key={`${entry.playerName}-${idx}`}
                  className="flex items-center justify-between text-xs py-1 border-b border-white/5 last:border-none"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-tabular text-slate-500 w-4">{idx + 1}.</span>
                    <span className="truncate text-slate-100 font-medium">{entry.playerName}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono-tabular shrink-0">
                    <span className="text-slate-400">{entry.cardsCollected}/20</span>
                    <span className="text-amber-400 font-semibold">{entry.score}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Single flat control-hint line in bottom safe margin */}
      <div className="flex justify-center">
        <div className="bg-[#0b1018]/80 border border-white/10 px-3.5 py-1 rounded text-center text-xs text-slate-200 tracking-wide">
          WASD Move · Mouse Aim &amp; Fire · RMB Scope · 1–8 Weapons · G Country Special · E Inspect Box
        </div>
      </div>
    </div>
  );
}
