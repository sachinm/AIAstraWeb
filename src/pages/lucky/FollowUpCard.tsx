/**
 * Wireframe 8: "How did it go?" — quiet inline card on Aaj (never a modal/popup),
 * asking once about a past remembered beginning with 4 outcome chips.
 */
import type { BeginningOutcome, PendingFollowUp } from '../../lib/panchangApi';
import { card } from './panchangParts';

export interface FollowUpCardProps {
  followUp: PendingFollowUp;
  onOutcome: (id: string, outcome: Exclude<BeginningOutcome, 'pending'>) => Promise<void>;
  busy?: boolean;
}

const OUTCOMES: Array<{ id: Exclude<BeginningOutcome, 'pending'>; label: string }> = [
  { id: 'well', label: 'Well' },
  { id: 'not_as_hoped', label: 'Not as hoped' },
  { id: 'skipped', label: 'I did not do it' },
  { id: 'opt_out', label: 'Do not ask' },
];

export default function FollowUpCard({ followUp, onOutcome, busy = false }: FollowUpCardProps) {
  return (
    <section className={`${card} border-amber-400/30 p-5`} data-testid="follow-up-card" aria-label="How did it go?">
      <p className="text-xs uppercase tracking-wide text-amber-300">Following up</p>
      <p className="mt-1 text-base leading-relaxed">{followUp.prompt}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {OUTCOMES.map((o) => (
          <button
            key={o.id}
            type="button"
            disabled={busy}
            onClick={() => void onOutcome(followUp.id, o.id)}
            className="min-h-[44px] rounded-full border border-white/15 bg-white/5 px-4 text-sm font-medium hover:border-amber-400/60 disabled:opacity-50"
          >
            {o.label}
          </button>
        ))}
      </div>
    </section>
  );
}
