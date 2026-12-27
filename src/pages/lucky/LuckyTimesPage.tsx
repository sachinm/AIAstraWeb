/**
 * Happy Hours: the person's own Panchang (server docs/happy-hours/02). Aaj, the five limbs, the muhurtas, thirty days,
 * and the twelve houses, for the place they are in, with Sankalpa management in a slide-over drawer. The traditional
 * names lead (Sachin, 2026-12-26); a short gloss sits under each. The ask bar stays under every screen.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addLuckyPick,
  clock,
  clockStyle,
  fetchLuckyRange,
  fetchLuckySetup,
  patchLuckyPick,
  removeLuckyPick,
  setDevicePlace,
  setLuckyPlace,
  windowKeys,
  windowReasons,
  type LuckyDay,
  type LuckyRange,
  type LuckySetup,
  type LuckyWindow,
  type Pick,
  type ScenarioEntry,
} from '../../lib/luckyApi';
import { track } from '../../lib/events';
import AskModal from '../../components/AskModal';
import type { User } from '../../App';
import {
  addDays,
  dismissForYourDay,
  fetchDay,
  fetchMonth,
  seedForYourDay,
  submitOutcome,
  type BeginningOutcome,
  type BirthTimeCertainty,
  type ForYourDayBlock,
  type Graha,
  type MonthDay,
  type PanchangDay,
  type PanchangView as Tab,
  type PendingFollowUp,
  type WeekFocusTopic,
} from '../../lib/panchangApi';
import AajView from './AajView';
import AskBar from './AskBar';
import { movedTo } from './devicePlace';
import MasaView, { BhavaView } from './MasaView';
import MuhurtaView from './MuhurtaView';
import PanchangView from './PanchangView';
import PlaceSheet from './PlaceSheet';
import Sheet from './Sheet';
import LoadingVeil from '../../components/LoadingVeil';
import { ASK, AVOID_NAME, AVOID_PLAIN, GOOD_NAME, GOOD_PLAIN, LAYER_COLOURS, plainReasons, SHORT_DAY, SOURCE_LINE, WHY_HEADINGS, whyGroups, type WhyGroups } from './words';

const panel = 'glass glass-lift rounded-2xl p-4 sm:p-5';
const chipBase = 'inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 text-sm transition-colors';
const SURFACE = 'lucky';

const TABS: Array<{ key: Tab; label: string; gloss: string }> = [
  { key: 'aaj', label: 'Aaj', gloss: 'Today' },
  { key: 'panchang', label: 'Panchang', gloss: 'Five limbs' },
  { key: 'muhurta', label: 'Muhurta', gloss: 'Hours' },
  { key: 'masa', label: 'Masa', gloss: 'Thirty days' },
  { key: 'bhava', label: 'Bhava', gloss: 'Houses' },
];
type View = 'today' | 'calendar';
type Week = 'last' | 'this' | 'next';

interface WhyState {
  title: string;
  when: string;
  groups: WhyGroups;
}

const dayNum = (iso: string) => String(Number(iso.slice(8, 10)));
const prettyDay = (d: LuckyDay) => `${d.weekday ?? ''} ${dayNum(d.date)}`.trim();

export default function LuckyTimesPage() {
  const [setup, setSetup] = useState<LuckySetup | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('aaj');
  const [date, setDate] = useState<string | undefined>(undefined);
  const [today, setToday] = useState<string | null>(null);
  const [day, setDay] = useState<PanchangDay | null>(null);
  const [dayPlace, setDayPlace] = useState<string | null>(null);
  const [forYourDay, setForYourDay] = useState<ForYourDayBlock | null>(null);
  const [pendingFollowUp, setPendingFollowUp] = useState<PendingFollowUp | null>(null);
  const [slowDay, setSlowDay] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [month, setMonth] = useState<{
    days: MonthDay[];
    slow: Graha[] | null;
    birthTimeCertainty?: BirthTimeCertainty;
    bhavaNote?: string | null;
    loading: boolean;
  }>({ days: [], slow: null, loading: false });
  const [placeOpen, setPlaceOpen] = useState(false);
  const [plansOpen, setPlansOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [, restyle] = useState(0);
  const navigate = useNavigate();
  const place = setup?.place ?? null;

  useEffect(() => {
    track('page_view', SURFACE);
    fetchLuckySetup()
      .then((s) => {
        setSetup(s);
        if (s && !s.place) setPlaceOpen(true);
        // someone who shared their phone's place and has since travelled gets the Panchang of where they are now
        if (s?.place)
          void movedTo(s.place).then(async (at) => {
            if (!at) return;
            const r = await setDevicePlace(at).catch(() => null);
            if (r) setSetup((x) => (x ? { ...x, place: `geo:${at.lat},${at.lon},${at.tz}`, placeName: r.place } : x));
          });
      })
      .catch(() => setError('We could not open your Panchang. Try again in a moment.'));
  }, []);

  const loadDay = useCallback(
    (quiet: boolean) =>
      fetchDay(date)
        .then((r) => {
          setDay(r.day);
          setToday(r.today);
          setDayPlace(r.place);
          setForYourDay(r.forYourDay ?? null);
          setPendingFollowUp(r.pendingFollowUp ?? null);
          setSlowDay(false);
          setError(null);
        })
        .catch(() => {
          if (!quiet) {
            setSlowDay(false);
            setError('This day could not be prepared. Try again in a moment.');
          }
        }),
    [date],
  );

  // the day on screen; today's is read again each minute so what is running stays true
  useEffect(() => {
    if (!place) return;
    let live = true;
    const run = (quiet: boolean) => {
      if (!live) return;
      void fetchDay(date)
        .then((r) => {
          if (!live) return;
          setDay(r.day);
          setToday(r.today);
          setDayPlace(r.place);
          setForYourDay(r.forYourDay ?? null);
          setPendingFollowUp(r.pendingFollowUp ?? null);
          setSlowDay(false);
          setError(null);
        })
        .catch(() => {
          if (live && !quiet) {
            setSlowDay(false);
            setError('This day could not be prepared. Try again in a moment.');
          }
        });
    };
    run(false);
    const timer = date && date !== today ? null : setInterval(() => run(true), 60_000);
    return () => {
      live = false;
      if (timer) clearInterval(timer);
    };
    // `today` only decides whether to keep refreshing; it must not reload the day
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, date]);

  // show a quiet progress note if preparing a city's first day takes more than 5 seconds
  useEffect(() => {
    if (!place || day || error) {
      setSlowDay(false);
      return;
    }
    const timer = setTimeout(() => setSlowDay(true), 5_000);
    return () => clearTimeout(timer);
  }, [place, day, error, date]);

  // refresh today's ForYourDay & follow-up when AnswerSheet saves a beginning
  useEffect(() => {
    if (!place) return;
    const onSaved = () => {
      void loadDay(true);
    };
    window.addEventListener('happy:beginning-saved', onSaved);
    return () => window.removeEventListener('happy:beginning-saved', onSaved);
  }, [place, loadDay]);

  // thirty days, ten at a time, when a screen first needs them
  const needMonth = tab === 'masa' || tab === 'bhava';
  useEffect(() => {
    if (!place || !needMonth) return;
    let live = true;
    setMonth({ days: [], slow: null, loading: true });
    void (async () => {
      try {
        const first = await fetchMonth();
        if (!live) return;
        setMonth({
          days: first.days,
          slow: first.slow,
          birthTimeCertainty: first.birthTimeCertainty,
          bhavaNote: first.bhavaNote,
          loading: true,
        });
        for (const n of [10, 20]) {
          const next = await fetchMonth(addDays(first.today, n));
          if (!live) return;
          setMonth((m) => ({ ...m, days: [...m.days, ...next.days] }));
        }
      } catch {
        if (live) setError('Some of the days ahead could not be prepared. Try again in a moment.');
      } finally {
        if (live) setMonth((m) => ({ ...m, loading: false }));
      }
    })();
    return () => {
      live = false;
    };
  }, [place, needMonth]);

  const placed = (key: string, name: string | null) => {
    setPlaceOpen(false);
    setDay(null);
    setForYourDay(null);
    setPendingFollowUp(null);
    setDate(undefined);
    setError(null);
    setSetup((s) => (s ? { ...s, place: key, placeName: name } : s));
  };
  const openDay = (d: string) => {
    setDate(d);
    setTab('aaj');
  };
  const show = useCallback((s: { view: Tab; date?: string }) => {
    setTab(s.view);
    if (s.date) setDate(s.date);
  }, []);

  const handleDismissForYourDay = async (act: string) => {
    setActionBusy(true);
    try {
      await dismissForYourDay(act);
      setForYourDay((prev) => (prev ? { ...prev, items: prev.items.filter((x) => x.act !== act) } : prev));
      void loadDay(true);
    } finally {
      setActionBusy(false);
    }
  };

  const handleSeedForYourDay = async (topic: WeekFocusTopic) => {
    setActionBusy(true);
    try {
      const res = await seedForYourDay(topic);
      setForYourDay(res.forYourDay);
    } finally {
      setActionBusy(false);
    }
  };

  const handleOutcomeFollowUp = async (id: string, outcome: Exclude<BeginningOutcome, 'pending'>) => {
    setActionBusy(true);
    try {
      await submitOutcome(id, outcome);
      setPendingFollowUp(null);
    } finally {
      setActionBusy(false);
    }
  };

  if (setup === undefined && !error) return <LoadingVeil fullScreen testId="lucky-loading" />;
  if (setup === null) return <div className={`${panel} m-4 text-white/80`}>Happy Hours is coming soon.</div>;

  const last = today ? addDays(today, 29) : null;
  const dayTab = tab === 'aaj' || tab === 'panchang' || tab === 'muhurta';
  const cityLabel =
    setup?.placeName?.replace(/, [A-Z]{2}$/, '') ||
    dayPlace?.replace(/^Near\s+/i, '') ||
    'Set place';

  return (
    <div className="flex min-h-full w-full flex-col text-white" data-testid="lucky-page">
      <div className="w-full flex-1 px-4 pb-28 pt-4 sm:px-6 lg:px-10">
        <header className="mb-3 flex flex-wrap items-center justify-between gap-3 sm:mb-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Happy Hours</h1>
            <p className="text-xs text-white/60 sm:text-sm">Personal Panchang &amp; Muhurta</p>
          </div>
          <button
            type="button"
            data-testid="location-pill"
            aria-label="Change place and clock settings"
            onClick={() => setPlaceOpen(true)}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 text-sm font-medium text-white/90 hover:border-amber-400/60"
          >
            <span className="max-w-[10rem] truncate sm:max-w-[16rem]">{cityLabel}</span>
            <span aria-hidden className="text-white/40">·</span>
            <span className="tabular-nums text-amber-300">{clockStyle()}h</span>
            <span aria-hidden className="text-xs text-white/60">▾</span>
          </button>
        </header>

        {setup?.place && (
          <>
            <div role="tablist" aria-label="Panchang" className="-mx-4 mb-5 flex gap-1 overflow-x-auto border-b border-white/10 px-4 sm:mx-0 sm:px-0">
              {TABS.map((t) => (
                <button key={t.key} role="tab" type="button" aria-selected={tab === t.key} onClick={() => { setTab(t.key); track('view_select', SURFACE, t.key); }} className={`min-h-[48px] shrink-0 border-b-2 px-3 text-left sm:px-4 ${tab === t.key ? 'border-amber-400 text-white' : 'border-transparent text-white/60'}`}>
                  <span className="block font-semibold leading-tight">{t.label}</span>
                  <span className="block text-xs">{t.gloss}</span>
                </button>
              ))}
            </div>

            {dayTab && day && today && (
              <div className="-mt-2 mb-3 flex items-center gap-2">
                <button type="button" aria-label="Previous day" disabled={day.date <= addDays(today, -7)} onClick={() => setDate(addDays(day.date, -1))} className={arrow}>
                  <ChevronLeft size={18} aria-hidden />
                </button>
                <button type="button" aria-label="Next day" disabled={!last || day.date >= last} onClick={() => setDate(addDays(day.date, 1))} className={arrow}>
                  <ChevronRight size={18} aria-hidden />
                </button>
                {day.date !== today && (
                  <button type="button" onClick={() => setDate(undefined)} className="min-h-[44px] rounded-full border border-white/10 px-4 text-sm">
                    Today
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {error && <div role="alert" className={`${panel} mb-4 text-amber-200`}>{error}</div>}
        {setup?.place && dayTab && !day && !error && (
          <p role="status" className="text-white/70" data-testid="day-loading">
            {slowDay
              ? 'Still reckoning sunrise and muhurtas for this city — this first check can take a little longer…'
              : 'Preparing the Panchang for your place…'}
          </p>
        )}
        {day && tab === 'aaj' && (
          <AajView
            day={day}
            onOpen={(v) => setTab(v)}
            onAddBirth={() => navigate('/profile')}
            onSetBirthTime={() => navigate('/profile')}
            forYourDay={forYourDay}
            pendingFollowUp={pendingFollowUp}
            onDismissForYourDay={handleDismissForYourDay}
            onSeedForYourDay={handleSeedForYourDay}
            onOutcomeFollowUp={handleOutcomeFollowUp}
            onManagePlans={() => setPlansOpen(true)}
            actionBusy={actionBusy}
            isToday={!date || date === today}
          />
        )}
        {day && tab === 'panchang' && <PanchangView day={day} />}
        {day && tab === 'muhurta' && <MuhurtaView day={day} />}
        {tab === 'masa' && <MasaView days={month.days} loading={month.loading} today={today ?? ''} onOpen={openDay} />}
        {tab === 'bhava' && (
          <BhavaView
            days={month.days}
            slow={month.slow}
            loading={month.loading}
            onOpen={openDay}
            birthTimeCertainty={month.birthTimeCertainty}
            bhavaNote={month.bhavaNote}
            onSetBirthTime={() => navigate('/profile')}
          />
        )}
      </div>

      {setup?.place && <AskBar date={dayTab ? day?.date : undefined} onShow={show} onChat={() => setChatOpen(true)} quota={setup.quota} />}
      {chatOpen && <AskModal user={{} as User} category="lucky" onClose={() => setChatOpen(false)} />}
      {plansOpen && setup?.place && (
        <Sheet title="Manage plans" onClose={() => setPlansOpen(false)}>
          <PlansPanel setup={setup} setSetup={setSetup} onChanged={() => void loadDay(true)} />
        </Sheet>
      )}
      {placeOpen && setup && (
        <PlaceSheet
          places={setup.places}
          current={setup.place}
          currentName={setup.placeName ?? null}
          onPick={async (key) => {
            await setLuckyPlace(key);
            track('place_set', SURFACE, 'city');
            placed(key, setup.places.find((p) => p.key === key)?.name ?? null);
          }}
          onDevice={async (at) => {
            const r = await setDevicePlace(at);
            track('place_set', SURFACE, 'device');
            placed(`geo:${at.lat},${at.lon},${at.tz}`, r.place);
          }}
          onStyle={() => restyle((n) => n + 1)}
          onClose={setup.place ? () => setPlaceOpen(false) : undefined}
        />
      )}
    </div>
  );
}

const arrow = 'inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/5 disabled:opacity-40';

/** The person's plans, each with its own times under the rules of the day. */
function PlansPanel({
  setup,
  setSetup,
  onChanged,
}: {
  setup: LuckySetup;
  setSetup: Dispatch<SetStateAction<LuckySetup | null | undefined>>;
  onChanged?: () => void;
}) {
  const [range, setRange] = useState<LuckyRange | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>('today');
  const [week, setWeek] = useState<Week>('this');
  const [menuOpen, setMenuOpen] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [why, setWhy] = useState<WhyState | null>(null);

  const scenarios = useMemo(() => {
    const m = new Map<string, ScenarioEntry & { area: string }>();
    for (const g of setup.scenarios ?? []) for (const s of g.scenarios) m.set(s.id, { ...s, area: g.area });
    return m;
  }, [setup]);
  const colourOf = useCallback((id: string) => LAYER_COLOURS[(setup.picks.findIndex((p) => p.scenario === id) ?? 0) % LAYER_COLOURS.length]!, [setup]);

  const loadRange = useCallback(async () => {
    try {
      setRange(await fetchLuckyRange());
    } catch {
      setError('We could not load your times. Try again in a moment.');
    }
  }, []);

  useEffect(() => {
    if (setup.place) void loadRange();
  }, [setup.place, loadRange]);

  const updatePick = (scenario: string, next: Partial<Pick> | null) =>
    setSetup((s) => {
      if (!s) return s;
      if (next === null) return { ...s, picks: s.picks.filter((p) => p.scenario !== scenario) };
      const exists = s.picks.some((p) => p.scenario === scenario);
      return {
        ...s,
        picks: exists ? s.picks.map((p) => (p.scenario === scenario ? { ...p, ...next } : p)) : [...s.picks, { scenario, shown: true, answers: {}, ...next }],
      };
    });

  const add = async (id: string) => {
    setMenuOpen(false);
    const r = await addLuckyPick(id).catch(() => null);
    if (!r) return;
    track('scenario_add', SURFACE, id, { area: scenarios.get(id)?.area ?? '' });
    updatePick(id, r.pick);
    if (scenarios.get(id)?.ask) setAsking(id);
    void loadRange();
    onChanged?.();
  };

  const answer = async (id: string, kind: string, value: string) => {
    await patchLuckyPick(id, { answers: { [kind]: value } }).catch(() => null);
    track('scenario_answer', SURFACE, id, { kind, value });
    updatePick(id, { answers: { ...(setup.picks.find((p) => p.scenario === id)?.answers ?? {}), [kind]: value } });
    setAsking(null);
    onChanged?.();
  };

  const toggle = async (p: Pick) => {
    const shown = !p.shown;
    updatePick(p.scenario, { shown });
    track('scenario_layer_toggle', SURFACE, p.scenario, { shown });
    await patchLuckyPick(p.scenario, { shown }).catch(() => null);
    void loadRange();
    onChanged?.();
  };

  const remove = async (id: string) => {
    updatePick(id, null);
    track('scenario_remove', SURFACE, id);
    await removeLuckyPick(id).catch(() => null);
    void loadRange();
    onChanged?.();
  };

  const openWhy = (title: string, when: string, groups: WhyGroups, target: string) => {
    track('why_open', SURFACE, target);
    setWhy({ title, when, groups });
  };

  const picks = setup.picks;
  const shownPicks = picks.filter((p) => p.shown && scenarios.has(p.scenario));
  const unpicked = setup.scenarios.map((g) => ({ ...g, scenarios: g.scenarios.filter((s) => !picks.some((p) => p.scenario === s.id)) })).filter((g) => g.scenarios.length);
  const today = range?.days.find((d) => d.date === range.today) ?? null;

  return (
    <div>
      {/* plans: chips with their layer colour, and Add */}
      <section aria-label="Your plans" className="mb-4">
        {picks.length === 0 ? (
          <div className={`${panel} flex flex-col items-start gap-3`}>
            <h2 className="text-xl font-semibold">What are you planning?</h2>
            <p className="text-white/70">Add the things you have coming up. We'll show the good times for each.</p>
            <AddButton open={menuOpen} setOpen={(o) => { setMenuOpen(o); if (o) track('add_menu_open', SURFACE); }} groups={unpicked} onPick={add} />
          </div>
        ) : (
          <div className="flex gap-2 overflow-x-auto pb-1" role="list">
            {picks.filter((p) => scenarios.has(p.scenario)).map((p) => (
              <div key={p.scenario} role="listitem" className={`${chipBase} shrink-0 ${p.shown ? 'border-white/40 bg-white/10' : 'border-white/10 bg-transparent text-white/50'}`}>
                <button type="button" aria-pressed={p.shown} onClick={() => void toggle(p)} className="flex min-h-[44px] items-center gap-2">
                  <span aria-hidden className="h-3 w-3 rounded-full" style={{ background: colourOf(p.scenario), opacity: p.shown ? 1 : 0.35 }} />
                  {scenarios.get(p.scenario)!.label}
                </button>
                <button type="button" aria-label={`Remove ${scenarios.get(p.scenario)!.label}`} onClick={() => void remove(p.scenario)} className="min-h-[44px] px-1 text-white/50 hover:text-white">
                  ×
                </button>
              </div>
            ))}
            <AddButton compact open={menuOpen} setOpen={(o) => { setMenuOpen(o); if (o) track('add_menu_open', SURFACE); }} groups={unpicked} onPick={add} />
          </div>
        )}
      </section>

      {asking && scenarios.get(asking)?.ask && (
        <AskCard scenario={scenarios.get(asking)!} onAnswer={(k, v) => void answer(asking, k, v)} />
      )}

      {picks.length > 0 && (
        <>
          <div role="tablist" aria-label="View" className="mb-4 inline-flex glass rounded-xl p-1">
            {(['today', 'calendar'] as View[]).map((v) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                type="button"
                onClick={() => { setView(v); track('view_select', SURFACE, v); }}
                className={`min-h-[44px] rounded-lg px-5 text-sm ${view === v ? 'bg-white/15 text-white' : 'text-white/60'}`}
              >
                {v === 'today' ? 'Today' : 'Calendar'}
              </button>
            ))}
          </div>

          {error && <div className={`${panel} mb-4 text-amber-200`}>{error}</div>}
          {!range && !error && <div className="text-white/60">Getting your times…</div>}

          {range && view === 'today' && (
            <TodayView range={range} today={today} picks={shownPicks} labelOf={(id) => scenarios.get(id)?.label ?? id} colourOf={colourOf} openWhy={openWhy} />
          )}
          {range && view === 'calendar' && (
            <CalendarView range={range} week={week} setWeek={(w) => { setWeek(w); track('week_select', SURFACE, w); }} picks={shownPicks} labelOf={(id) => scenarios.get(id)?.label ?? id} colourOf={colourOf} openWhy={openWhy} />
          )}
        </>
      )}

      {why && <WhySheet why={why} onClose={() => setWhy(null)} />}
    </div>
  );
}

function AddButton(props: { open: boolean; setOpen: (o: boolean) => void; groups: LuckySetup['scenarios']; onPick: (id: string) => void; compact?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!props.open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) props.setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [props]);
  if (props.groups.length === 0) return null;
  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={props.open}
        onClick={() => props.setOpen(!props.open)}
        className={`${chipBase} border-amber-400 bg-amber-500 font-semibold text-black`}
      >
        + {props.compact ? 'Add' : 'Add a plan'}
      </button>
      {props.open && (
        <div role="menu" aria-label="Add a plan" className="absolute left-0 z-30 mt-2 max-h-[60vh] w-72 overflow-y-auto rounded-2xl border border-white/10 bg-[#141233] p-2 shadow-xl">
          {props.groups.map((g) => (
            <div key={g.area} className="mb-1">
              <div className="px-3 pb-1 pt-2 text-xs uppercase tracking-wide text-white/50">{g.label}</div>
              {g.scenarios.map((s) => (
                <button key={s.id} role="menuitem" type="button" onClick={() => props.onPick(s.id)} className="block min-h-[44px] w-full rounded-lg px-3 text-left text-white/90 hover:bg-white/10">
                  {s.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AskCard({ scenario, onAnswer }: { scenario: ScenarioEntry; onAnswer: (kind: string, value: string) => void }) {
  const q = ASK[scenario.ask!]!;
  return (
    <div className={`${panel} mb-4`} data-testid="ask-card">
      <div className="mb-3 font-medium">{q.question}</div>
      <div className="flex flex-wrap gap-2">
        {q.options.map((o) => (
          <button key={o.key} type="button" onClick={() => onAnswer(scenario.ask!, o.key)} className={`${chipBase} border-white/20 bg-white/5`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function bestNext(range: LuckyRange, scenario: string): { day: LuckyDay; w: LuckyWindow } | null {
  for (const d of range.days) {
    if (d.date <= range.today) continue;
    const w = d.layers[scenario]?.windows[0];
    if (w) return { day: d, w };
  }
  return null;
}

function TodayView(props: { range: LuckyRange; today: LuckyDay | null; picks: Pick[]; labelOf: (id: string) => string; colourOf: (id: string) => string; openWhy: (t: string, w: string, g: WhyGroups, target: string) => void }) {
  const { range, today } = props;
  if (!today) return <div className={panel}>Today's times are being prepared.</div>;
  const now = range.now;
  const nowLine =
    now?.kind === 'avoid'
      ? `Better to wait until ${clock(now.until)}`
      : now?.kind === 'good'
        ? `${GOOD_PLAIN[now.what]} · until ${clock(now.until)}`
        : now?.next
          ? `A steady stretch · next good time ${clock(now.next.from)}`
          : 'A steady stretch';
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className={`${panel} lg:col-span-1`} data-testid="now-card">
        <div className="text-xs uppercase tracking-wide text-white/50">Right now</div>
        <div className="mt-1 text-lg font-semibold">{nowLine}</div>
        <div className="mt-4 text-xs uppercase tracking-wide text-white/50">Better to wait today</div>
        <ul className="mt-1 space-y-1">
          {today.avoid.filter((a) => a.from < 22 * 60).map((a, i) => (
            <li key={i}>
              <button type="button" onClick={() => props.openWhy(AVOID_PLAIN[a.kind] ?? 'A hold band', `${clock(a.from)}–${clock(a.to)}`, { general: [`${AVOID_NAME[a.kind] ?? a.kind}: the texts advise against starting anything here.`], personal: [] }, a.kind)} className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-2 text-left text-white/80 hover:bg-white/5">
                <span>{AVOID_PLAIN[a.kind] ?? 'A hold band'}</span>
                <span className="tabular-nums text-white/60">{clock(a.from)}–{clock(a.to)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="grid content-start gap-3 lg:col-span-2 xl:grid-cols-2">
        {props.picks.length === 0 && <div className={`${panel} xl:col-span-2`}>All your plans are hidden. Tap a plan above to show it.</div>}
        {props.picks.map((p) => {
          const layer = today.layers[p.scenario];
          const next = bestNext(range, p.scenario);
          return (
            <div key={p.scenario} className={panel} data-testid={`today-${p.scenario}`}>
              <div className="mb-2 flex items-center gap-2">
                <span aria-hidden className="h-3 w-3 rounded-full" style={{ background: props.colourOf(p.scenario) }} />
                <h3 className="font-semibold">{props.labelOf(p.scenario)}</h3>
              </div>
              {layer?.windows.length ? (
                <ul className="space-y-1">
                  {layer.windows.map((w, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => props.openWhy(props.labelOf(p.scenario), `Today ${clock(w.from)}–${clock(w.to)}`, whyGroups(windowReasons(w), today), p.scenario)}
                        className="flex min-h-[44px] w-full flex-col items-start rounded-lg px-2 py-1 text-left hover:bg-white/5"
                      >
                        <span className="tabular-nums text-lg">{clock(w.from)}–{clock(w.to)}</span>
                        <span className="text-sm text-white/70">{plainReasons(windowKeys(w))}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-white/80">
                  Not today.
                  {next ? (
                    <button type="button" onClick={() => props.openWhy(props.labelOf(p.scenario), `${prettyDay(next.day)} ${clock(next.w.from)}–${clock(next.w.to)}`, whyGroups(windowReasons(next.w), next.day), p.scenario)} className="ml-1 min-h-[44px] underline decoration-white/30 underline-offset-4">
                      Next: {prettyDay(next.day)} {clock(next.w.from)}–{clock(next.w.to)}
                    </button>
                  ) : (
                    <span className="ml-1 text-white/60">Nothing strong in the next two weeks.</span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const GRID_FROM = 6 * 60;
const GRID_TO = 22 * 60;

function CalendarView(props: { range: LuckyRange; week: Week; setWeek: (w: Week) => void; picks: Pick[]; labelOf: (id: string) => string; colourOf: (id: string) => string; openWhy: (t: string, w: string, g: WhyGroups, target: string) => void }) {
  const { range } = props;
  const span: Record<Week, [string, string]> = {
    last: [addDays(range.today, -7), addDays(range.today, -1)],
    this: [range.today, addDays(range.today, 6)],
    next: [addDays(range.today, 7), addDays(range.today, 14)],
  };
  const [from, to] = span[props.week];
  const days = range.days.filter((d) => d.date >= from && d.date <= to);
  const pct = (m: number) => `${((Math.min(Math.max(m, GRID_FROM), GRID_TO) - GRID_FROM) / (GRID_TO - GRID_FROM)) * 100}%`;
  const height = (a: number, b: number) => `${((Math.min(b, GRID_TO) - Math.max(a, GRID_FROM)) / (GRID_TO - GRID_FROM)) * 100}%`;
  return (
    <div>
      <div role="tablist" aria-label="Week" className="mb-3 flex gap-2 overflow-x-auto">
        {(['last', 'this', 'next'] as Week[]).map((w) => (
          <button key={w} role="tab" aria-selected={props.week === w} type="button" onClick={() => props.setWeek(w)} className={`${chipBase} shrink-0 ${props.week === w ? 'border-white/40 bg-white/15' : 'border-white/10 text-white/60'}`}>
            {w === 'last' ? 'Last week' : w === 'this' ? 'This week' : 'Next week'}
          </button>
        ))}
      </div>
      <div className={`${panel} overflow-x-auto`}>
        <div className="flex min-w-[340px]">
          <div className="relative w-8 shrink-0 text-[10px] text-white/40" style={{ height: 480 }}>
            {[6, 9, 12, 15, 18, 21].map((h) => (
              <div key={h} className="absolute -translate-y-1/2" style={{ top: pct(h * 60) }}>
                {String(h).padStart(2, '0')}
              </div>
            ))}
          </div>
          <div className="grid flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${days.length || 1}, minmax(0, 1fr))` }}>
            {days.map((d) => (
              <div key={d.date} className="min-w-0">
                <div className={`mb-1 text-center text-xs ${d.date === range.today ? 'font-bold text-white' : 'text-white/60'}`}>
                  {SHORT_DAY[d.weekday ?? ''] ?? ''} {dayNum(d.date)}
                </div>
                <div className="relative rounded-md bg-white/[0.03]" style={{ height: 480 }} data-testid={`day-${d.date}`}>
                  {d.avoid.map((a, i) => (
                    <button
                      key={`a${i}`}
                      type="button"
                      aria-label={`${AVOID_PLAIN[a.kind] ?? 'Hold'} ${clock(a.from)} to ${clock(a.to)}`}
                      onClick={() => props.openWhy(AVOID_PLAIN[a.kind] ?? 'A hold band', `${prettyDay(d)} ${clock(a.from)}–${clock(a.to)}`, { general: [`${AVOID_NAME[a.kind] ?? a.kind}: the texts advise against starting anything here.`], personal: [] }, a.kind)}
                      className="absolute inset-x-0 rounded-sm border border-dashed border-amber-300/40"
                      style={{ top: pct(a.from), height: height(a.from, a.to), background: 'repeating-linear-gradient(135deg, rgba(251,191,36,0.18) 0 4px, transparent 4px 8px)' }}
                    />
                  ))}
                  {d.good.filter((g) => g.kind !== 'brahma').map((g, i) => (
                    <div key={`g${i}`} aria-hidden className="absolute inset-x-0 border-l-2 border-white/30" style={{ top: pct(g.from), height: height(g.from, g.to) }} title={GOOD_NAME[g.kind]} />
                  ))}
                  {props.picks.map((p, li) =>
                    (d.layers[p.scenario]?.windows ?? []).map((w, i) => (
                      <button
                        key={`${p.scenario}${i}`}
                        type="button"
                        aria-label={`${props.labelOf(p.scenario)} ${clock(w.from)} to ${clock(w.to)}`}
                        onClick={() => props.openWhy(props.labelOf(p.scenario), `${prettyDay(d)} ${clock(w.from)}–${clock(w.to)}`, whyGroups(windowReasons(w), d), p.scenario)}
                        className="absolute rounded-sm"
                        style={{
                          top: pct(w.from),
                          height: height(w.from, w.to),
                          left: `${(li % 3) * 12}%`,
                          right: `${Math.max(0, 24 - (li % 3) * 12)}%`,
                          background: props.colourOf(p.scenario),
                          opacity: 0.85,
                        }}
                      />
                    )),
                  )}
                  {d.date === range.today && range.nowMin >= GRID_FROM && range.nowMin <= GRID_TO && (
                    <div aria-hidden className="absolute inset-x-0 h-0.5 bg-red-400" style={{ top: pct(range.nowMin) }} />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-white/60">
          {props.picks.map((p) => (
            <span key={p.scenario} className="inline-flex items-center gap-1">
              <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: props.colourOf(p.scenario) }} />
              {props.labelOf(p.scenario)}
            </span>
          ))}
          <span className="inline-flex items-center gap-1">
            <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: 'repeating-linear-gradient(135deg, rgba(251,191,36,0.5) 0 2px, transparent 2px 4px)' }} />
            Better to wait
          </span>
        </div>
      </div>
    </div>
  );
}

function WhySheet({ why, onClose }: { why: WhyState; onClose: () => void }) {
  return (
    <Sheet title={why.title} onClose={onClose}>
      <div data-testid="why-sheet">
        <div className="mb-3 tabular-nums text-white/80">{why.when}</div>
        {(['general', 'personal'] as const).map((g) =>
          why.groups[g].length ? (
            <section key={g} className="mb-4" data-testid={`why-${g}`}>
              <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-white/60">{WHY_HEADINGS[g]}</h4>
              <ul className="list-disc space-y-1 pl-5 text-sm text-white/80">
                {why.groups[g].map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </section>
          ) : null,
        )}
        <div className="text-xs text-white/40">{SOURCE_LINE}</div>
      </div>
    </Sheet>
  );
}
