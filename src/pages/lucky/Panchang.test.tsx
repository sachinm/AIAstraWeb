/** The personal Panchang screens and the ask bar, on days the server built from real engine rows (server docs/happy-hours/02). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LuckyTimesPage from './LuckyTimesPage';
import fixture from './panchang.fixture.json';

let place: string | null;
let puts: unknown[];
let asked: Array<{ text: string; context: unknown }>;
let reply: Record<string, unknown>;
const spoken: SpeechSynthesisUtterance[] = [];
let recogniser: { onresult?: (e: unknown) => void; onend?: () => void; start: () => void } | null = null;
let starts = 0;

beforeEach(() => {
  localStorage.setItem('token', 't');
  place = 'geo:37.3,-121.9,America/Los_Angeles';
  [puts, asked, starts] = [[], [], 0];
  spoken.length = 0;
  reply = { say: 'No. That falls in Rahu Kaal.', context: { act: 'work.sign_contract' }, show: { view: 'aaj', date: '2026-12-28' } };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    const q = new URL(url, 'http://x').searchParams;
    const json = (s: number, j?: unknown) => new Response(j === undefined ? null : JSON.stringify(j), { status: s });
    if (url.endsWith('/setup')) return json(200, { place, placeName: null, places: [{ key: 'pune', name: 'Pune, IN' }], scenarios: [], picks: [] });
    if (url.includes('/lucky/day')) return json(200, (fixture.days as Record<string, unknown>)[q.get('date') ?? '2026-12-27']);
    if (url.includes('/lucky/month')) return json(200, fixture.months.find((m) => m.from === (q.get('from') ?? '2026-12-27')));
    if (url.endsWith('/place')) { puts.push(body); return json(200, { place: 'Near San Jose' }); }
    if (url.endsWith('/ask')) { asked.push(body); return json(200, reply); }
    return json(204);
  }));
  class FakeRecognition {
    onresult?: (e: unknown) => void;
    onend?: () => void;
    constructor() { recogniser = this as never; }
    start() { starts += 1; }
    stop() { this.onend?.(); }
    abort() {}
  }
  vi.stubGlobal('SpeechRecognition', FakeRecognition);
  vi.stubGlobal('SpeechSynthesisUtterance', class { onend?: () => void; constructor(public text: string) {} });
  vi.stubGlobal('speechSynthesis', { cancel: vi.fn(), getVoices: () => [], speak: (u: SpeechSynthesisUtterance) => spoken.push(u) });
});
afterEach(() => {
  cleanup(); // before the fakes go: closing the page stops the voice
  vi.unstubAllGlobals();
  localStorage.clear();
});
const open = () => render(<MemoryRouter><LuckyTimesPage /></MemoryRouter>);
const say = async (words: string) => {
  fireEvent.click(await screen.findByRole('button', { name: 'Speak your question' }));
  act(() => recogniser!.onresult!({ results: [Object.assign([{ transcript: words }], { length: 1 })] }));
  await act(async () => recogniser!.onend!());
};

describe('Aaj', () => {
  it('names the Hindu day, gives one ruling, and lists the timings in the traditional order with how each is reckoned', async () => {
    open();
    expect(await screen.findByTestId('hindu-date')).toHaveTextContent('Ravivara · Krishna Panchami · Pausha');
    expect(screen.getByTestId('ruling')).toHaveTextContent(/Abhijit Muhurta.*Rahu Kaal is to be avoided absolutely/);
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

describe('the ask bar', () => {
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
});
