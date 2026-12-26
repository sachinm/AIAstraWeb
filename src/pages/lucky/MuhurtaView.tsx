/** Muhurta: the sixteen choghadiya, twenty-four horas and thirty muhurtas, day and night, with the running one marked. */
import { useState } from 'react';
import type { PanchangDay, Part } from '../../lib/panchangApi';
import { card, Marker, span, TimePill } from './panchangParts';

const KINDS = [
  { key: 'choghadiya', label: 'Choghadiya', note: 'Day and night, each in eight parts. A custom of Gujarat, Rajasthan and the North.' },
  { key: 'horas', label: 'Hora', note: 'Day and night, each in twelve. Each hora belongs to a graha.' },
  { key: 'muhurtas', label: 'Muhurta', note: 'Day and night, each in fifteen. Abhijit is the 8th of the day.' },
] as const;

export default function MuhurtaView({ day }: { day: PanchangDay }) {
  const [kind, setKind] = useState<(typeof KINDS)[number]['key']>('choghadiya');
  const k = KINDS.find((x) => x.key === kind)!;
  const parts = day[kind];
  const rahu = day.timings.find((t) => t.key === 'rahu_kaal');
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Division" className="flex flex-wrap gap-2">
        {KINDS.map((x) => (
          <button key={x.key} type="button" role="tab" aria-selected={kind === x.key} onClick={() => setKind(x.key)} className={`min-h-[44px] rounded-full border px-5 text-sm font-medium ${kind === x.key ? 'border-amber-400 bg-amber-500/15' : 'border-white/10 text-white/70'}`}>
            {x.label}
          </button>
        ))}
      </div>
      <p className="text-sm text-white/70">
        {k.note}
        {rahu ? ` Rahu Kaal, ${span(rahu)}, is set above them all.` : ''}
      </p>
      {parts.length === 0 ? (
        <p className={`${card} p-5 text-white/70`}>These are being prepared for this day.</p>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <PartList title="Day" parts={parts.filter((p) => !p.night)} now={day.nowMin} rahu={rahu} />
          <PartList title="Night" parts={parts.filter((p) => p.night)} now={day.nowMin} rahu={rahu} />
        </div>
      )}
    </div>
  );
}

function PartList({ title, parts, now, rahu }: { title: string; parts: Part[]; now: number | null; rahu?: { from: number; to: number } }) {
  return (
    <section className={card} aria-label={title}>
      <h3 className="border-b border-white/10 px-5 py-3 text-lg font-semibold">{title}</h3>
      <ul>
        {parts.map((p, i) => {
          const running = now !== null && now >= p.from && now < p.to;
          const inRahu = !!rahu && Math.min(p.to, rahu.to) - Math.max(p.from, rahu.from) > 1;
          return (
            <li key={i} aria-current={running ? 'time' : undefined} className={`flex flex-wrap items-start gap-x-3 gap-y-1 border-b border-white/10 px-5 py-2.5 last:border-0 ${running ? 'bg-amber-500/15' : ''}`}>
              <Marker shubh={inRahu ? false : p.shubh} />
              <div className="min-w-[9rem] flex-1">
                <p className="font-medium">
                  {p.name}
                  {running && <span className="ml-2 text-sm font-semibold text-amber-300">Now</span>}
                </p>
                <p className="text-sm text-white/60">{inRahu ? 'Meets Rahu Kaal: begin nothing in that part' : p.note}</p>
              </div>
              <TimePill shubh={inRahu ? false : p.shubh}>{span(p)}</TimePill>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
