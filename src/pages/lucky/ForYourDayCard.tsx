/**
 * Wireframe 11: "Likely on your mind today" — up to 3 fact-backed acts with provenance,
 * clear windows, Rahu Kaal caution, "Not this" dismiss, or 5 week-focus chips when no facts exist.
 */
import { clock } from '../../lib/luckyApi';
import type { ForYourDayBlock, WeekFocusTopic } from '../../lib/panchangApi';
import { card, Marker, span } from './panchangParts';

export interface ForYourDayCardProps {
  forYourDay: ForYourDayBlock | null | undefined;
  onDismiss?: (act: string) => Promise<void>;
  onSeed?: (topic: WeekFocusTopic) => Promise<void>;
  onManagePlans?: () => void;
  busy?: boolean;
}

const WEEK_TOPICS: Array<{ id: WeekFocusTopic; label: string }> = [
  { id: 'work', label: 'Work' },
  { id: 'purchase', label: 'A purchase' },
  { id: 'journey', label: 'A journey' },
  { id: 'study', label: 'Study' },
  { id: 'none', label: 'Nothing new' },
];

export default function ForYourDayCard({
  forYourDay,
  onDismiss,
  onSeed,
  onManagePlans,
  busy = false,
}: ForYourDayCardProps) {
  if (!forYourDay) {
    if (!onManagePlans) return null;
    return (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onManagePlans}
          data-testid="manage-plans-btn"
          className="min-h-[44px] rounded-full border border-white/15 px-4 text-sm font-medium text-white/80 hover:bg-white/5"
        >
          Manage plans
        </button>
      </div>
    );
  }

  const items = forYourDay.items.slice(0, 3);
  const showEmptyPrompt = items.length === 0 && forYourDay.askFocus && !forYourDay.closedNote;

  return (
    <section className={`${card} p-5`} data-testid="for-your-day" aria-label="Likely on your mind today">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">
          {showEmptyPrompt ? 'What are you beginning this week?' : 'Likely on your mind today'}
        </h3>
        {onManagePlans && (
          <button
            type="button"
            onClick={onManagePlans}
            data-testid="manage-plans-btn"
            className="min-h-[44px] rounded-full border border-white/15 px-4 text-sm font-medium text-amber-300 hover:bg-white/5"
          >
            Manage plans
          </button>
        )}
      </div>

      {forYourDay.closedNote && (
        <p className="mt-2 border-l-2 border-amber-400 pl-3 text-sm leading-relaxed text-white/80" data-testid="for-your-day-closed">
          {forYourDay.closedNote}
        </p>
      )}

      {items.length > 0 && (
        <ul className="mt-3 divide-y divide-white/10">
          {items.map((item) => (
            <li key={item.act} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-1 last:pb-0" data-testid={`for-your-day-${item.act}`}>
              <div className="min-w-[12rem] flex-1 space-y-1">
                <p className="font-semibold">{item.label}</p>
                <p className="text-xs text-white/60">{item.reason}</p>
                {item.planned && (
                  <p className="flex items-center gap-2 text-sm">
                    <Marker shubh={item.clear} />
                    <span>
                      Planned: {item.planned.windowName}, {clock(item.planned.from)} – {clock(item.planned.to)}
                    </span>
                  </p>
                )}
                {item.windows.map((w, idx) => (
                  <p key={`${w.name}-${idx}`} className="flex items-center gap-2 text-sm">
                    <Marker shubh />
                    <span>
                      {w.name}, {span(w)}
                    </span>
                  </p>
                ))}
                {item.caution && (
                  <p className="flex items-center gap-2 text-sm text-white/80">
                    <Marker shubh={false} />
                    <span>{item.caution}</span>
                  </p>
                )}
              </div>
              {onDismiss && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onDismiss(item.act)}
                  aria-label={`Not this: ${item.label}`}
                  className="min-h-[44px] shrink-0 rounded-full border border-white/15 px-3.5 text-sm text-white/75 hover:bg-white/5 disabled:opacity-50"
                >
                  Not this
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {showEmptyPrompt && onSeed && (
        <div className="mt-3 flex flex-wrap gap-2" data-testid="for-your-day-focus">
          {WEEK_TOPICS.map((t) => (
            <button
              key={t.id}
              type="button"
              disabled={busy}
              onClick={() => void onSeed(t.id)}
              className="min-h-[44px] rounded-full border border-white/15 bg-white/5 px-4 text-sm font-medium hover:border-amber-400/60 disabled:opacity-50"
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {items.length === 0 && !showEmptyPrompt && !forYourDay.closedNote && (
        <p className="mt-2 text-sm text-white/65">Nothing planned for today. Tap Manage plans to add a Sankalpa.</p>
      )}
    </section>
  );
}
