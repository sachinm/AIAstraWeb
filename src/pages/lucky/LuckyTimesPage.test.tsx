import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, render as renderRaw, screen, waitFor, within } from '@testing-library/react';
import LuckyTimesPage from './LuckyTimesPage';
import fixture from './panchang.fixture.json';
import * as events from '../../lib/events';

const CATALOG = [
  { area: 'work', label: 'Work', scenarios: [{ id: 'work.sign_contract', label: 'Sign a contract', ask: null }, { id: 'work.hard_talk_boss', label: 'A hard talk with the boss', ask: 'who' }] },
  { area: 'love', label: 'Love', scenarios: [{ id: 'love.first_date', label: 'A first date', ask: 'relationship' }] },
];

const render = (ui: JSX.Element) => renderRaw(<MemoryRouter>{ui}</MemoryRouter>);
/** Opens the Manage plans slide-over drawer. */
const plans = async () => fireEvent.click(await screen.findByTestId('manage-plans-btn'));
let askReply: Record<string, unknown> = {};
let dayOverride: ((date: string) => Record<string, unknown> | null) | null = null;
let monthOverride: ((from: string) => Record<string, unknown>) | null = null;

/** The window every layer shows; a test may swap it (the default is the older server's plain-key shape). */
let windowOverride: Record<string, unknown> | null = null;
let limbs: Record<string, unknown> = {};

function day(date: string, weekday: string, layers: Record<string, unknown> = {}) {
  return {
    ...limbs,
    date,
    weekday,
    sunrise: 400,
    sunset: 1020,
    personal: null,
    avoid: [{ kind: 'rahu_kalam', from: 788, to: 866 }],
    good: [{ kind: 'abhijit', from: 690, to: 732 }],
    layers,
  };
}

function rangeFor(picks: string[]) {
  const layer = { verdict: 'good', windows: [windowOverride ?? { from: 690, to: 731, score: 7, reasons: ['abhijit', 'hora:Jupiter', 'weekday:Thursday'] }], dayReasons: [] };
  const L = Object.fromEntries(picks.map((p) => [p, layer]));
  return {
    status: 'ok',
    place: 'sanjose',
    today: '2026-11-05',
    nowMin: 700,
    from: '2026-10-29',
    to: '2026-11-19',
    missing: [],
    now: { kind: 'good', what: 'abhijit', until: 731 },
    days: [day('2026-10-29', 'Thursday', L), day('2026-11-05', 'Thursday', L), day('2026-11-06', 'Friday', L), day('2026-11-12', 'Thursday', L)],
  };
}

let state: {
  place: string | null;
  picks: Array<{ scenario: string; shown: boolean; answers: Record<string, string> }>;
  forYourDay?: unknown;
  pendingFollowUp?: unknown;
};
let calls: Array<{ method: string; url: string; body?: any }>;

beforeEach(() => {
  windowOverride = null;
  dayOverride = null;
  monthOverride = null;
  limbs = {};
  localStorage.setItem('token', 't');
  localStorage.setItem('happy.clock', '24');
  askReply = { say: 'No. 12:30 pm tomorrow falls in Rahu Kaal.', context: { act: 'work.sign_contract' }, show: { view: 'aaj', date: '2026-12-28' } };
  state = { place: null, picks: [] };
  calls = [];
  events._reset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = (init.method ?? 'GET').toUpperCase();
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, url, body });
      const json = (s: number, j?: unknown) => new Response(j === undefined ? null : JSON.stringify(j), { status: s });
      if (url.endsWith('/api/lucky/setup')) return json(200, { place: state.place, places: [{ key: 'sanjose', name: 'San Jose, US' }, { key: 'pune', name: 'Pune, IN' }], scenarios: CATALOG, picks: state.picks });
      if (url.includes('/api/lucky/day')) {
        const d = new URL(url, 'http://x').searchParams.get('date') ?? '2026-12-27';
        const hit = dayOverride ? dayOverride(d) : ((fixture.days as Record<string, Record<string, unknown>>)[d] ?? null);
        if (!hit) return json(503, { error: 'not_ready' });
        return json(200, {
          ...hit,
          ...(state.forYourDay !== undefined ? { forYourDay: state.forYourDay } : {}),
          ...(state.pendingFollowUp !== undefined ? { pendingFollowUp: state.pendingFollowUp } : {}),
        });
      }
      if (url.includes('/api/lucky/month')) {
        const f = new URL(url, 'http://x').searchParams.get('from') ?? '2026-12-27';
        return json(200, monthOverride ? monthOverride(f) : fixture.months.find((m) => m.from === f));
      }
      if (url.endsWith('/api/lucky/ask')) return json(200, askReply);
      if (url.endsWith('/api/lucky/beginnings') && method === 'POST') return json(201, { id: 'beg-new', saved: true });
      if (url.includes('/api/lucky/beginnings/') && url.endsWith('/outcome') && method === 'PATCH') {
        state.pendingFollowUp = null;
        return json(200, { ok: true });
      }
      if (url.endsWith('/api/lucky/for-your-day/dismiss') && method === 'POST') return json(204);
      if (url.endsWith('/api/lucky/for-your-day/seed') && method === 'POST') {
        const seeded = {
          items: [{ act: 'work.sign_contract', label: 'Sign an agreement', reason: 'You chose this focus', windows: [{ name: 'Abhijit Muhurta', from: 710, to: 728 }], caution: null, clear: true }],
          askFocus: false,
          closedNote: null,
        };
        state.forYourDay = seeded;
        return json(200, { forYourDay: seeded });
      }
      if (url.endsWith('/api/lucky/place')) {
        if (body.lat !== undefined) {
          state.place = 'geo';
          return json(200, { place: 'Near San Jose' });
        }
        state.place = body.place;
        return json(204);
      }
      if (url.endsWith('/api/lucky/picks') && method === 'POST') {
        const p = { scenario: body.scenario, shown: true, answers: {} };
        state.picks.push(p);
        return json(201, { pick: p });
      }
      if (url.includes('/api/lucky/picks/') && method === 'PATCH') {
        const id = decodeURIComponent(url.split('/api/lucky/picks/')[1]!);
        const p = state.picks.find((x) => x.scenario === id)!;
        Object.assign(p, body.shown !== undefined ? { shown: body.shown } : {}, body.answers ? { answers: { ...p.answers, ...body.answers } } : {});
        return json(200, { pick: p });
      }
      if (url.includes('/api/lucky/picks/') && method === 'DELETE') {
        const id = decodeURIComponent(url.split('/api/lucky/picks/')[1]!);
        state.picks = state.picks.filter((x) => x.scenario !== id);
        return json(204);
      }
      if (url.includes('/api/lucky/range')) return json(200, rangeFor(state.picks.filter((p) => p.shown).map((p) => p.scenario)));
      if (url.endsWith('/api/analytics/events')) return json(204);
      return json(404, { error: 'not_found' });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('Lucky times page', () => {
  it('asks where the person is first; a city by name works and Location Pill opens PlaceSheet', async () => {
    render(<LuckyTimesPage />);
    expect(await screen.findByRole('dialog', { name: 'Where are you?' })).toBeInTheDocument();
    expect(screen.queryByTestId('ask-bar')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Find a city'), { target: { value: 'pun' } });
    expect(screen.queryByRole('button', { name: 'San Jose' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pune' }));
    expect(await screen.findByTestId('hindu-date')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ place: 'pune' });

    const pill = screen.getByTestId('location-pill');
    expect(pill).toHaveTextContent(/Pune.*24h/);
    fireEvent.click(pill);
    expect(await screen.findByRole('dialog', { name: 'Where are you?' })).toBeInTheDocument();
  });

  it('the Add menu lists only the catalog, grouped by area; adding shows the chip and its layer in Manage plans drawer', async () => {
    state.place = 'sanjose';
    render(<LuckyTimesPage />);
    await plans();
    const drawer = await screen.findByRole('dialog', { name: 'Manage plans' });
    fireEvent.click(within(drawer).getByRole('button', { name: /Add a plan/ }));
    const menu = within(drawer).getByRole('menu', { name: 'Add a plan' });
    expect(within(menu).getAllByRole('menuitem')).toHaveLength(3);
    expect(within(menu).getByText('Work')).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Sign a contract' }));
    expect(await within(drawer).findByRole('button', { name: 'Sign a contract', pressed: true })).toBeInTheDocument();
    expect(await within(drawer).findByTestId('today-work.sign_contract')).toHaveTextContent('11:30–12:11');
  });

  it('asks the one situation question before a scenario that needs it, and remembers it', async () => {
    state.place = 'sanjose';
    render(<LuckyTimesPage />);
    await plans();
    const drawer = await screen.findByRole('dialog', { name: 'Manage plans' });
    fireEvent.click(within(drawer).getByRole('button', { name: /Add a plan/ }));
    fireEvent.click(within(drawer).getByRole('menuitem', { name: 'A hard talk with the boss' }));
    const ask = await within(drawer).findByTestId('ask-card');
    expect(ask).toHaveTextContent('Who is it with?');
    fireEvent.click(within(ask).getByRole('button', { name: 'My boss' }));
    await waitFor(() => expect(within(drawer).queryByTestId('ask-card')).not.toBeInTheDocument());
    expect(state.picks[0]!.answers).toEqual({ who: 'boss' });
  });

  it('toggles a layer, removes a plan, and has no month view', async () => {
    state.place = 'sanjose';
    state.picks = [{ scenario: 'work.sign_contract', shown: true, answers: {} }, { scenario: 'love.first_date', shown: true, answers: { relationship: 'single' } }];
    render(<LuckyTimesPage />);
    await plans();
    const drawer = await screen.findByRole('dialog', { name: 'Manage plans' });
    fireEvent.click(await within(drawer).findByRole('tab', { name: 'Calendar' }));
    expect(within(within(drawer).getByRole('tablist', { name: 'Week' })).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Last week', 'This week', 'Next week']);
    await within(drawer).findByTestId('day-2026-11-05');
    expect(within(drawer).getAllByRole('button', { name: /^Sign a contract \d/ }).length).toBeGreaterThan(0);
    fireEvent.click(within(drawer).getByRole('button', { name: 'Sign a contract', pressed: true }));
    await waitFor(() => expect(within(drawer).queryAllByRole('button', { name: /^Sign a contract \d/ })).toHaveLength(0));
    fireEvent.click(within(drawer).getByRole('button', { name: 'Remove A first date' }));
    await waitFor(() => expect(within(drawer).queryByRole('button', { name: 'A first date', pressed: true })).not.toBeInTheDocument());
  });

  it('leads with the traditional names on a plan and in Why', async () => {
    state.place = 'sanjose';
    state.picks = [{ scenario: 'work.sign_contract', shown: true, answers: {} }];
    render(<LuckyTimesPage />);
    await plans();
    const card = await screen.findByTestId('today-work.sign_contract');
    expect(card).toHaveTextContent('Abhijit Muhurta, Jupiter hora');
    expect(screen.getByTestId('now-card')).toHaveTextContent('Rahu Kaal');
    fireEvent.click(within(card).getByRole('button', { name: /11:30/ }));
    const sheet = await screen.findByTestId('why-sheet');
    expect(sheet).toHaveTextContent('Abhijit muhurta');
    expect(sheet).toHaveTextContent('Jupiter hora');
  });

  it('groups Why under "For everyone" and "For you"', async () => {
    const keys = ['abhijit', 'hora:Jupiter', 'yoga:Siddhi', 'karana:Taitila', 'personal:tara_good', 'personal:hora_benefic'];
    windowOverride = { from: 690, to: 731, score: 9, reasons: keys.map((key) => ({ key, scope: key.startsWith('personal:') ? 'personal' : 'general' })), reasonKeys: keys };
    limbs = { yoga: { name: 'Siddhi', endHour: 15.65 }, karana: { name: 'Taitila', endHour: 21 } };
    state.place = 'sanjose';
    state.picks = [{ scenario: 'work.sign_contract', shown: true, answers: {} }];
    render(<LuckyTimesPage />);
    await plans();
    const card = await screen.findByTestId('today-work.sign_contract');
    expect(card).toHaveTextContent('an easy flow');
    fireEvent.click(within(card).getByRole('button', { name: /11:30/ }));
    const general = await screen.findByTestId('why-general');
    const personal = screen.getByTestId('why-personal');
    expect(general).toHaveTextContent('For everyone');
    expect(general).toHaveTextContent('Siddhi yoga, which the texts favour');
    expect(general).toHaveTextContent('Taitila karana, good for most acts');
    expect(general).toHaveTextContent('Yoga of the day: Siddhi, until 15:39');
    expect(general).not.toHaveTextContent('tara');
    expect(personal).toHaveTextContent('For you');
    expect(personal).toHaveTextContent('Your tara bala is good today');
    expect(personal).toHaveTextContent('The hora lord is a functional benefic in your chart');
    expect(personal).not.toHaveTextContent('Abhijit');
  });

  it('an older server (plain keys) still gets both groups, by the personal: prefix', async () => {
    windowOverride = { from: 690, to: 731, score: 7, reasons: ['abhijit', 'personal:moon_good'] };
    state.place = 'sanjose';
    state.picks = [{ scenario: 'work.sign_contract', shown: true, answers: {} }];
    render(<LuckyTimesPage />);
    await plans();
    const card = await screen.findByTestId('today-work.sign_contract');
    fireEvent.click(within(card).getByRole('button', { name: /11:30/ }));
    expect(await screen.findByTestId('why-general')).toHaveTextContent('Overlaps Abhijit muhurta');
    expect(screen.getByTestId('why-personal')).toHaveTextContent('Your chandra bala is good today');
  });

  it('integrates FollowUpCard, ForYourDayCard seed/dismiss, and AnswerSheet "Remember this" refresh on Aaj', async () => {
    state.place = 'sanjose';
    state.pendingFollowUp = {
      id: 'beg-past',
      act: 'work.sign_contract',
      actLabel: 'Sign an agreement',
      date: '2026-12-26',
      windowName: 'Abhijit Muhurta',
      from: 710,
      to: 728,
      prompt: 'On Saturday you signed an agreement in Abhijit Muhurta. How did it go?',
    };
    state.forYourDay = { items: [], askFocus: true, closedNote: null };
    askReply = {
      say: 'Begin in Abhijit Muhurta.',
      context: { act: 'work.sign_contract', date: '2026-12-27' },
      tier: 'deterministic',
      card: {
        kind: 'timing',
        title: 'Abhijit Muhurta',
        rows: [{ label: 'Abhijit Muhurta', timeText: '11:50 am – 12:08 pm', shubh: true }],
      },
      rememberOffer: { act: 'work.sign_contract', actLabel: 'Sign an agreement', date: '2026-12-27', from: 710, to: 728, windowName: 'Abhijit Muhurta' },
    };

    render(<LuckyTimesPage />);
    const followUp = await screen.findByTestId('follow-up-card');
    fireEvent.click(within(followUp).getByRole('button', { name: 'Well' }));
    await waitFor(() => expect(screen.queryByTestId('follow-up-card')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Work' }));
    expect(await screen.findByTestId('for-your-day-work.sign_contract')).toHaveTextContent('You chose this focus');

    const dayCallsBefore = calls.filter((c) => c.url.includes('/api/lucky/day')).length;
    fireEvent.change(screen.getByLabelText('Ask the Panchang'), { target: { value: 'Best time to sign?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    const replyEl = await screen.findByTestId('ask-reply');
    fireEvent.click(within(replyEl).getByRole('button', { name: 'Remember this' }));
    expect(await screen.findByTestId('remembered-badge')).toHaveTextContent('Remembered for Aaj');
    await waitFor(() => expect(calls.filter((c) => c.url.includes('/api/lucky/day')).length).toBeGreaterThan(dayCallsBefore));

    fireEvent.click(screen.getByRole('button', { name: 'Not this: Sign an agreement' }));
    await waitFor(() => expect(screen.queryByTestId('for-your-day-work.sign_contract')).not.toBeInTheDocument());
  });

  it('withholds Lagna & houses on Aaj and Bhava when birth time is uncertain', async () => {
    state.place = 'sanjose';
    const baseDay = (fixture.days as Record<string, Record<string, any>>)['2026-12-27']!;
    dayOverride = () => ({
      ...baseDay,
      day: {
        ...baseDay.day,
        forYou: {
          ...baseDay.day.forYou,
          lagna: null,
          houses: [{ from: 'Chandra', house: 7, life: 'Marriage and partners' }],
          birthTimeCertainty: 'unknown',
          certaintyNote: 'Your birth time is not certain, so your Lagna and houses are not shown.',
        },
      },
    });
    const baseMonth = fixture.months[0]!;
    monthOverride = () => ({
      ...baseMonth,
      birthTimeCertainty: 'unknown',
      bhavaNote: 'Your birth time is not certain, so your Lagna and twelve houses are not shown.',
      days: baseMonth.days.map((d) => ({ ...d, you: { ...d.you, lagna: null } })),
    });

    render(<LuckyTimesPage />);
    expect(await screen.findByTestId('birth-certainty-notice')).toHaveTextContent('Your birth time is not certain');
    fireEvent.click(screen.getByRole('tab', { name: /Bhava/ }));
    expect(await screen.findByTestId('bhava-uncertain')).toHaveTextContent('Lagna and twelve houses are not shown');
  });

  it('logs what the person clicks', async () => {
    state.place = 'sanjose';
    render(<LuckyTimesPage />);
    await plans();
    const drawer = await screen.findByRole('dialog', { name: 'Manage plans' });
    fireEvent.click(within(drawer).getByRole('button', { name: /Add a plan/ }));
    fireEvent.click(within(drawer).getByRole('menuitem', { name: 'Sign a contract' }));
    await within(drawer).findByTestId('today-work.sign_contract');
    fireEvent.click(within(drawer).getByRole('tab', { name: 'Calendar' }));
    const names = events._queued().map((e) => e.event);
    expect(names).toEqual(expect.arrayContaining(['page_view', 'add_menu_open', 'scenario_add', 'view_select']));
    await act(async () => {
      await events.flushEvents();
    });
    expect(calls.some((c) => c.url.endsWith('/api/analytics/events') && c.body.events.length >= 4)).toBe(true);
  });
});
