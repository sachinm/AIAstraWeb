/** Panchang: the five limbs with what each signifies, the Rashis, the month reckonings, and the Sun and Moon. */
import { clock } from '../../lib/luckyApi';
import type { Limb, PanchangDay } from '../../lib/panchangApi';
import { card, HinduHeading } from './panchangParts';

const LIMB: Record<Limb['limb'], string> = { tithi: 'Tithi · lunar day', nakshatra: 'Nakshatra · lunar mansion', yoga: 'Yoga', karana: 'Karana', vara: 'Vara · weekday' };

export default function PanchangView({ day }: { day: PanchangDay }) {
  const h = day.hinduDate;
  const rows: Array<[string, string | null]> = [
    ['Chandra Rashi', day.chandraRashi],
    ['Surya Rashi', day.suryaRashi],
    ['Month, Purnimanta', h ? `${h.adhika ? 'Adhika ' : ''}${h.purnimanta.name}` : null],
    ['Month, Amanta', h ? `${h.adhika ? 'Adhika ' : ''}${h.amanta.name}` : null],
    ['Vikram Samvat', h ? String(h.vikram_samvat) : null],
    ['Shaka Samvat', h ? String(h.shaka_samvat) : null],
    ['Sunrise', clock(day.sunrise)],
    ['Sunset', clock(day.sunset)],
    ['Moonrise', day.moonrise === null ? null : clock(day.moonrise)],
    ['Moonset', day.moonset === null ? null : clock(day.moonset)],
    ['Disha Shool', day.dishaShool ? `${day.dishaShool}: do not set out this way` : null],
  ];
  return (
    <div className="space-y-5">
      <section className={`${card} p-5 sm:p-6`}>
        <HinduHeading day={day} />
        <p className="mt-4 border-l-2 border-amber-400 pl-4 leading-relaxed">{day.ruling.line}</p>
      </section>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {day.limbs.map((l) => (
          <LimbCard key={l.limb} limb={l} day={day} />
        ))}
        <section className={`${card} p-5`}>
          <h3 className="text-lg font-semibold">The day’s reckoning</h3>
          <dl className="mt-3 divide-y divide-white/10 text-sm">
            {rows.map(([k, v]) =>
              v ? (
                <div key={k} className="flex justify-between gap-4 py-2">
                  <dt className="text-white/60">{k}</dt>
                  <dd className="text-right font-medium">{v}</dd>
                </div>
              ) : null,
            )}
          </dl>
        </section>
      </div>
    </div>
  );
}

function LimbCard({ limb: l, day }: { limb: Limb; day: PanchangDay }) {
  const overnight = l.to !== null && l.to >= 1440;
  return (
    <section className={`${card} p-5`} data-testid={`limb-${l.limb}`}>
      <p className="text-sm text-white/60">{LIMB[l.limb]}</p>
      <h3 className="mt-1 text-2xl font-semibold">{l.name}</h3>
      <p className="text-sm text-white/70">{l.gloss}</p>
      {l.limb !== 'vara' && l.to !== null && (
        <p className="mt-2 text-sm font-medium">
          Until {clock(l.to)}
          {overnight ? ' the next day' : ''}
          {l.then ? `, then ${l.then}` : ''}
        </p>
      )}
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {l.facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-white/60">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 space-y-1 border-t border-white/10 pt-3 text-sm leading-relaxed">
        {l.favours && (
          <p>
            <span className="font-semibold text-emerald-300">Favours</span> {l.favours}
          </p>
        )}
        {l.forbids && (
          <p>
            <span className="font-semibold text-red-300">Forbids</span> {l.forbids}
          </p>
        )}
        <p className="text-white/50">{l.source}</p>
      </div>
      <span className="sr-only">{day.weekday}</span>
    </section>
  );
}
