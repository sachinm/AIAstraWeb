/** Small pieces every Panchang screen shares: the card, the shubh / ashubh marker, a span of time, the day's heading. */
import type { ReactNode } from 'react';
import { clock } from '../../lib/luckyApi';
import type { PanchangDay, Span } from '../../lib/panchangApi';

export const card = 'glass rounded-2xl border border-white/10';
export const span = (s: Span) => `${clock(s.from)} – ${clock(s.to)}`;
export const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

export type MonthNaming = 'purnimanta' | 'amanta';
const NAMING_KEY = 'happy.month';
export const monthNaming = (): MonthNaming => (localStorage.getItem(NAMING_KEY) === 'amanta' ? 'amanta' : 'purnimanta');
export const setMonthNaming = (n: MonthNaming) => localStorage.setItem(NAMING_KEY, n);

export function Marker({ shubh }: { shubh: boolean | null }) {
  const tone = shubh === null ? 'bg-white/40' : shubh ? 'bg-emerald-500' : 'bg-red-500';
  return (
    <span className="mt-2 inline-flex shrink-0">
      <span aria-hidden className={`h-2 w-2 rounded-full ${tone}`} />
      <span className="sr-only">{shubh === null ? 'Neutral' : shubh ? 'Shubh' : 'Ashubh'}</span>
    </span>
  );
}

export function TimePill({ shubh, children }: { shubh: boolean | null; children: ReactNode }) {
  const tone = shubh === null ? 'text-white/70' : shubh ? 'bg-emerald-500/10 text-emerald-300' : 'bg-red-500/10 text-red-300';
  return <span className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-sm font-medium tabular-nums ${tone}`}>{children}</span>;
}

/** "Guruvara · Shukla Dashami · Pausha", then the year. */
export function HinduHeading({ day }: { day: PanchangDay }) {
  const by = (l: string) => day.limbs.find((x) => x.limb === l);
  const tithi = by('tithi');
  const paksha = tithi?.facts.find(([k]) => k === 'Paksha')?.[1].replace(' Paksha', '');
  const h = day.hinduDate;
  const month = h ? `${h.adhika ? 'Adhika ' : ''}${h[monthNaming()].name}` : null;
  const tithiName = tithi && ['Purnima', 'Amavasya'].includes(tithi.name) ? tithi.name : `${paksha ?? ''} ${tithi?.name ?? ''}`.trim();
  return (
    <header>
      <p className="text-sm text-white/60">{longDate(day.date)}</p>
      <h2 className="mt-1 text-2xl font-semibold leading-snug sm:text-3xl" data-testid="hindu-date">
        {[by('vara')?.name, tithiName, month].filter(Boolean).join(' · ')}
      </h2>
      {h && (
        <p className="mt-1 text-sm text-white/60">
          Vikram Samvat {h.vikram_samvat} · Shaka Samvat {h.shaka_samvat}
        </p>
      )}
    </header>
  );
}
