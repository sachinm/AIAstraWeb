/** The personal Panchang (server docs/happy-hours/02). Every value and ruling is the server's; nothing is computed here. */
import { request } from './luckyApi';

declare module './luckyApi' {
  interface LuckySetup {
    quota?: { remaining: number | null; limit: number | null } | null;
  }
}

export type BirthTimeCertainty = 'exact' | 'approximate' | 'unknown';
export type BeginningOutcome = 'pending' | 'well' | 'not_as_hoped' | 'skipped' | 'opt_out';
export type WeekFocusTopic = 'work' | 'purchase' | 'journey' | 'study' | 'none';

export interface DashaSummary {
  lords: string[];
  line: string;
}

export interface Span {
  from: number;
  to: number;
}
export interface Limb {
  limb: 'tithi' | 'nakshatra' | 'yoga' | 'karana' | 'vara';
  name: string;
  gloss: string;
  facts: Array<[string, string]>;
  favours: string | null;
  forbids: string | null;
  source: string;
  from: number | null;
  to: number | null;
  then: string | null;
}
export interface Timing extends Span {
  key: string;
  name: string;
  how: string;
  shubh: boolean;
  held: string | null;
}
export interface Part extends Span {
  name: string;
  note: string;
  shubh: boolean | null;
  night: boolean;
}
export interface Favour extends Span {
  kind: 'abhijit' | 'amrit_kalam' | 'choghadiya';
  name: string;
}
export interface Ruling {
  verdict: 'begin' | 'after' | 'none';
  by: string | null;
  line: string;
  suits?: string | null;
  best: Favour | null;
}
export interface ForYou {
  rashi: string | null;
  lagna: string | null;
  surya: string | null;
  star: string | null;
  chandraBala: { house: number; line: string; good: boolean | null } | null;
  tara: { name: string; line: string; good: boolean | null } | null;
  houses: Array<{ from: 'Lagna' | 'Chandra' | 'Surya'; house: number; life: string }>;
  dasha?: DashaSummary | null;
  birthTimeCertainty?: BirthTimeCertainty;
  certaintyNote?: string | null;
}
export interface HinduDate {
  amanta: { number: number; name: string };
  purnimanta: { number: number; name: string };
  adhika: boolean;
  nija: boolean;
  paksha: string;
  lunar_day: number;
  vikram_samvat: number;
  shaka_samvat: number;
}
export interface PanchangDay {
  date: string;
  weekday: string;
  nowMin: number | null;
  sunrise: number;
  sunset: number;
  nextSunrise: number;
  moonrise: number | null;
  moonset: number | null;
  hinduDate: HinduDate | null;
  suryaRashi: string | null;
  chandraRashi: string | null;
  monthNote: string | null;
  dishaShool: string | null;
  limbs: Limb[];
  ruling: Ruling;
  begin: Favour[];
  timings: Timing[];
  choghadiya: Part[];
  horas: Part[];
  muhurtas: Part[];
  forYou: ForYou | null;
}
export interface MonthDay {
  date: string;
  weekday: string;
  tithi: string;
  paksha: string;
  star: string;
  month: string | null;
  mark: 'Amavasya' | 'Purnima' | 'Ekadashi' | null;
  abhijit: Span | null;
  rahuKaal: Span | null;
  ruling: Ruling;
  begin: Favour[];
  you: { chandra: number | null; good: boolean | null; tara: string | null; taraGood: boolean | null; lagna: number | null } | null;
}
export interface Graha {
  graha: string;
  house: number;
  life: string;
  rashi: string;
  retro: boolean;
}
export interface MonthPage {
  today: string;
  from: string;
  days: MonthDay[];
  missing: string[];
  slow: Graha[] | null;
  birthTimeCertainty?: BirthTimeCertainty;
  bhavaNote?: string | null;
}
export type MonthResult = MonthPage;

export interface ForYourDayItem {
  act: string;
  label: string;
  reason: string;
  planned?: { id: string; from: number; to: number; windowName: string };
  windows: Array<{ name: string; from: number; to: number }>;
  caution: string | null;
  clear: boolean;
}
export interface ForYourDayBlock {
  items: ForYourDayItem[];
  askFocus: boolean;
  closedNote: string | null;
}
export interface PendingFollowUp {
  id: string;
  act: string;
  actLabel: string;
  date: string;
  windowName: string;
  from: number;
  to: number;
  prompt: string;
}
export interface RememberOffer {
  act: string;
  actLabel: string;
  date: string;
  from: number;
  to: number;
  windowName: string;
}
export interface MuhurtaCardRow {
  label: string;
  detail?: string | null;
  date?: string | null;
  from?: number | null;
  to?: number | null;
  timeText: string;
  shubh: boolean | null;
}
export interface MuhurtaCard {
  kind: 'timing' | 'limb' | 'day' | 'shortlist';
  title: string;
  subtitle?: string | null;
  rows: MuhurtaCardRow[];
}
export interface WhyRuleItem {
  name: string;
  detail: string;
  source: string;
}
export interface QuotaNotice {
  uses: 0 | 1;
  remaining: number | null;
  limit: number | null;
  line: string | null;
}
export type AskTier = 'policy' | 'deterministic' | 'ai';

export interface DayResponse {
  status?: 'ok';
  place: string;
  today: string;
  day: PanchangDay;
  forYourDay?: ForYourDayBlock;
  pendingFollowUp?: PendingFollowUp | null;
}

export type PanchangView = 'aaj' | 'panchang' | 'muhurta' | 'masa' | 'bhava';
export interface AskContext {
  act?: string | null;
  date?: string | null;
  time?: number | null;
}
export interface AskReply {
  say: string;
  ask?: { question: string; chips: string[] };
  show?: { view: PanchangView; date?: string };
  context: AskContext;
  handoff?: boolean;
  tier?: AskTier;
  card?: MuhurtaCard | null;
  why?: WhyRuleItem[];
  rememberOffer?: RememberOffer | null;
  quotaNotice?: QuotaNotice;
  confirmQuotaRequired?: boolean;
}

export const fetchDay = (date?: string) => request<DayResponse>('GET', `/api/lucky/day${date ? `?date=${date}` : ''}`);
export const fetchMonth = (from?: string) => request<MonthPage>('GET', `/api/lucky/month${from ? `?from=${from}` : ''}`);
export const askPanchang = (body: { text: string; date?: string; context?: AskContext; confirmQuota?: boolean }) =>
  request<AskReply>('POST', '/api/lucky/ask', body);

export const saveBeginning = (offer: RememberOffer) =>
  request<{ id: string; saved: true }>('POST', '/api/lucky/beginnings', {
    act: offer.act,
    actLabel: offer.actLabel,
    date: offer.date,
    fromMin: offer.from,
    toMin: offer.to,
    windowName: offer.windowName,
  });

export const submitOutcome = (id: string, outcome: Exclude<BeginningOutcome, 'pending'>) =>
  request<{ ok: true }>('PATCH', `/api/lucky/beginnings/${encodeURIComponent(id)}/outcome`, { outcome });

export const dismissForYourDay = (act: string) =>
  request<void>('POST', '/api/lucky/for-your-day/dismiss', { act });

export const seedForYourDay = (topic: WeekFocusTopic) =>
  request<{ forYourDay: ForYourDayBlock }>('POST', '/api/lucky/for-your-day/seed', { topic });

export const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
