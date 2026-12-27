/** The personal Panchang screens, Aaj cards, and AskBar/AnswerSheet, on days built from real engine rows (server docs/happy-hours/02). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LuckyTimesPage from './LuckyTimesPage';
import AlmanacBand from './AlmanacBand';
import ForYourDayCard from './ForYourDayCard';
import FollowUpCard from './FollowUpCard';
import { ForYouCard } from './AajView';
import MasaView, { BhavaView } from './MasaView';
import AskBar from './AskBar';
import AnswerSheet from './AnswerSheet';
import type { MonthDay, PanchangDay } from '../../lib/panchangApi';
import fixture from './panchang.fixture.json';

let place: string | null;
let puts: unknown[];
let asked: Array<{ text: string; context: unknown; confirmQuota?: boolean }>;
let beginnings: unknown[];
let outcomes: Array<{ id: string; outcome: string }>;
let dismissedActs: string[];
let seededTopics: string[];
let reply: Record<string, unknown>;
let askHandler: ((body: { text: string; context: unknown; confirmQuota?: boolean }) => Promise<Response>) | null;
let dayExtra: Record<string, unknown>;
const spoken: SpeechSynthesisUtterance[] = [];
let recogniser: { onresult?: (e: unknown) => void; onend?: () => void; start: () => void } | null = null;
let starts = 0;

const sampleDay = (fixture.days as unknown as Record<string, { day: PanchangDay }>)['2026-12-27']!.day;

beforeEach(() => {
  localStorage.setItem('token', 't');
  place = 'geo:37.3,-121.9,America/Los_Angeles';
  [puts, asked, beginnings, outcomes, dismissedActs, seededTopics, starts] = [[], [], [], [], [], [], 0];
  spoken.length = 0;
  askHandler = null;
  dayExtra = {};
  reply = { say: 'No. That falls in Rahu Kaal.', context: { act: 'work.sign_contract' }, show: { view: 'aaj', date: '2026-12-28' } };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      const q = new URL(url, 'http://x').searchParams;
      const json = (s: number, j?: unknown) => new Response(j === undefined ? null : JSON.stringify(j), { status: s });
      if (url.endsWith('/setup')) return json(200, { place, placeName: null, places: [{ key: 'pune', name: 'Pune, IN' }], scenarios: [], picks: [] });
      if (url.includes('/lucky/day')) {
        const base = (fixture.days as Record<string, Record<string, unknown>>)[q.get('date') ?? '2026-12-27'];
        return json(200, { ...base, ...dayExtra });
      }
      if (url.includes('/lucky/month')) return json(200, fixture.months.find((m) => m.from === (q.get('from') ?? '2026-12-27')));
      if (url.endsWith('/place')) {
        puts.push(body);
        return json(200, { place: 'Near San Jose' });
      }
      if (url.endsWith('/ask')) {
        asked.push(body);
        if (askHandler) return askHandler(body);
        return json(200, reply);
      }
      if (url.endsWith('/beginnings') && (init.method ?? 'GET').toUpperCase() === 'POST') {
        beginnings.push(body);
        return json(201, { id: 'beg-1', saved: true });
      }
      if (url.includes('/beginnings/') && url.endsWith('/outcome')) {
        const id = decodeURIComponent(url.split('/beginnings/')[1]!.split('/')[0]!);
        outcomes.push({ id, outcome: body.outcome });
        return json(200, { ok: true });
      }
      if (url.endsWith('/for-your-day/dismiss')) {
        dismissedActs.push(body.act);
        return json(204);
      }
      if (url.endsWith('/for-your-day/seed')) {
        seededTopics.push(body.topic);
        return json(200, { forYourDay: { items: [], askFocus: false, closedNote: null } });
      }
      return json(204);
    }),
  );
  class FakeRecognition {
    onresult?: (e: unknown) => void;
    onend?: () => void;
    constructor() {
      recogniser = this as never;
    }
    start() {
      starts += 1;
    }
    stop() {
      this.onend?.();
    }
    abort() {}
  }
  vi.stubGlobal('SpeechRecognition', FakeRecognition);
  vi.stubGlobal('SpeechSynthesisUtterance', class { onend?: () => void; constructor(public text: string) {} });
  vi.stubGlobal('speechSynthesis', { cancel: vi.fn(), getVoices: () => [], speak: (u: SpeechSynthesisUtterance) => spoken.push(u) });
});
afterEach(() => {
  cleanup(); // before the fakes go: closing the page stops the voice
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const open = () => render(<MemoryRouter><LuckyTimesPage /></MemoryRouter>);
const say = async (words: string) => {
  fireEvent.click(await screen.findByRole('button', { name: 'Speak your question' }));
  const confirm = screen.queryByRole('button', { name: 'Continue with mic' });
  if (confirm) fireEvent.click(confirm);
  act(() => recogniser!.onresult!({ results: [Object.assign([{ transcript: words }], { length: 1 })] }));
  await act(async () => recogniser!.onend!());
};

describe('Aaj', () => {
  it('names the Hindu day, gives one ruling, renders AlmanacBand and mobile Now & Key Spans, and lists timings in order', async () => {
    open();
    expect(await screen.findByTestId('hindu-date')).toHaveTextContent('Ravivara · Krishna Panchami · Pausha');
    expect(screen.getByTestId('ruling')).toHaveTextContent(/Abhijit Muhurta.*Rahu Kaal is to be avoided absolutely/);
    expect(screen.getByTestId('almanac-band')).toBeInTheDocument();
    expect(screen.getByTestId('now-key-spans')).toBeInTheDocument();
    expect(screen.getByTestId('location-pill')).toHaveTextContent(/San Jose.*12h/);
    const names = screen.getAllByTestId(/^timing-/).map((x) => x.getAttribute('data-testid'));
    expect(names.slice(0, 5)).toEqual(['timing-brahma', 'timing-abhijit', 'timing-rahu_kaal', 'timing-yamaganda', 'timing-gulika_kaal']);
    expect(screen.getByTestId('timing-abhijit')).toHaveTextContent('The 8th of the 15 day muhurtas, centred on local noon');
    expect(within(screen.getByTestId('timing-rahu_kaal')).getByText('Ashubh')).toBeInTheDocument();
    expect(screen.getByTestId('for-you')).toHaveTextContent(/Rashi.*Lagna.*Chandra Bala/);
  });

  it('writes the month as the family does', async () => {
    localStorage.setItem('happy.month', 'amanta');
    open();
    expect(await screen.findByTestId('hindu-date')).toHaveTextContent('Margashirsha');
  });

  it('shows unified 5 tabs without Sankalpa tab and opens Manage plans drawer', async () => {
    open();
    const tablist = await screen.findByRole('tablist', { name: 'Panchang' });
    const tabNames = within(tablist).getAllByRole('tab').map((t) => t.textContent);
    expect(tabNames).toHaveLength(5);
    expect(tabNames.join(' ')).not.toContain('Sankalpa');
    fireEvent.click(await screen.findByTestId('manage-plans-btn'));
    expect(await screen.findByRole('dialog', { name: 'Manage plans' })).toBeInTheDocument();
  });
});

describe('the other screens', () => {
  it('gives each limb its significance', async () => {
    open();
    fireEvent.click(await screen.findByRole('tab', { name: /Panchang/ }));
    expect(await screen.findByTestId('limb-nakshatra')).toHaveTextContent(/Magha.*Deity.*the Pitrs.*Gana.*Rakshasa/);
    expect(screen.getByTestId('limb-tithi')).toHaveTextContent(/Purna.*Favours/);
  });
  it('sets Rahu Kaal above the choghadiya', async () => {
    open();
    fireEvent.click(await screen.findByRole('tab', { name: /Muhurta/ }));
    expect((await screen.findAllByText('Meets Rahu Kaal: begin nothing in that part')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('tab', { name: 'Hora' }));
    expect(screen.getAllByText(/Hora$/).length).toBeGreaterThanOrEqual(24);
  });
  it('shows thirty days, marks Amavasya and the skipped Purnima, and opens a day', async () => {
    open();
    fireEvent.click(await screen.findByRole('tab', { name: /Masa/ }));
    await waitFor(() => expect(screen.getAllByTestId(/^masa-/)).toHaveLength(29));
    expect(screen.getByTestId('masa-2027-01-07')).toHaveTextContent(/Amavasya.*No auspicious beginnings on Amavasya/);
    expect(screen.getByTestId('masa-2027-01-21')).toHaveTextContent('Purnima');
    fireEvent.click(screen.getByTestId('masa-2027-01-07'));
    await waitFor(() => expect(screen.getByTestId('ruling')).toHaveTextContent('Amavasya'));
  });
  it('gathers the days by house, with the slower grahas', async () => {
    open();
    fireEvent.click(await screen.findByRole('tab', { name: /Bhava/ }));
    await waitFor(() => expect(screen.getAllByTestId(/^house-/)).toHaveLength(12));
    await waitFor(() => expect(screen.getByText(/Guru in/)).toBeInTheDocument());
  });
});

describe('the place', () => {
  it('uses the phone, sending only a rounded position', async () => {
    place = null;
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { geolocation: { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: 37.33821, longitude: -121.88633 } }) } }));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Use my location' }));
    await waitFor(() => expect(puts).toEqual([{ lat: 37.3, lon: -121.9, tz: expect.any(String) }]));
    expect(await screen.findByTestId('hindu-date')).toBeInTheDocument();
  });
  it('follows someone who has travelled, without asking again', async () => {
    const geo = (state: string) => ({ permissions: { query: async () => ({ state }) }, geolocation: { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: 18.52, longitude: 73.857 } }) } });
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), geo('granted')));
    open();
    await waitFor(() => expect(puts).toEqual([{ lat: 18.5, lon: 73.9, tz: expect.any(String) }]));
    cleanup();
    puts = [];
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), geo('prompt')));
    open();
    await screen.findByTestId('hindu-date');
    expect(puts).toEqual([]);
  });
  it('offers cities when the phone does not share it', async () => {
    place = null;
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { geolocation: { getCurrentPosition: (_: unknown, no: () => void) => no() } }));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Use my location' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose your city below');
  });
});

describe('AlmanacBand, ForYourDayCard, FollowUpCard, MasaView & Wireframe 9', () => {
  it('AlmanacBand shows sunrise/noon/sunset, Shubh/Ashubh SR markers, Now marker, and held/trimmed notes', () => {
    const trimmedDay: PanchangDay = {
      ...sampleDay,
      nowMin: 720,
      timings: [
        ...sampleDay.timings,
        { key: 'bhadra', name: 'Bhadra', how: 'Vishti Karana', shubh: false, from: 300, to: 1100, held: null },
      ],
    };
    render(<AlmanacBand day={trimmedDay} isToday />);
    const band = screen.getByTestId('almanac-band');
    expect(band).toHaveTextContent(/Sunrise.*Local noon.*Sunset/);
    expect(band).toHaveTextContent('Shubh:');
    expect(band).toHaveTextContent('Ashubh:');
    expect(band).toHaveTextContent(/Now 12:00 pm/);
    expect(band).toHaveTextContent(/Abhijit Muhurta.*Held back by Yamaganda/);
    expect(band).toHaveTextContent(/Bhadra runs from before sunrise past sunset/);
  });

  it('ForYourDayCard renders fact-backed items, handles "Not this" dismiss, and shows empty-state 5 week-focus chips', async () => {
    const onDismiss = vi.fn(async () => {});
    const onSeed = vi.fn(async () => {});
    const onManagePlans = vi.fn();
    const { rerender } = render(
      <ForYourDayCard
        forYourDay={{
          items: [
            {
              act: 'work.sign_contract',
              label: 'Sign an agreement',
              reason: 'You planned this',
              planned: { id: 'b1', from: 710, to: 728, windowName: 'Abhijit Muhurta' },
              windows: [{ name: 'Abhijit Muhurta', from: 710, to: 728 }],
              caution: 'Rahu Kaal 3:45 pm – 4:57 pm',
              clear: true,
            },
          ],
          askFocus: false,
          closedNote: null,
        }}
        onDismiss={onDismiss}
        onSeed={onSeed}
        onManagePlans={onManagePlans}
      />,
    );
    expect(screen.getByTestId('for-your-day')).toHaveTextContent('Likely on your mind today');
    expect(screen.getByTestId('for-your-day-work.sign_contract')).toHaveTextContent(/You planned this.*Abhijit Muhurta/);
    fireEvent.click(screen.getByRole('button', { name: 'Not this: Sign an agreement' }));
    expect(onDismiss).toHaveBeenCalledWith('work.sign_contract');

    rerender(
      <ForYourDayCard
        forYourDay={{ items: [], askFocus: true, closedNote: null }}
        onDismiss={onDismiss}
        onSeed={onSeed}
        onManagePlans={onManagePlans}
      />,
    );
    expect(screen.getByText('What are you beginning this week?')).toBeInTheDocument();
    expect(within(screen.getByTestId('for-your-day-focus')).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Work',
      'A purchase',
      'A journey',
      'Study',
      'Nothing new',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Work' }));
    expect(onSeed).toHaveBeenCalledWith('work');
  });

  it('FollowUpCard renders inline "How did it go?" and submits all 4 outcomes', () => {
    const onOutcome = vi.fn(async () => {});
    render(
      <FollowUpCard
        followUp={{
          id: 'ev-1',
          act: 'work.sign_contract',
          actLabel: 'Sign an agreement',
          date: '2026-12-27',
          windowName: 'Abhijit Muhurta',
          from: 710,
          to: 728,
          prompt: 'On Sunday you signed an agreement in Abhijit Muhurta. How did it go?',
        }}
        onOutcome={onOutcome}
      />,
    );
    const card = screen.getByTestId('follow-up-card');
    expect(card).toHaveTextContent('On Sunday you signed an agreement in Abhijit Muhurta. How did it go?');
    for (const [label, code] of [
      ['Well', 'well'],
      ['Not as hoped', 'not_as_hoped'],
      ['I did not do it', 'skipped'],
      ['Do not ask', 'opt_out'],
    ] as const) {
      fireEvent.click(within(card).getByRole('button', { name: label }));
      expect(onOutcome).toHaveBeenCalledWith('ev-1', code);
    }
  });

  it('Wireframe 9: ForYouCard and BhavaView withhold Lagna/houses and explain cleanly when birth time is uncertain', () => {
    const onSetBirthTime = vi.fn();
    render(
      <ForYouCard
        you={{
          rashi: 'Kumbha (Aquarius)',
          lagna: null,
          surya: 'Dhanu (Sagittarius)',
          star: 'Dhanishtha',
          chandraBala: { house: 7, good: true, line: 'Chandra is 7th from your Rashi: Chandra Bala is good.' },
          tara: { name: 'Sadhana', good: true, line: 'Sadhana Tara, accomplishment.' },
          houses: [{ from: 'Chandra', house: 7, life: 'Marriage and partners' }],
          dasha: { lords: ['Guru', 'Budha'], line: 'Guru Mahadasha · Budha Antardasha' },
          birthTimeCertainty: 'approximate',
          certaintyNote: 'Your birth time is not certain, so your Lagna and houses are not shown.',
        }}
        onSetBirthTime={onSetBirthTime}
      />,
    );
    expect(screen.getByTestId('for-you')).not.toHaveTextContent('Lagna:');
    expect(screen.getByTestId('for-you-dasha')).toHaveTextContent('Guru Mahadasha · Budha Antardasha');
    expect(screen.getByTestId('birth-certainty-notice')).toHaveTextContent('Your birth time is not certain, so your Lagna and houses are not shown.');
    fireEvent.click(screen.getByRole('button', { name: 'Set birth time' }));
    expect(onSetBirthTime).toHaveBeenCalledTimes(1);

    const monthDays: MonthDay[] = [
      {
        date: '2026-12-27',
        weekday: 'Sunday',
        tithi: 'Panchami',
        paksha: 'Krishna',
        star: 'Magha',
        month: 'Pausha',
        mark: null,
        abhijit: null,
        rahuKaal: null,
        ruling: { verdict: 'begin', by: null, line: 'Begin in Abhijit.', best: null },
        begin: [],
        you: { chandra: 7, good: true, tara: 'Sadhana', taraGood: true, lagna: null },
      },
    ];
    render(
      <BhavaView
        days={monthDays}
        slow={null}
        loading={false}
        onOpen={vi.fn()}
        birthTimeCertainty="unknown"
        bhavaNote="Your birth time is unknown, so Lagna houses are withheld."
        onSetBirthTime={onSetBirthTime}
      />,
    );
    expect(screen.getByTestId('bhava-uncertain')).toHaveTextContent('Your birth time is unknown, so Lagna houses are withheld.');
  });

  it('BhavaView renders bhava-uncertain (not "Add your birth details") when birthTimeCertainty is unknown and every d.you is null', () => {
    const nullYouDays: MonthDay[] = [
      {
        date: '2026-12-27',
        weekday: 'Sunday',
        tithi: 'Panchami',
        paksha: 'Krishna',
        star: 'Magha',
        month: 'Pausha',
        mark: null,
        abhijit: null,
        rahuKaal: null,
        ruling: { verdict: 'begin', by: null, line: 'Begin in Abhijit.', best: null },
        begin: [],
        you: null,
      },
    ];
    render(
      <BhavaView
        days={nullYouDays}
        slow={null}
        loading={false}
        onOpen={vi.fn()}
        birthTimeCertainty="unknown"
        bhavaNote="Your birth time is unknown and the Moon changed sign and star on that day, so houses are not shown."
        onSetBirthTime={vi.fn()}
      />,
    );
    expect(screen.getByTestId('bhava-uncertain')).toBeInTheDocument();
    expect(screen.queryByText(/Add your birth details/)).not.toBeInTheDocument();
  });

  it('MasaView shows closed-day suitability, "Next clear day" jump, and null-guards Chandra/Tara', () => {
    const onOpen = vi.fn();
    const days: MonthDay[] = [
      {
        date: '2026-12-28',
        weekday: 'Monday',
        tithi: 'Shashthi',
        paksha: 'Krishna',
        star: 'Purva Phalguni',
        month: 'Pausha',
        mark: null,
        abhijit: null,
        rahuKaal: { from: 513, to: 585 },
        ruling: {
          verdict: 'none',
          by: 'adverse_tara',
          line: 'For you, not a day to begin.',
          suits: 'Suits routine work, study, and finishing what is already under way.',
          best: null,
        },
        begin: [],
        you: { chandra: null, good: null, tara: null, taraGood: null, lagna: null },
      },
      {
        date: '2026-12-29',
        weekday: 'Tuesday',
        tithi: 'Saptami',
        paksha: 'Krishna',
        star: 'Uttara Phalguni',
        month: 'Pausha',
        mark: null,
        abhijit: { from: 711, to: 749 },
        rahuKaal: { from: 874, to: 946 },
        ruling: {
          verdict: 'begin',
          by: null,
          line: 'Begin in Abhijit Muhurta.',
          best: { kind: 'abhijit', name: 'Abhijit Muhurta', from: 711, to: 749 },
        },
        begin: [],
        you: { chandra: 8, good: false, tara: 'Mitra', taraGood: true, lagna: 7 },
      },
    ];
    render(<MasaView days={days} loading={false} today="2026-12-28" onOpen={onOpen} />);
    expect(screen.getByTestId('masa-2026-12-28')).toHaveTextContent('Suits routine work, study, and finishing what is already under way.');
    expect(screen.getByTestId('masa-2026-12-28')).not.toHaveTextContent('For you:');
    expect(screen.getByTestId('masa-2026-12-29')).toHaveTextContent('Chandrashtama; Mitra Tara');
    fireEvent.click(screen.getByRole('button', { name: /Next clear day/ }));
    expect(onOpen).toHaveBeenCalledWith('2026-12-29');
  });
});

describe('the ask bar & AnswerSheet', () => {
  it('uses theme-aware surface without hardcoded #0b0a1f, hides resting chips until focused, and shows mic confirmation once', async () => {
    open();
    const bar = await screen.findByTestId('ask-bar');
    expect(bar.className).not.toContain('#0b0a1f');
    expect(bar.className).toContain('glass-bar');
    expect(screen.queryByRole('button', { name: 'When is Rahu Kaal?' })).not.toBeInTheDocument();

    const input = screen.getByLabelText('Ask the Panchang');
    fireEvent.focus(input);
    expect(screen.getByRole('button', { name: 'When is Rahu Kaal?' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Voice privacy information' }));
    expect(screen.getByTestId('mic-privacy-info')).toHaveTextContent('We receive only the words');

    fireEvent.click(screen.getByRole('button', { name: 'Speak your question' }));
    expect(starts).toBe(0);
    expect(screen.getByTestId('mic-privacy-confirm')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue with mic' }));
    expect(starts).toBe(1);
    expect(localStorage.getItem('happy.mic')).toBe('1');

    fireEvent.click(screen.getByRole('button', { name: 'Stop listening' }));
    const beforeSecond = starts;
    fireEvent.click(screen.getByRole('button', { name: 'Speak your question' }));
    expect(screen.queryByTestId('mic-privacy-confirm')).not.toBeInTheDocument();
    expect(starts).toBe(beforeSecond + 1);
  });

  it('falls back gracefully to typing when SpeechRecognition is unavailable', async () => {
    vi.stubGlobal('SpeechRecognition', undefined);
    vi.stubGlobal('webkitSpeechRecognition', undefined);
    render(<AskBar date="2026-12-27" onShow={vi.fn()} onChat={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Speak your question' })).not.toBeInTheDocument();
    const box = screen.getByLabelText('Ask the Panchang');
    fireEvent.change(box, { target: { value: 'When is Rahu Kaal?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByTestId('ask-reply')).toHaveTextContent('No. That falls in Rahu Kaal.');
  });

  it('one tap: speak, it sends itself, moves the screen and answers aloud', async () => {
    open();
    await say('may I sign at noon tomorrow');
    expect(asked.map((a) => a.text)).toEqual(['may I sign at noon tomorrow']);
    expect(await screen.findByTestId('ask-reply')).toHaveTextContent('Rahu Kaal');
    await waitFor(() => expect(screen.getByTestId('hindu-date')).toHaveTextContent('Somavara'));
    expect(spoken.map((u) => u.text)).toEqual(['No. That falls in Rahu Kaal.']);
  });

  it('listens again only after its own question has been heard', async () => {
    reply = { say: 'What do you wish to begin?', ask: { question: 'What do you wish to begin?', chips: ['Travel'] }, context: {} };
    open();
    await say('when is a good time');
    await waitFor(() => expect(spoken).toHaveLength(1));
    expect(starts).toBe(1);
    act(() => spoken[0]!.onend!({} as never));
    expect(starts).toBe(2);
    expect(screen.getByRole('button', { name: 'Travel' })).toBeInTheDocument();
  });

  it('a typed question is not read aloud, and keeps the thread', async () => {
    open();
    const box = await screen.findByLabelText('Ask the Panchang');
    for (const q of ['may I sign at noon', 'and on Friday?']) {
      fireEvent.change(box, { target: { value: q } });
      fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
      await waitFor(() => expect(screen.getByTestId('ask-reply')).toHaveTextContent(q));
    }
    expect(asked[1]!.context).toEqual({ act: 'work.sign_contract' });
    expect(spoken).toHaveLength(0);
  });

  it('AnswerSheet renders Wireframe 10 card (max 5 rows), "Remember this", collapsible "Why?", "Open day", and pre-tap quota confirmation', async () => {
    let callNum = 0;
    askHandler = async (body) => {
      callNum += 1;
      if (callNum === 1 && !body.confirmQuota) {
        return new Response(
          JSON.stringify({
            say: 'This comparison uses one monthly question.',
            context: { act: 'work.sign_contract' },
            tier: 'policy',
            confirmQuotaRequired: true,
            quotaNotice: { uses: 0, remaining: 4, limit: 5, line: 'Uses 1 of your 5 questions this month' },
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          say: 'Sign the lease on Sunday in Abhijit Muhurta.',
          context: { act: 'work.sign_contract', date: '2026-12-27' },
          tier: 'ai',
          quotaNotice: { uses: 1, remaining: 3, limit: 5, line: 'Uses 1 of your 5 questions this month (3 left)' },
          card: {
            kind: 'shortlist',
            title: 'Your two beginnings',
            subtitle: 'Ranked by restraint-free timing',
            rows: [
              { label: 'Lease · Sunday', detail: 'Abhijit Muhurta', timeText: '11:50 – 12:08', shubh: true },
              { label: 'Car · Friday', detail: 'Shubh Choghadiya', timeText: '1:17 – 1:31', shubh: true },
              { label: 'Rahu Kaal, Sunday', timeText: '3:45 – 4:57', shubh: false },
              { label: 'Row 4', timeText: '4:58 – 5:10', shubh: true },
              { label: 'Row 5', timeText: '5:11 – 5:20', shubh: true },
              { label: 'Row 6 should be capped', timeText: '6:00 – 6:30', shubh: null },
            ],
          },
          why: [{ name: 'Abhijit Muhurta', detail: 'The 8th day muhurta around local noon', source: 'Muhurta Chintamani, ch. 1' }],
          rememberOffer: { act: 'work.sign_contract', actLabel: 'Sign an agreement', date: '2026-12-27', from: 710, to: 728, windowName: 'Abhijit Muhurta' },
          show: { view: 'aaj', date: '2026-12-28' },
        }),
        { status: 200 },
      );
    };

    const onShow = vi.fn();
    render(<AskBar date="2026-12-27" onShow={onShow} onChat={vi.fn()} quota={{ remaining: 4, limit: 5 }} />);
    const box = screen.getByLabelText('Ask the Panchang');
    fireEvent.change(box, { target: { value: 'Lease and car this week?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    expect(await screen.findByTestId('quota-confirm-box')).toHaveTextContent('Uses 1 of your 5 questions this month');
    expect(asked[0]!.confirmQuota).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Use 1 question' }));

    await waitFor(() => expect(asked).toHaveLength(2));
    expect(asked[1]!.confirmQuota).toBe(true);
    const card = await screen.findByTestId('muhurta-card');
    expect(card).toHaveAttribute('data-card-kind', 'shortlist');
    expect(within(card).getAllByRole('listitem')).toHaveLength(5);
    expect(card).not.toHaveTextContent('Row 6 should be capped');
    expect(screen.getByTestId('quota-notice-badge')).toHaveTextContent('3 left');

    fireEvent.click(screen.getByRole('button', { name: /Why\?/ }));
    expect(screen.getByTestId('ask-why-list')).toHaveTextContent('Muhurta Chintamani, ch. 1');

    const savedSpy = vi.fn();
    window.addEventListener('happy:beginning-saved', savedSpy);
    fireEvent.click(screen.getByRole('button', { name: 'Remember this' }));
    expect(await screen.findByTestId('remembered-badge')).toHaveTextContent('Remembered for Aaj');
    expect(beginnings).toEqual([
      { act: 'work.sign_contract', actLabel: 'Sign an agreement', date: '2026-12-27', fromMin: 710, toMin: 728, windowName: 'Abhijit Muhurta' },
    ]);
    expect(savedSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Open day' }));
    expect(onShow).toHaveBeenCalledWith({ view: 'aaj', date: '2026-12-28' });
  });

  it('shows "Consulting the Panchang…" while awaiting /api/lucky/ask and falls back after 10 s timeout', async () => {
    vi.useFakeTimers();
    askHandler = () => new Promise<Response>(() => {});
    render(<AskBar date="2026-12-27" onShow={vi.fn()} onChat={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Ask the Panchang'), { target: { value: 'Best day for travel?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    expect(screen.getByTestId('ask-reply')).toHaveTextContent('Consulting the Panchang…');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(screen.getByTestId('ask-fallback-note')).toHaveTextContent('10-second limit');
    expect(screen.getByTestId('ask-reply')).toHaveTextContent('rule-based Panchang answer');
  });

  it('AnswerSheet renders directly with waiting state and server fallback note', () => {
    const { rerender } = render(
      <AnswerSheet asking reply={null} onClose={vi.fn()} onShow={vi.fn()} onChat={vi.fn()} onConfirmQuota={vi.fn()} />,
    );
    expect(screen.getByTestId('ask-reply')).toHaveTextContent('Consulting the Panchang…');

    rerender(
      <AnswerSheet
        asking={false}
        reply={{
          q: 'Travel?',
          say: 'Use Abhijit Muhurta.',
          context: {},
          timedOut: true,
        }}
        onClose={vi.fn()}
        onShow={vi.fn()}
        onChat={vi.fn()}
        onConfirmQuota={vi.fn()}
      />,
    );
    expect(screen.getByTestId('ask-fallback-note')).toBeInTheDocument();
  });
});
