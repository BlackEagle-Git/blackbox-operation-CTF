import { useState } from 'react';
import { Check, Copy, KeyRound, Lock, X } from 'lucide-react';
import type { BlackboxChallengePublic } from '../game/types.ts';

interface BlackboxModalProps {
  box: BlackboxChallengePublic;
  alreadyCollected: boolean;
  onSubmitKey: (boxId: number, key: string) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

export function BlackboxModal({
  box,
  alreadyCollected,
  onSubmitKey,
  onClose,
}: BlackboxModalProps) {
  const [keyInput, setKeyInput] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [isError, setIsError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(box.payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setStatusMsg('Copy manually from the cipher block below.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyInput.trim()) return;
    setSubmitting(true);
    setStatusMsg('');
    const result = await onSubmitKey(box.id, keyInput.trim());
    setSubmitting(false);
    if (result.ok) {
      setIsError(false);
      setStatusMsg('Military Secret Card extracted and added to your dossier.');
    } else {
      setIsError(true);
      setStatusMsg(result.error || 'Incorrect secret key.');
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/70">
      <div className="cryzen-panel w-full max-w-2xl rounded p-6 space-y-4">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-3">
          <div>
            <div className="text-xs font-mono-tabular text-amber-400">
              {box.codeName} · {box.sectorHint}
            </div>
            <h2 className="font-display text-xl font-bold text-white mt-0.5">
              {box.cipherType}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Blackbox"
            className="w-8 h-8 rounded bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">{box.prompt}</p>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">
              Encrypted Transmission (Crack Externally)
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 text-xs text-amber-400 hover:text-amber-300 font-medium"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Ciphertext'}</span>
            </button>
          </div>
          <pre className="bg-[#090c11] border border-white/12 rounded p-3 text-xs font-mono text-emerald-300 overflow-x-auto max-h-48 whitespace-pre-wrap break-all select-text">
            {box.payload}
          </pre>
        </div>

        {alreadyCollected ? (
          <div className="bg-emerald-950/50 border border-emerald-500/40 rounded p-3 text-sm text-emerald-300 flex items-center gap-2">
            <KeyRound className="w-4 h-4 shrink-0" />
            <span>Military Secret Card #{box.id} already extracted from this Blackbox.</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-2">
            <label htmlFor="cipher-key-input" className="block text-xs font-medium text-slate-300">
              Submit Cracked Secret Key at {box.codeName}
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="cipher-key-input"
                  type="text"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="BBX..."
                  className="w-full bg-[#090c11] border border-white/15 rounded pl-9 pr-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm rounded transition-colors whitespace-nowrap"
              >
                {submitting ? 'Verifying...' : 'Unlock Card'}
              </button>
            </div>
          </form>
        )}

        {statusMsg && (
          <p className={`text-xs font-medium ${isError ? 'text-rose-400' : 'text-emerald-400'}`}>
            {statusMsg}
          </p>
        )}
      </div>
    </div>
  );
}
