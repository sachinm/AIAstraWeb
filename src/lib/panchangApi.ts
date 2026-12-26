/** The personal Panchang (server docs/happy-hours/02). Every value and ruling is the server's; nothing is computed here. */
import { request } from './luckyApi';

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
  best: Favour | null;
}
export interface ForYou {
  rashi: string;
  lagna: string;
  surya: string | null;
  star: string;
  chandraBala: { house: number; line: string; good: boolean | null };
  tara: { name: string; line: string; good: boolean | null };
  houses: Array<{ from: 'Lagna' | 'Chandra' | 'Surya'; house: number; life: string }>;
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
  you: { chandra: number; good: boolean | null; tara: string; taraGood: boolean | null; lagna: number } | null;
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
}

export const fetchDay = (date?: string) => request<{ place: string; today: string; day: PanchangDay }>('GET', `/api/lucky/day${date ? `?date=${date}` : ''}`);
export const fetchMonth = (from?: string) => request<MonthPage>('GET', `/api/lucky/month${from ? `?from=${from}` : ''}`);
export const askPanchang = (body: { text: string; date?: string; context?: AskContext }) => request<AskReply>('POST', '/api/lucky/ask', body);

export const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
