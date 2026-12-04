import { useState } from 'react';
import { Flag, Play, RotateCcw, Shield, Square, Trash2, Trophy } from 'lucide-react';
import { ADMIN_VEHICLES, VEHICLES } from '../game/rules.ts';
import type { HighScoreEntry, VehicleId } from '../game/types.ts';

interface PauseModalProps {
  isAdmin: boolean;
  adminAlias: string;
  adminVehicle: VehicleId;
  onAdminReconfigure: (alias: string, vehicleId: VehicleId) => void;
  onResetHighScores?: () => Promise<boolean>;
  onAdminStartSession?: () => Promise<void>;
  onAdminEndSession?: () => Promise<void>;
  onResume: () => void;
  onReturnTitle: () => void;
}

export function PauseModal({
  isAdmin,
  adminAlias,
  adminVehicle,
  onAdminReconfigure,
  onResetHighScores,
  onAdminStartSession,
  onAdminEndSession,
  onResume,
  onReturnTitle,
}: PauseModalProps) {
  const [alias, setAlias] = useState(adminAlias);
  const [vehicle, setVehicle] = useState<VehicleId>(adminVehicle);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [sessionBusy, setSessionBusy] = useState(false);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/70">
      <div className="cryzen-panel w-full max-w-md rounded p-6 space-y-4">
        <div className="border-b border-white/10 pb-3">
          <h2 className="font-display text-2xl font-bold text-white">Operation Paused</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            The forest &amp; UDL campus battle continues in real time until the Whitebox Laptop opens.
          </p>
        </div>

        {isAdmin && (
          <div className="bg-[#090c11] border border-amber-500/40 rounded p-3 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-400">
              <Shield className="w-3.5 h-3.5" />
              <span>Admin Reconfigure</span>
            </div>
            <input
              type="text"
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder="Disguise callsign (or empty)"
              className="w-full bg-[#0d1117] border border-white/15 rounded px-2.5 py-1.5 text-xs text-white"
            />
            <select
              value={vehicle}
              onChange={(e) => setVehicle(e.target.value as VehicleId)}
              className="w-full bg-[#0d1117] border border-white/15 rounded px-2.5 py-1.5 text-xs text-white"
            >
              {ADMIN_VEHICLES.map((vid) => (
                <option key={vid} value={vid}>
                  {VEHICLES[vid].name} ({VEHICLES[vid].maxHp} HP)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onAdminReconfigure(alias, vehicle)}
              className="w-full py-1.5 bg-amber-500/20 border border-amber-500/60 text-amber-300 text-xs font-semibold rounded hover:bg-amber-500/30"
            >
              Apply Callsign / Vehicle
            </button>
            {(onAdminStartSession || onAdminEndSession) && (
              <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-white/10">
                {onAdminStartSession && (
                  <button
                    type="button"
                    disabled={sessionBusy}
                    onClick={async () => {
                      setSessionBusy(true);
                      await onAdminStartSession();
                      setSessionBusy(false);
                    }}
                    className="flex items-center justify-center gap-1 py-1.5 rounded bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/30 text-[11px] font-semibold"
                  >
                    <Play className="w-3 h-3" />
                    <span>New Session</span>
                  </button>
                )}
                {onAdminEndSession && (
                  <button
                    type="button"
                    disabled={sessionBusy}
                    onClick={async () => {
                      setSessionBusy(true);
                      await onAdminEndSession();
                      setSessionBusy(false);
                    }}
                    className="flex items-center justify-center gap-1 py-1.5 rounded bg-rose-500/20 border border-rose-500/50 text-rose-300 hover:bg-rose-500/30 text-[11px] font-semibold"
                  >
                    <Square className="w-3 h-3" />
                    <span>End Session</span>
                  </button>
                )}
              </div>
            )}
            {onResetHighScores && (
              <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">Hall of Operatives DB</span>
                {confirmReset ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        setResetting(true);
                        await onResetHighScores();
                        setResetting(false);
                        setConfirmReset(false);
                      }}
                      disabled={resetting}
                      className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold"
                    >
                      {resetting ? 'Clearing...' : 'Confirm Reset'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="px-2 py-1 rounded bg-white/10 text-slate-300 text-[11px]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded bg-rose-500/15 border border-rose-500/45 text-rose-300 hover:bg-rose-500/25 text-[11px] font-semibold"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Reset Hall</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className="space-y-2">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold rounded transition-colors"
          >
            Resume Combat
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="w-full py-2.5 bg-white/5 hover:bg-white/10 text-slate-200 font-semibold text-sm rounded border border-white/12 transition-colors"
          >
            Return to Title
          </button>
        </div>
      </div>
    </div>
  );
}

interface VictoryModalProps {
  winnerName: string;
  winnerCountry: string;
  score: number;
  kills: number;
  cardsCollected: number;
  highScores: HighScoreEntry[];
  onPlayAgain: () => void;
  onReturnTitle: () => void;
}

export function VictoryModal({
  winnerName,
  winnerCountry,
  score,
  kills,
  cardsCollected,
  highScores,
  onPlayAgain,
  onReturnTitle,
}: VictoryModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/75">
      <div className="cryzen-panel w-full max-w-lg rounded p-6 space-y-5">
        <div className="text-center space-y-2 border-b border-white/10 pb-4">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded bg-amber-500/20 border border-amber-500/60 text-amber-400">
            <Flag className="w-6 h-6" />
          </div>
          <div className="text-xs font-mono-tabular uppercase tracking-widest text-amber-400">
            Whitebox Laptop Unlocked · EEDIS Lab Flag Raised
          </div>
          <h2 className="font-display text-3xl font-bold text-white">
            THE PRINCE OF THE GAME
          </h2>
          <p className="text-sm text-slate-300">
            <span className="font-semibold text-amber-300">{winnerName}</span> ({winnerCountry.toUpperCase()}) unlocked all 20 Military Secret Cards.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="bg-[#090c11] border border-white/10 rounded p-3">
            <div className="text-[11px] text-slate-400">Your Score</div>
            <div className="font-mono-tabular text-xl font-bold text-amber-400">{score}</div>
          </div>
          <div className="bg-[#090c11] border border-white/10 rounded p-3">
            <div className="text-[11px] text-slate-400">Eliminations</div>
            <div className="font-mono-tabular text-xl font-bold text-white">{kills}</div>
          </div>
          <div className="bg-[#090c11] border border-white/10 rounded p-3">
            <div className="text-[11px] text-slate-400">Cards</div>
            <div className="font-mono-tabular text-xl font-bold text-emerald-400">{cardsCollected}/20</div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            <span>High Score Table</span>
          </div>
          <div className="bg-[#090c11] border border-white/10 rounded p-2.5 max-h-36 overflow-y-auto space-y-1">
            {highScores.slice(0, 5).map((h, i) => (
              <div key={`${h.playerName}-${i}`} className="flex justify-between text-xs py-0.5">
                <span className="text-slate-200">{i + 1}. {h.playerName}</span>
                <span className="font-mono-tabular text-amber-400">{h.score} pts</span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold rounded flex items-center justify-center gap-2 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Play Again</span>
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="px-4 py-2.5 bg-white/5 hover:bg-white/10 text-slate-200 text-sm font-semibold rounded border border-white/12"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
}
