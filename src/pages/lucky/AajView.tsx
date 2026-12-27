/** Aaj: the Hindu day, its ruling, what runs now, the daily timings in order, and the day for this person. */
import { clock } from '../../lib/luckyApi';
import type {
  BeginningOutcome,
  ForYou,
  ForYourDayBlock,
  PanchangDay,
  PendingFollowUp,
  WeekFocusTopic,
} from '../../lib/panchangApi';
import AlmanacBand from './AlmanacBand';
import FollowUpCard from './FollowUpCard';
import ForYourDayCard from './ForYourDayCard';
import { card, HinduHeading, Marker, span, TimePill } from './panchangParts';

export interface AajViewProps {
  day: PanchangDay;
  onOpen: (view: 'panchang' | 'masa') => void;
  onAddBirth?: () => void;
  onSetBirthTime?: () => void;
  forYourDay?: ForYourDayBlock | null;
  pendingFollowUp?: PendingFollowUp | null;
  onDismissForYourDay?: (act: string) => Promise<void>;
  onSeedForYourDay?: (topic: WeekFocusTopic) => Promise<void>;
  onOutcomeFollowUp?: (id: string, outcome: Exclude<BeginningOutcome, 'pending'>) => Promise<void>;
  onManagePlans?: () => void;
  actionBusy?: boolean;
  isToday?: boolean;
}

function runningNow(day: PanchangDay) {
  const t = day.nowMin;
  if (t === null) return null;
  const inside = (s: { from: number; to: number }) => t >= s.from && t < s.to;
  // the order the server lists restraints in: Rahu Kaal speaks before any other
  const bad = day.timings.filter((x) => !x.shubh && inside(x)).sort((a, b) => Number(b.key === 'rahu_kaal') - Number(a.key === 'rahu_kaal'))[0];
  if (bad) return { name: bad.name, line: bad.key === 'rahu_kaal' ? 'Begin nothing.' : 'Begin nothing auspicious.', until: bad.to, shubh: false };
  const good = day.begin.find(inside);
  if (good) return { name: good.name, line: 'A time to begin.', until: good.to, shubh: true };
  const cho = day.choghadiya.find(inside);
  return cho ? { name: `${cho.name} Choghadiya`, line: `${cho.note}.`, until: cho.to, shubh: null } : null;
}

export default function AajView({
  day,
  onOpen,
  onAddBirth,
  onSetBirthTime,
  forYourDay,
  pendingFollowUp,
  onDismissForYourDay,
  onSeedForYourDay,
  onOutcomeFollowUp,
  onManagePlans,
  actionBusy = false,
  isToday,
}: AajViewProps) {
  const now = runningNow(day);
  const abhijit = day.timings.find((t) => t.key === 'abhijit') ?? null;
  const rahuKaal = day.timings.find((t) => t.key === 'rahu_kaal') ?? null;

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="space-y-5">
        <section className={`${card} p-5 sm:p-6`}>
          <HinduHeading day={day} />
          <p className="mt-4 border-l-2 border-amber-400 pl-4 text-lg leading-relaxed" data-testid="ruling">
            {day.ruling.line}
          </p>
          {day.monthNote && <p className="mt-3 text-sm leading-relaxed text-white/70">{day.monthNote}</p>}
          <button type="button" onClick={() => onOpen('panchang')} className="mt-3 min-h-[44px] text-sm font-medium text-amber-300 underline underline-offset-4">
            The five limbs and what they signify
          </button>

          {(now || abhijit || rahuKaal) && (
            <div
              className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-xs lg:hidden"
              data-testid="now-key-spans"
              aria-label="Now and key spans"
            >
              {now && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 font-medium">
                  <span aria-hidden className={`h-2 w-2 rounded-full ${now.shubh === null ? 'bg-white/40' : now.shubh ? 'bg-emerald-500' : 'bg-red-500'}`} />
                  Now: {now.name}
                </span>
              )}
              {abhijit && (
                <TimePill shubh={abhijit.held ? null : true}>
                  {abhijit.held ? `Abhijit (${abhijit.held.toLowerCase()})` : `Abhijit ${span(abhijit)}`}
                </TimePill>
              )}
              {rahuKaal && <TimePill shubh={false}>Rahu Kaal {span(rahuKaal)}</TimePill>}
            </div>
          )}
        </section>

        <AlmanacBand day={day} isToday={isToday} />

        {pendingFollowUp && onOutcomeFollowUp && (
          <FollowUpCard followUp={pendingFollowUp} onOutcome={onOutcomeFollowUp} busy={actionBusy} />
        )}

        <ForYourDayCard
          forYourDay={forYourDay}
          onDismiss={onDismissForYourDay}
          onSeed={onSeedForYourDay}
          onManagePlans={onManagePlans}
          busy={actionBusy}
        />

        <section className={card} aria-labelledby="timings-h">
          <h3 id="timings-h" className="border-b border-white/10 px-5 py-4 text-lg font-semibold">
            Daily Timings
          </h3>
          <ul>
            {day.timings.map((t, i) => (
              <li key={`${t.key}${i}`} className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-white/10 px-5 py-3 last:border-0" data-testid={`timing-${t.key}`}>
                <Marker shubh={t.held ? null : t.shubh} />
                <div className="min-w-[12rem] flex-1">
                  <p className="font-semibold">{t.name}</p>
                  <p className="text-sm leading-relaxed text-white/60">{t.how}</p>
                  {t.held && <p className="text-sm font-medium text-amber-200">{t.held}</p>}
                </div>
                <TimePill shubh={t.held ? null : t.shubh}>{span(t)}</TimePill>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="space-y-5">
        {now && (
          <section className={`${card} p-5`} data-testid="running-now" aria-live="polite">
            <p className="text-sm text-white/60">Running now</p>
            <p className="mt-1 flex items-start gap-2 text-xl font-semibold">
              <Marker shubh={now.shubh} />
              {now.name}
            </p>
            <p className="mt-1 text-white/80">
              {now.line} Until {clock(now.until)}.
            </p>
          </section>
        )}
        <ForYouCard you={day.forYou} onAddBirth={onAddBirth} onSetBirthTime={onSetBirthTime ?? onAddBirth} />
        <section className={`${card} p-5`}>
          <h3 className="text-lg font-semibold">Times to begin</h3>
          {day.begin.length === 0 ? (
            <p className="mt-2 leading-relaxed text-white/70">None that are clear. What is already under way continues.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {day.begin.map((b, i) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{b.name}</span>
                  <TimePill shubh>{span(b)}</TimePill>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => onOpen('masa')} className="mt-3 min-h-[44px] text-sm font-medium text-amber-300 underline underline-offset-4">
            The thirty days ahead
          </button>
        </section>
      </div>
    </div>
  );
}

export function ForYouCard({
  you,
  onAddBirth,
  onSetBirthTime,
}: {
  you: ForYou | null;
  onAddBirth?: () => void;
  onSetBirthTime?: () => void;
}) {
  const balas = you
    ? [you.chandraBala, you.tara].filter((x): x is NonNullable<typeof x> => x !== null && x !== undefined)
    : [];
  const uncertain = Boolean(you?.birthTimeCertainty && you.birthTimeCertainty !== 'exact');

  return (
    <section className={`${card} p-5`} data-testid="for-you">
      <h3 className="text-lg font-semibold">For you</h3>
      {!you ? (
        <>
          <p className="mt-2 leading-relaxed text-white/70">With your birth details, each day is read from your Rashi, your birth star, your Lagna and your Surya Rashi.</p>
          {onAddBirth && (
            <button type="button" onClick={onAddBirth} className="mt-3 min-h-[44px] rounded-full border border-white/20 px-4 text-sm font-medium">
              Add birth details
            </button>
          )}
        </>
      ) : (
        <>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {([['Rashi', you.rashi], ['Birth star', you.star], ['Lagna', you.lagna], ['Surya Rashi', you.surya]] as const).map(([k, v]) =>
              v ? (
                <div key={k} className="contents">
                  <dt className="text-white/60">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ) : null,
            )}
          </dl>

          {you.dasha?.line && (
            <p className="mt-2.5 text-sm font-medium text-amber-300" data-testid="for-you-dasha">
              {you.dasha.line}
            </p>
          )}

          {balas.length > 0 && (
            <ul className="mt-4 space-y-2 border-t border-white/10 pt-3 leading-relaxed">
              {balas.map((x) => (
                <li key={x.line} className="flex gap-2">
                  <Marker shubh={x.good} />
                  <span>{x.line}</span>
                </li>
              ))}
            </ul>
          )}

          {you.houses.length > 0 && (
            <>
              <p className="mt-3 text-sm text-white/60">Where Chandra stands today</p>
              <ul className="mt-1 space-y-1 text-sm">
                {you.houses.map((h) => (
                  <li key={h.from}>
                    <span className="font-medium">House {h.house}</span> from your {h.from === 'Lagna' ? 'Lagna' : `${h.from} Rashi`}: {h.life}
                  </li>
                ))}
              </ul>
            </>
          )}

          {uncertain && (
            <div className="mt-4 border-t border-white/10 pt-3" data-testid="birth-certainty-notice">
              <p className="text-sm leading-relaxed text-white/75">
                {you.certaintyNote ?? 'Your birth time is not certain, so your Lagna and houses are not shown.'}
              </p>
              {(onSetBirthTime ?? onAddBirth) && (
                <button
                  type="button"
                  onClick={onSetBirthTime ?? onAddBirth}
                  className="mt-2.5 min-h-[44px] rounded-full border border-white/20 px-4 text-sm font-medium hover:bg-white/5"
                >
                  Set birth time
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
