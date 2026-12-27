import { expect, test, type Page, type Route } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newState, signIn, stubApi } from './stubApi';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/pages/lucky/panchang.fixture.json'), 'utf8')) as {
  days: Record<string, Record<string, any>>;
  months: Array<{ from: string; today: string; days: Array<Record<string, any>>; missing: string[]; slow: unknown }>;
};

/**
 * Lucky times end to end (server docs/reading-engine/49-lucky-times-test-plan.md §3 & docs/happy-hours/03-wireframes.html):
 * place set once, unified 5-tab + Manage plans drawer, AlmanacBand, For Your Day, Follow-up, AnswerSheet (Wireframe 10),
 * uncertain birth time (Wireframe 9), and 375/820/1280 screenshots in both light and dark themes.
 */
interface LuckyStub {
  place: string | null;
  picks: Array<{ scenario: string; shown: boolean; answers: Record<string, string> }>;
  events: Array<{ event: string; target?: string }>;
  forYourDay?: {
    items: Array<{
      act: string;
      label: string;
      reason: string;
      planned?: { id: string; from: number; to: number; windowName: string };
      windows: Array<{ name: string; from: number; to: number }>;
      caution: string | null;
      clear: boolean;
    }>;
    askFocus: boolean;
    closedNote: string | null;
  };
  pendingFollowUp?: {
    id: string;
    act: string;
    actLabel: string;
    date: string;
    windowName: string;
    from: number;
    to: number;
    prompt: string;
  } | null;
  uncertainBirthTime?: boolean;
  askHandler?: (body: Record<string, any>) => Record<string, any>;
}

const CATALOG = [
  { area: 'work', label: 'Work', scenarios: [{ id: 'work.sign_contract', label: 'Sign a contract', ask: null }, { id: 'work.hard_talk_boss', label: 'A hard talk with the boss', ask: 'who' }] },
  { area: 'love', label: 'Love', scenarios: [{ id: 'love.first_date', label: 'A first date', ask: 'relationship' }] },
];

function range(l: LuckyStub) {
  const today = new Date().toISOString().slice(0, 10);
  const days = [];
  for (let i = -7; i <= 14; i++) {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    const layers = Object.fromEntries(
      l.picks.filter((p) => p.shown).map((p, k) => [p.scenario, { verdict: 'good', windows: [{ from: 600 + k * 120, to: 660 + k * 120, score: 6, reasons: ['abhijit', 'hora:Jupiter'] }], dayReasons: [] }]),
    );
    days.push({ date: d.toISOString().slice(0, 10), weekday: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()], sunrise: 400, sunset: 1020, personal: null, avoid: [{ kind: 'rahu_kalam', from: 780, to: 860 }], good: [{ kind: 'abhijit', from: 690, to: 732 }], layers });
  }
  return { status: 'ok', place: l.place, today, nowMin: 700, from: days[0]!.date, to: days[days.length - 1]!.date, missing: [], now: { kind: 'good', what: 'abhijit', until: 732 }, days };
}

async function stubLucky(page: Page, l: LuckyStub) {
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: body === undefined ? '' : JSON.stringify(body) });
  await page.route('**/api/lucky/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    const body = req.postDataJSON?.() as Record<string, any> | null;
    if (url.pathname.endsWith('/setup')) {
      return json(route, { place: l.place, placeName: l.place === 'sanjose' ? 'San Jose, US' : l.place === 'pune' ? 'Pune, IN' : null, places: [{ key: 'sanjose', name: 'San Jose, US' }, { key: 'pune', name: 'Pune, IN' }], scenarios: CATALOG, picks: l.picks });
    }
    if (url.pathname.endsWith('/day')) {
      const dateKey = url.searchParams.get('date') ?? '2026-12-27';
      const base = fixture.days[dateKey];
      if (!base) return json(route, { error: 'not_ready' }, 503);
      const day = l.uncertainBirthTime
        ? {
            ...base.day,
            forYou: {
              ...base.day.forYou,
              lagna: null,
              houses: [{ from: 'Chandra', house: 7, life: 'Marriage and partners' }],
              birthTimeCertainty: 'approximate',
              certaintyNote: 'Your birth time is not certain, so your Lagna and houses are not shown.',
            },
          }
        : base.day;
      return json(route, {
        ...base,
        day,
        ...(l.forYourDay !== undefined ? { forYourDay: l.forYourDay } : {}),
        ...(l.pendingFollowUp !== undefined ? { pendingFollowUp: l.pendingFollowUp } : {}),
      });
    }
    if (url.pathname.endsWith('/month')) {
      const base = fixture.months.find((m) => m.from === (url.searchParams.get('from') ?? '2026-12-27'));
      if (!base) return json(route, { error: 'not_ready' }, 503);
      if (l.uncertainBirthTime) {
        return json(route, {
          ...base,
          birthTimeCertainty: 'approximate',
          bhavaNote: 'Your birth time is not certain, so your Lagna and twelve houses are not shown.',
          days: base.days.map((d) => ({ ...d, you: d.you ? { ...d.you, lagna: null } : null })),
        });
      }
      return json(route, base);
    }
    if (url.pathname.endsWith('/ask')) {
      if (l.askHandler) return json(route, l.askHandler(body ?? {}));
      return json(route, {
        say: 'No. 8:20 am tomorrow falls in Rahu Kaal. Begin nothing in it; it ends at 9:46 am.',
        context: {},
        tier: 'deterministic',
        card: {
          kind: 'timing',
          title: 'Monday, Dec 28 · Morning check',
          rows: [
            { label: 'Rahu Kaal', detail: 'Avoid all beginnings', timeText: '8:33 am – 9:45 am', shubh: false },
            { label: 'Char Choghadiya', detail: 'Clear for setting out', timeText: '1:21 pm – 2:34 pm', shubh: true },
          ],
        },
        why: [{ name: 'Rahu Kaal', detail: 'One-eighth of daytime ruled by Rahu; absolute restraint', source: 'B.V. Raman, Muhurta' }],
        rememberOffer: { act: 'work.sign_contract', actLabel: 'Sign an agreement', date: '2026-12-28', from: 801, to: 874, windowName: 'Char Choghadiya' },
        show: { view: 'aaj', date: '2026-12-28' },
      });
    }
    if (url.pathname.endsWith('/beginnings') && method === 'POST') {
      l.forYourDay = {
        items: [
          {
            act: body!.act,
            label: body!.actLabel,
            reason: 'You planned this',
            planned: { id: 'beg-1', from: body!.fromMin, to: body!.toMin, windowName: body!.windowName },
            windows: [{ name: body!.windowName, from: body!.fromMin, to: body!.toMin }],
            caution: 'Rahu Kaal 3:45 pm – 4:57 pm',
            clear: true,
          },
        ],
        askFocus: false,
        closedNote: null,
      };
      return json(route, { id: 'beg-1', saved: true }, 201);
    }
    if (url.pathname.includes('/beginnings/') && url.pathname.endsWith('/outcome') && method === 'PATCH') {
      l.pendingFollowUp = null;
      return json(route, { ok: true });
    }
    if (url.pathname.endsWith('/for-your-day/dismiss') && method === 'POST') {
      if (l.forYourDay) {
        l.forYourDay = { ...l.forYourDay, items: l.forYourDay.items.filter((i) => i.act !== body!.act) };
      }
      return route.fulfill({ status: 204 });
    }
    if (url.pathname.endsWith('/for-your-day/seed') && method === 'POST') {
      l.forYourDay = {
        items: [{ act: 'work.sign_contract', label: 'Sign an agreement', reason: 'You chose this focus', windows: [{ name: 'Abhijit Muhurta', from: 710, to: 728 }], caution: null, clear: true }],
        askFocus: false,
        closedNote: null,
      };
      return json(route, { forYourDay: l.forYourDay });
    }
    if (url.pathname.endsWith('/place')) {
      l.place = body!.place;
      return route.fulfill({ status: 204 });
    }
    if (url.endsWith('/picks') && method === 'POST') {
      const p = { scenario: body!.scenario, shown: true, answers: {} };
      l.picks.push(p);
      return json(route, { pick: p }, 201);
    }
    if (url.pathname.includes('/picks/')) {
      const id = decodeURIComponent(url.pathname.split('/picks/')[1]!);
      if (method === 'DELETE') {
        l.picks = l.picks.filter((p) => p.scenario !== id);
        return route.fulfill({ status: 204 });
      }
      const p = l.picks.find((x) => x.scenario === id)!;
      if (body?.shown !== undefined) p.shown = body.shown;
      if (body?.answers) p.answers = { ...p.answers, ...body.answers };
      return json(route, { pick: p });
    }
    if (url.pathname.endsWith('/range')) return json(route, range(l));
    return json(route, { error: 'not_found' }, 404);
  });
  await page.route('**/api/analytics/events', async (route) => {
    l.events.push(...((route.request().postDataJSON() as { events: LuckyStub['events'] }).events ?? []));
    return route.fulfill({ status: 204 });
  });
}

test('lucky times: place once, unified 5 tabs, Manage plans drawer, layers, question, why, hide, remove, events', async ({ page }) => {
  const s = newState();
  const l: LuckyStub = { place: null, picks: [], events: [] };
  await stubApi(page, s);
  await stubLucky(page, l);
  await signIn(page);
  await page.goto('/dashboard/lucky');

  await expect(page.getByRole('dialog', { name: 'Where are you?' })).toBeVisible();
  await page.getByRole('button', { name: 'San Jose' }).click();
  await expect(page.getByTestId('timing-rahu_kaal')).toBeVisible();
  await expect(page.getByTestId('almanac-band')).toBeVisible();
  await expect(page.getByTestId('location-pill')).toContainText(/San Jose/);
  await expect(page.getByRole('tablist', { name: 'Panchang' }).getByRole('tab')).toHaveCount(5);

  await page.getByTestId('manage-plans-btn').click();
  const drawer = page.getByRole('dialog', { name: 'Manage plans' });
  await expect(drawer).toContainText('What are you planning?');

  await drawer.getByRole('button', { name: /Add a plan/ }).click();
  await expect(drawer.getByRole('menuitem')).toHaveCount(3);
  await drawer.getByRole('menuitem', { name: 'Sign a contract' }).click();
  await expect(drawer.getByTestId('today-work.sign_contract')).toBeVisible();

  await drawer.getByRole('button', { name: /^\+ Add$/ }).click();
  await drawer.getByRole('menuitem', { name: 'A hard talk with the boss' }).click();
  await expect(drawer.getByTestId('ask-card')).toContainText('Who is it with?');
  await drawer.getByRole('button', { name: 'My boss' }).click();
  await expect(drawer.getByTestId('ask-card')).toHaveCount(0);

  await drawer.getByRole('tab', { name: 'Calendar' }).click();
  await expect(drawer.getByRole('tab', { name: 'This week' })).toBeVisible();
  await expect(drawer.getByRole('button', { name: /^Sign a contract \d/ }).first()).toBeVisible();
  await expect(drawer.getByRole('button', { name: /^A hard talk with the boss \d/ }).first()).toBeVisible();

  await drawer.getByRole('button', { name: /^Sign a contract \d/ }).first().click();
  await expect(page.getByTestId('why-sheet')).toContainText(/Abhijit muhurta/i);
  await page.keyboard.press('Escape');

  await drawer.getByRole('button', { name: 'Sign a contract', pressed: true }).click();
  await expect(drawer.getByRole('button', { name: /^Sign a contract \d/ })).toHaveCount(0);
  await drawer.getByRole('button', { name: 'Remove A hard talk with the boss' }).click();
  await expect(drawer.getByRole('button', { name: 'A hard talk with the boss', pressed: true })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Where are you?' })).toHaveCount(0);
  await page.getByTestId('manage-plans-btn').click();
  await expect(page.getByRole('dialog', { name: 'Manage plans' }).getByRole('button', { name: 'Sign a contract', exact: true })).toBeVisible();

  // no place text inside the main board cards, and no horizontal scroll
  await expect(page.getByTestId('hindu-date')).not.toContainText('San Jose');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await expect.poll(() => l.events.map((e) => e.event), { timeout: 15_000 }).toEqual(expect.arrayContaining(['place_set', 'scenario_add', 'scenario_answer', 'view_select', 'why_open', 'scenario_layer_toggle', 'scenario_remove']));
});

test('interactive flows: Follow-up -> For Your Day -> AnswerSheet Remember this & Quota -> Uncertain birth time', async ({ page }) => {
  const s = newState();
  const askConfirmFlags: Array<boolean | undefined> = [];
  const l: LuckyStub = {
    place: 'sanjose',
    picks: [],
    events: [],
    pendingFollowUp: {
      id: 'beg-prev',
      act: 'work.sign_contract',
      actLabel: 'Sign an agreement',
      date: '2026-12-26',
      windowName: 'Abhijit Muhurta',
      from: 710,
      to: 728,
      prompt: 'On Saturday you signed an agreement in Abhijit Muhurta. How did it go?',
    },
    forYourDay: { items: [], askFocus: true, closedNote: null },
    askHandler: (body) => {
      askConfirmFlags.push(body.confirmQuota);
      if (body.confirmQuota === false) {
        return {
          say: 'Comparing multiple acts uses one monthly question.',
          context: { act: 'work.sign_contract' },
          tier: 'policy',
          confirmQuotaRequired: true,
          quotaNotice: { uses: 0, remaining: 4, limit: 5, line: 'Uses 1 of your 5 questions this month' },
        };
      }
      return {
        say: 'Sign the lease on Sunday in Abhijit Muhurta.',
        context: { act: 'work.sign_contract', date: '2026-12-27' },
        tier: 'ai',
        quotaNotice: { uses: 1, remaining: 3, limit: 5, line: 'Uses 1 of your 5 questions this month (3 left)' },
        card: {
          kind: 'shortlist',
          title: 'Your two beginnings',
          rows: [
            { label: 'Lease · Sunday', timeText: '11:50 am – 12:08 pm', shubh: true },
            { label: 'Rahu Kaal, Sunday', timeText: '3:45 pm – 4:57 pm', shubh: false },
          ],
        },
        why: [{ name: 'Abhijit Muhurta', detail: 'The 8th of the 15 day muhurtas', source: 'Muhurta Chintamani, ch. 1' }],
        rememberOffer: { act: 'work.sign_contract', actLabel: 'Sign an agreement', date: '2026-12-27', from: 710, to: 728, windowName: 'Abhijit Muhurta' },
        show: { view: 'aaj', date: '2026-12-27' },
      };
    },
  };

  await stubApi(page, s);
  await stubLucky(page, l);
  await signIn(page);
  await page.goto('/dashboard/lucky');

  // Wireframe 8: inline follow-up -> answer Well
  await expect(page.getByTestId('follow-up-card')).toContainText('How did it go?');
  await page.getByTestId('follow-up-card').getByRole('button', { name: 'Well' }).click();
  await expect(page.getByTestId('follow-up-card')).toHaveCount(0);

  // Wireframe 11: empty-state week focus -> seed Work -> Not this dismiss
  await expect(page.getByTestId('for-your-day-focus')).toBeVisible();
  await page.getByTestId('for-your-day-focus').getByRole('button', { name: 'Work' }).click();
  await expect(page.getByTestId('for-your-day-work.sign_contract')).toContainText('You chose this focus');
  await page.getByRole('button', { name: 'Not this: Sign an agreement' }).click();
  await expect(page.getByTestId('for-your-day-work.sign_contract')).toHaveCount(0);

  // Wireframe 10: AskBar -> pre-tap quota confirm -> AnswerSheet card + Why? + Remember this -> ForYourDay refreshes
  await page.getByLabel('Ask the Panchang').fill('Lease and car this week?');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.getByTestId('quota-confirm-box')).toContainText('Uses 1 of your 5 questions this month');
  await page.getByRole('button', { name: 'Use 1 question' }).click();

  await expect(page.getByTestId('muhurta-card')).toContainText('Your two beginnings');
  expect(askConfirmFlags).toEqual([false, true]);
  await page.getByRole('button', { name: /Why\?/ }).click();
  await expect(page.getByTestId('ask-why-list')).toContainText('Muhurta Chintamani, ch. 1');

  await page.getByRole('button', { name: 'Remember this' }).click();
  await expect(page.getByTestId('remembered-badge')).toHaveText('Remembered for Aaj');
  await expect(page.getByTestId('for-your-day-work.sign_contract')).toContainText('You planned this');

  // Wireframe 9: uncertain birth time hides Lagna & explains cleanly in ForYouCard & BhavaView
  l.uncertainBirthTime = true;
  await page.reload();
  await expect(page.getByTestId('birth-certainty-notice')).toContainText('Your birth time is not certain');
  await page.getByRole('tab', { name: /Bhava/ }).click();
  await expect(page.getByTestId('bhava-uncertain')).toContainText('Lagna and twelve houses are not shown');
});

/** Every screen & responsive widths (375, 820, 1280), light and dark, for review: docs/screenshots/happy-hours-panchang/. */
for (const theme of ['light', 'dark'] as const) {
  test(`the Panchang screens across 375/820/1280 widths, ${theme}`, async ({ page }, info) => {
    await stubApi(page, newState());
    await stubLucky(page, {
      place: 'sanjose',
      picks: [],
      events: [],
      forYourDay: {
        items: [
          {
            act: 'work.sign_contract',
            label: 'Sign an agreement',
            reason: 'You planned this',
            windows: [{ name: 'Abhijit Muhurta', from: 710, to: 728 }],
            caution: 'Rahu Kaal 3:45 pm – 4:57 pm',
            clear: true,
          },
        ],
        askFocus: false,
        closedNote: null,
      },
    });
    await page.addInitScript((t) => localStorage.setItem('aiastra.theme', t), theme);
    await signIn(page);
    await page.goto('/dashboard/lucky');

    const dir = path.join(ROOT, 'docs/screenshots/happy-hours-panchang', info.project.name);
    fs.mkdirSync(dir, { recursive: true });

    const shots: Array<[string, RegExp]> = [['aaj', /Aaj/], ['panchang', /Panchang.*Five/], ['muhurta', /Muhurta/], ['masa', /Masa/], ['bhava', /Bhava/]];
    for (const [i, [name, tab]] of shots.entries()) {
      await page.getByRole('tab', { name: tab }).first().click();
      await page.waitForTimeout(400);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${name} (${theme})`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: path.join(dir, `0${i + 1}-${name}-${theme}.png`) });
    }

    await page.getByRole('tab', { name: /Aaj/ }).first().click();
    await page.getByLabel('Ask the Panchang').fill('May I sign at 8:20 tomorrow?');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await expect(page.getByTestId('ask-reply')).toContainText('Rahu Kaal');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(dir, `06-asked-${theme}.png`) });

    for (const width of [375, 820, 1280] as const) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `width ${width} (${theme})`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: path.join(dir, `07-w${width}-${theme}.png`) });
    }

    await page.getByTestId('location-pill').click();
    await page.screenshot({ path: path.join(dir, `08-place-${theme}.png`) });
  });
}
