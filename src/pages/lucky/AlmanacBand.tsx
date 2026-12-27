/**
 * Minimalist horizontal Sunrise -> Local Noon -> Sunset hairline band showing red restraint spans,
 * green Abhijit / Amrit Kalam ticks, a vertical Now marker when viewing today, and explicit trim/overlap text.
 */
import { clock } from '../../lib/luckyApi';
import type { PanchangDay } from '../../lib/panchangApi';
import { card, span } from './panchangParts';

export interface AlmanacBandProps {
  day: PanchangDay;
  isToday?: boolean;
}

interface BandSpan {
  key: string;
  name: string;
  from: number;
  to: number;
  rawFrom: number;
  rawTo: number;
  trimmedStart: boolean;
  trimmedEnd: boolean;
  shubh: boolean;
}

function clipToDay(from: number, to: number, sunrise: number, sunset: number) {
  const clampedFrom = Math.max(from, sunrise);
  const clampedTo = Math.min(to, sunset);
  return {
    from: clampedFrom,
    to: clampedTo,
    visible: clampedTo > clampedFrom,
    trimmedStart: from < sunrise,
    trimmedEnd: to > sunset,
  };
}

export default function AlmanacBand({ day, isToday }: AlmanacBandProps) {
  const { sunrise, sunset } = day;
  const total = Math.max(1, sunset - sunrise);
  const noon = Math.round((sunrise + sunset) / 2);
  const pct = (m: number) => `${Math.max(0, Math.min(100, ((m - sunrise) / total) * 100)).toFixed(2)}%`;
  const widthPct = (a: number, b: number) => `${Math.max(0.75, ((b - a) / total) * 100).toFixed(2)}%`;

  const restraints: BandSpan[] = day.timings
    .filter((t) => !t.shubh)
    .map((t, i) => {
      const c = clipToDay(t.from, t.to, sunrise, sunset);
      return {
        key: `${t.key}-${i}`,
        name: t.name,
        from: c.from,
        to: c.to,
        rawFrom: t.from,
        rawTo: t.to,
        trimmedStart: c.trimmedStart,
        trimmedEnd: c.trimmedEnd,
        shubh: false,
      };
    })
    .filter((x) => x.to > x.from);

  const favours: BandSpan[] = day.begin
    .filter((b) => b.kind === 'abhijit' || b.kind === 'amrit_kalam')
    .map((b, i) => {
      const c = clipToDay(b.from, b.to, sunrise, sunset);
      return {
        key: `${b.kind}-${i}`,
        name: b.name,
        from: c.from,
        to: c.to,
        rawFrom: b.from,
        rawTo: b.to,
        trimmedStart: c.trimmedStart,
        trimmedEnd: c.trimmedEnd,
        shubh: true,
      };
    })
    .filter((x) => x.to > x.from);

  const heldNotes = day.timings
    .filter((t) => t.held && (t.key === 'abhijit' || t.key === 'amrit_kalam'))
    .map((t) => `${t.name} (${span(t)}): ${t.held}`);

  const trimmedNotes = [...restraints, ...favours]
    .filter((s) => s.trimmedStart || s.trimmedEnd)
    .map((s) => {
      const edge =
        s.trimmedStart && s.trimmedEnd
          ? 'runs from before sunrise past sunset'
          : s.trimmedStart
            ? 'starts before sunrise'
            : 'continues past sunset';
      return `${s.name} ${edge} (${span({ from: s.rawFrom, to: s.rawTo })})`;
    });

  const showNow = (isToday ?? day.nowMin !== null) && day.nowMin !== null && day.nowMin >= sunrise && day.nowMin <= sunset;

  return (
    <section className={`${card} px-4 py-3.5 sm:px-5`} aria-label="Daylight almanac band" data-testid="almanac-band">
      <div className="mb-2 flex items-center justify-between text-xs text-white/60 tabular-nums">
        <span>Sunrise {clock(sunrise)}</span>
        <span>Local noon {clock(noon)}</span>
        <span>Sunset {clock(sunset)}</span>
      </div>

      <div className="relative h-6 select-none" role="img" aria-label={`Daylight span from ${clock(sunrise)} to ${clock(sunset)}`}>
        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/20" />
        <div aria-hidden className="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-white/35" style={{ left: '50%' }} />

        {restraints.map((r) => (
          <div
            key={r.key}
            title={`${r.name}: ${span({ from: r.rawFrom, to: r.rawTo })}`}
            className="absolute top-1/2 h-2.5 -translate-y-1/2 rounded-sm bg-red-500/80"
            style={{ left: pct(r.from), width: widthPct(r.from, r.to) }}
          />
        ))}

        {favours.map((f) => (
          <div
            key={f.key}
            title={`${f.name}: ${span({ from: f.rawFrom, to: f.rawTo })}`}
            className="absolute top-1/2 h-3.5 -translate-y-1/2 rounded-sm border border-emerald-400 bg-emerald-500/85"
            style={{ left: pct(f.from), width: widthPct(f.from, f.to) }}
          />
        ))}

        {showNow && day.nowMin !== null && (
          <div
            className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-amber-400"
            style={{ left: pct(day.nowMin) }}
            title={`Now: ${clock(day.nowMin)}`}
          >
            <span className="sr-only">Now marker at {clock(day.nowMin)}</span>
          </div>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/70">
        {favours.map((f) => (
          <span key={`lbl-${f.key}`} className="inline-flex items-center gap-1.5 tabular-nums">
            <span aria-hidden className="h-2 w-2 rounded-full bg-emerald-500" />
            <span>
              <span className="sr-only">Shubh: </span>
              {f.name} {span({ from: f.from, to: f.to })}
            </span>
          </span>
        ))}
        {restraints.slice(0, 3).map((r) => (
          <span key={`lbl-${r.key}`} className="inline-flex items-center gap-1.5 tabular-nums">
            <span aria-hidden className="h-2 w-2 rounded-full bg-red-500" />
            <span>
              <span className="sr-only">Ashubh: </span>
              {r.name} {span({ from: r.from, to: r.to })}
            </span>
          </span>
        ))}
        {showNow && day.nowMin !== null && (
          <span className="inline-flex items-center gap-1.5 font-medium text-amber-300 tabular-nums">
            <span aria-hidden className="h-2 w-0.5 bg-amber-400" />
            Now {clock(day.nowMin)}
          </span>
        )}
      </div>

      {(heldNotes.length > 0 || trimmedNotes.length > 0) && (
        <div className="mt-2 space-y-0.5 border-t border-white/10 pt-2 text-xs text-white/65">
          {heldNotes.map((n, i) => (
            <p key={`held-${i}`}>{n}</p>
          ))}
          {trimmedNotes.map((n, i) => (
            <p key={`trim-${i}`}>{n}</p>
          ))}
        </div>
      )}
    </section>
  );
}
