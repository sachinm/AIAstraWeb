import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/apiHeaders', () => ({ buildApiHeaders: vi.fn(async () => ({ 'Content-Type': 'application/json' })) }));
vi.mock('../lib/graphql', () => ({ runGraphQL: vi.fn(), getUserId: vi.fn() }));

import { answerClarify, confirmClarifyStream, reviewClarifyQuestion, sendChatMessageStream } from './UserData';
import { QuotaExhaustedError } from '../lib/billing';

describe('answerClarify', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    localStorage.setItem('token', 'test-token');
    fetchMock.mockReset().mockResolvedValue({ ok: true, status: 200, json: async () => ({ type: 'propose', runId: 'r1', exactQuery: 'I will read: …', assumed: null }) });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('sends the browser timezone with the location answer', async () => {
    await answerClarify('r1', 'Toronto, Canada', false, { tz: 'America/Toronto' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toMatch(/\/api\/chat\/answer$/);
    expect(JSON.parse(init.body)).toEqual({ runId: 'r1', value: 'Toronto, Canada', viaChip: false, tz: 'America/Toronto' });
  });

  it('other answers carry no timezone', async () => {
    await answerClarify('r1', 'elder_brother', true);
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ runId: 'r1', value: 'elder_brother', viaChip: true });
  });
});

describe('reviewClarifyQuestion & clarifyContext / skip wiring', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    localStorage.setItem('token', 'test-token');
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('calls POST /api/chat/clarify-review and returns suggest payload', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        action: 'suggest',
        runId: 'rev-1',
        suggestion: 'Pick a timeframe.',
        chips: [{ label: 'Past 2 years', append: 'past 2 years', slot: 'horizon', value: 'past_2y' }],
      }),
    });
    const res = await reviewClarifyQuestion('What does my future look like?');
    expect(String(fetchMock.mock.calls[0]![0])).toMatch(/\/api\/chat\/clarify-review$/);
    expect(res).toMatchObject({ action: 'suggest', runId: 'rev-1' });
  });

  it('throws QuotaExhaustedError on 402 and fails open to proceed on 500 or network error', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 402,
      json: async () => ({ error: 'quota_exhausted', usage: { used: 5, limit: 5, remaining: 0 } }),
    });
    await expect(reviewClarifyQuestion('Hello')).rejects.toBeInstanceOf(QuotaExhaustedError);

    fetchMock.mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) });
    expect(await reviewClarifyQuestion('Hello')).toMatchObject({ action: 'proceed' });

    fetchMock.mockRejectedValueOnce(new Error('Network down'));
    expect(await reviewClarifyQuestion('Hello')).toMatchObject({ action: 'proceed' });
  });

  it('forwards clarifyContext on sendChatMessageStream and skip on confirmClarifyStream', async () => {
    const encoder = new TextEncoder();
    const makeStream = () =>
      new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode('data: {"type":"done","chatId":"c1","answer":"ok"}\n\n'));
          controller.close();
        },
      });
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, body: makeStream() });
    await sendChatMessageStream('My question', 'c1', () => {}, {
      clarify: false,
      clarifyContext: { runId: 'r1', dismissed: true, originalQuestion: 'My question' },
    });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({
      question: 'My question',
      clarifyContext: { runId: 'r1', dismissed: true, originalQuestion: 'My question' },
    });

    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, body: makeStream() });
    await confirmClarifyStream('r2', 'c1', () => {}, { skip: true });
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toMatchObject({
      runId: 'r2',
      skip: true,
    });
  });
});
