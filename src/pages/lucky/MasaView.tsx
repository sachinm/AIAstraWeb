/** Masa: thirty days ahead, a line for each; and Bhava: the same days gathered by the house Chandra passes through. */
import { useState } from 'react';
import type { Graha, MonthDay } from '../../lib/panchangApi';
import { card, Marker, shortDate, span, TimePill } from './panchangParts';

const HOUSES = ['Self and body', 'Wealth and family', 'Courage and siblings', 'Home and mother', 'Children and learning', 'Work, debts and rivals', 'Marriage and partners', 'Longevity and hidden things', 'Dharma and fortune', 'Karma and career', 'Gains and friends', 'Rest, giving and faraway places'];

export default function MasaView({ days, loading, today, onOpen }: { days: MonthDay[]; loading: boolean; today: string; onOpen: (date: string) => void }) {
  const [clear, setClear] = useState(false);
  const shown = clear ? days.filter((d) => d.ruling.best) : days;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold">Thirty days ahead</h2>
        <label className="flex min-h-[44px] items-center gap-2 text-sm">
          <input type="checkbox" checked={clear} onChange={(e) => setClear(e.target.checked)} className="h-5 w-5 accent-amber-500" />
          Only days with a time to begin
        </label>
      </div>
      <ul className={`${card} overflow-hidden`} data-testid="masa">
        {shown.map((d) => (
          <li key={d.date} className="border-b border-white/10 last:border-0">
            <button type="button" onClick={() => onOpen(d.date)} className={`grid w-full gap-x-4 gap-y-1 px-5 py-3 text-left hover:bg-white/5 md:grid-cols-[7.5rem_14rem_minmax(0,1fr)_auto] ${d.date === today ? 'bg-amber-500/10' : ''}`} data-testid={`masa-${d.date}`}>
              <span className="font-semibold">{d.date === today ? 'Today' : shortDate(d.date)}</span>
              <span>
                <span className={d.mark ? 'font-semibold text-amber-300' : 'font-medium'}>{d.mark && !d.tithi.includes(d.mark) ? `${d.mark} · ` : ''}{['Purnima', 'Amavasya'].includes(d.tithi) ? d.tithi : `${d.paksha} ${d.tithi}`}</span>
                <span className="block text-sm text-white/60">{d.star}</span>
              </span>
              <span className="flex items-start gap-2">
                <Marker shubh={!!d.ruling.best} />
                <span>
                  {d.ruling.line}
                  {d.you && <span className="block text-sm text-white/60">For you: Chandra {d.you.chandra === 8 ? 'in the 8th, Chandrashtama' : `in house ${d.you.chandra} from your Rashi`}; {d.you.tara} Tara</span>}
                </span>
              </span>
              {d.rahuKaal && (
                <span className="flex items-center gap-2 text-sm text-white/60 md:flex-col md:items-end md:gap-1">
                  Rahu Kaal <TimePill shubh={false}>{span(d.rahuKaal)}</TimePill>
                </span>
              )}
            </button>
          </li>
        ))}
        {!loading && shown.length === 0 && <li className="p-5 text-white/70">No day in these thirty is clear for beginnings.</li>}
      </ul>
      {loading && <p role="status" className="text-white/70">Reckoning the days that follow…</p>}
    </div>
  );
}

export function BhavaView({ days, slow, loading, onOpen }: { days: MonthDay[]; slow: Graha[] | null; loading: boolean; onOpen: (date: string) => void }) {
  if (!loading && !days.some((d) => d.you)) return <p className={`${card} p-5 leading-relaxed text-white/70`}>The houses are counted from your Lagna. Add your birth details to see them.</p>;
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-semibold">The twelve houses</h2>
        <p className="mt-1 max-w-3xl leading-relaxed text-white/70">Chandra passes through all twelve in a month, about two and a quarter days in each. Dates in bold hold a clear time to begin.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {HOUSES.map((life, i) => {
          const mine = days.filter((d) => d.you?.lagna === i + 1);
          const here = (slow ?? []).filter((g) => g.house === i + 1);
          return (
            <section key={life} className={`${card} p-5`} data-testid={`house-${i + 1}`}>
              <p className="text-sm text-white/60">House {i + 1}</p>
              <h3 className="text-lg font-semibold">{life}</h3>
              {here.length > 0 && (
                <p className="mt-1 text-sm font-medium text-amber-300">
                  {here.map((g) => `${g.graha} in ${g.rashi}${g.retro ? ', retrograde' : ''}`).join(' · ')}
                </p>
              )}
              <ul className="mt-3 flex flex-wrap gap-2">
                {mine.map((d) => (
                  <li key={d.date}>
                    <button type="button" onClick={() => onOpen(d.date)} className={`min-h-[44px] rounded-lg border px-3 text-sm ${d.ruling.best ? 'border-emerald-400/40 font-bold' : 'border-white/10 text-white/70'}`}>
                      {shortDate(d.date)}
                      {d.ruling.best && <span className="sr-only">, clear to begin</span>}
                    </button>
                  </li>
                ))}
                {mine.length === 0 && <li className="text-sm text-white/60">{loading ? 'Reckoning…' : 'Not within these thirty days'}</li>}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
