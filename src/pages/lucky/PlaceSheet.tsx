/** Where the person is: the phone's own position first, a city by name second; and how times and months are written. */
import { useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import { clockStyle, setClockStyle, type ClockStyle } from '../../lib/luckyApi';
import { monthNaming, setMonthNaming, type MonthNaming } from './panchangParts';
import { deviceAt, type DeviceAt } from './devicePlace';
import Sheet from './Sheet';

export interface PlaceSheetProps {
  places: Array<{ key: string; name: string }>;
  current: string | null;
  currentName: string | null;
  onPick: (key: string) => Promise<void>;
  onDevice: (at: DeviceAt) => Promise<void>;
  onStyle: () => void;
  onClose?: () => void;
}

const DENIED = 'Your phone did not share its location. Choose your city below.';

export default function PlaceSheet({ places, current, currentName, onPick, onDevice, onStyle, onClose }: PlaceSheetProps) {
  const [find, setFind] = useState('');
  const [state, setState] = useState<'idle' | 'locating'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [clock, setClock] = useState<ClockStyle>(clockStyle());
  const [naming, setNaming] = useState<MonthNaming>(monthNaming());
  const list = useMemo(() => {
    const f = find.trim().toLowerCase();
    return f ? places.filter((p) => p.name.toLowerCase().includes(f)) : places;
  }, [find, places]);

  const locate = () => {
    setError(null);
    setState('locating');
    deviceAt()
      .then(
        (at) => onDevice(at).catch(() => setError('We could not use that location. Choose your city below.')),
        () => setError(DENIED),
      )
      .finally(() => setState('idle'));
  };
  const pick = (key: string) => onPick(key).catch(() => setError('That city could not be set. Please try again.'));

  return (
    <Sheet title="Where are you?" onClose={onClose}>
      <p className="mb-3 text-sm leading-relaxed text-white/70">A Panchang is true only for its own place. Sunrise there sets every muhurta.</p>
      <button type="button" onClick={locate} disabled={state === 'locating'} className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 font-semibold text-black">
        <MapPin size={18} aria-hidden />
        {state === 'locating' ? 'Finding you…' : 'Use my location'}
      </button>
      <p className="mt-2 text-xs text-white/60">We keep it to about 10 km, never your address.{currentName ? ` Now set: ${currentName.replace(/, [A-Z]{2}$/, '')}.` : ''}</p>
      {error && <p role="alert" className="mt-2 text-sm text-amber-200">{error}</p>}
      <input value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find a city" placeholder="Or find a city" className="mt-4 h-12 w-full rounded-xl border border-white/20 bg-white/5 px-4 text-base text-white placeholder:text-gray-500" />
      <div className="mt-2 grid max-h-[30vh] gap-2 overflow-y-auto">
        {list.map((p) => (
          <button key={p.key} type="button" onClick={() => void pick(p.key)} className={`min-h-[44px] rounded-xl border px-4 text-left ${current === p.key ? 'border-amber-400 bg-white/10' : 'border-white/10 bg-white/5'}`}>
            {p.name.replace(/, [A-Z]{2}$/, '')}
          </button>
        ))}
        {list.length === 0 && <p className="text-sm text-white/70">Not listed. Use your location, or the nearest large city.</p>}
      </div>
      {onClose && (
        <div className="mt-4 space-y-3 border-t border-white/10 pt-4 text-sm">
          <Choice label="Clock" value={clock} options={[['12', '12 hour'], ['24', '24 hour']]} onChange={(v) => { setClockStyle(v); setClock(v); onStyle(); }} />
          <Choice label="Months end at" value={naming} options={[['purnimanta', 'Purnima'], ['amanta', 'Amavasya']]} onChange={(v) => { setMonthNaming(v); setNaming(v); onStyle(); }} />
        </div>
      )}
    </Sheet>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <fieldset className="flex items-center justify-between gap-3">
      <legend className="float-left text-white/70">{label}</legend>
      <div className="flex gap-2">
        {options.map(([v, l]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={`min-h-[44px] rounded-full border px-4 ${value === v ? 'border-amber-400 bg-amber-500/15' : 'border-white/10'}`}>
            {l}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
