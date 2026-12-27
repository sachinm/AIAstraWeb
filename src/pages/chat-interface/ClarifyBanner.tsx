import React, { useEffect } from 'react';
import { Sparkles, X, ShieldAlert } from 'lucide-react';
import type { ClarifyBannerChip } from '../UserData';
import type { ClarifyBannerState } from './readingUi';

export interface ClarifyBannerProps {
  banner: ClarifyBannerState;
  selectedChips: ClarifyBannerChip[];
  hasEditedDraft: boolean;
  busy?: boolean;
  onToggleChip: (chip: ClarifyBannerChip) => void;
  onApply: () => void;
  onIgnore: () => void;
  onSafetyAnswer: (value: string) => void;
}

/**
 * Non-blocking, dismissible helper `<div>` rendered directly above the prompt `<textarea>`
 * (docs/reading-engine/98). Never blocks a user from ignoring the suggestion and sending as-is,
 * except for the mandatory non-dismissible `child_age` safety gate.
 */
const ClarifyBanner: React.FC<ClarifyBannerProps> = ({
  banner,
  selectedChips,
  hasEditedDraft,
  busy = false,
  onToggleChip,
  onApply,
  onIgnore,
  onSafetyAnswer,
}) => {
  useEffect(() => {
    if (banner.kind !== 'suggest' || busy) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onIgnore();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [banner.kind, busy, onIgnore]);

  if (banner.kind === 'safety_gate') {
    return (
      <div
        data-test-id="clarify-banner"
        data-banner-kind="safety_gate"
        role="status"
        aria-live="polite"
        className="mb-2 rounded-xl border border-amber-400/40 bg-slate-900/95 px-3.5 py-2.5 text-sm text-slate-100 shadow-lg backdrop-blur-md"
      >
        <div className="flex items-start gap-2">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-2">
            <p data-test-id="clarify-banner-question" className="text-sm font-medium text-amber-100 leading-snug">
              {banner.question}
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Age confirmation options">
              {banner.chips.map((chip) => (
                <button
                  key={chip.value}
                  type="button"
                  data-test-id="clarify-banner-safety-chip"
                  disabled={busy}
                  onClick={() => onSafetyAnswer(chip.value)}
                  className="min-h-[36px] max-sm:min-h-[44px] rounded-full border border-amber-300/50 bg-amber-400/15 px-3.5 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-400/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 disabled:opacity-50 transition-colors"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const canApply = selectedChips.length > 0 || hasEditedDraft;
  const isChipSelected = (chip: ClarifyBannerChip) =>
    selectedChips.some((c) => c.slot === chip.slot && c.value === chip.value);

  return (
    <div
      data-test-id="clarify-banner"
      data-banner-kind="suggest"
      className="mb-2 rounded-xl border border-amber-400/30 bg-slate-900/90 px-3.5 py-2.5 text-sm text-slate-100 shadow-lg backdrop-blur-md"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2" role="status" aria-live="polite">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-300/90">
              Quick tip before we read
            </p>
            <p data-test-id="clarify-banner-suggestion" className="mt-0.5 text-sm text-slate-100 leading-snug">
              {banner.suggestion}
            </p>
          </div>
        </div>
        <button
          type="button"
          data-test-id="clarify-banner-close"
          disabled={busy}
          onClick={onIgnore}
          aria-label="Ignore suggestion and ask now"
          className="flex min-h-[32px] min-w-[32px] max-sm:min-h-[44px] max-sm:min-w-[44px] shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 disabled:opacity-50 transition-colors"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {banner.chips.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Optional quick details">
          {banner.chips.map((chip) => {
            const pressed = isChipSelected(chip);
            return (
              <button
                key={`${chip.slot}-${chip.value}`}
                type="button"
                data-test-id="clarify-banner-chip"
                aria-pressed={pressed}
                disabled={busy}
                onClick={() => onToggleChip(chip)}
                className={`min-h-[32px] max-sm:min-h-[44px] rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 disabled:opacity-50 ${
                  pressed
                    ? 'border-amber-300 bg-amber-400/25 text-amber-50'
                    : 'border-white/20 bg-white/5 text-slate-200 hover:border-amber-300/50 hover:bg-amber-300/10'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-400">
          Pick an option, add detail below, or skip straight to your reading.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-test-id="clarify-banner-ignore"
            disabled={busy}
            onClick={onIgnore}
            className={`min-h-[32px] max-sm:min-h-[44px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 disabled:opacity-50 ${
              canApply
                ? 'border border-white/20 text-slate-200 hover:bg-white/10'
                : 'bg-amber-500/90 text-slate-950 hover:bg-amber-400'
            }`}
          >
            Ignore &amp; ask now
          </button>
          <button
            type="button"
            data-test-id="clarify-banner-apply"
            disabled={busy || !canApply}
            onClick={onApply}
            className="min-h-[32px] max-sm:min-h-[44px] rounded-lg bg-gradient-to-r from-purple-600 to-pink-600 px-3 py-1.5 text-xs font-medium text-white hover:from-purple-500 hover:to-pink-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300 disabled:cursor-not-allowed disabled:opacity-40 transition-colors"
          >
            Ask with details
          </button>
        </div>
      </div>
    </div>
  );
};

export default ClarifyBanner;
