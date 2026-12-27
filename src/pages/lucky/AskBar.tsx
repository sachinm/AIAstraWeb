/**
 * The ask bar, fixed under every Happy Hours screen (server docs/happy-hours/02 Stage 2). Tap once and speak: it sends
 * itself when you stop, answers aloud, opens the right screen, and listens again if it asked you something.
 */
import { useCallback, useEffect, useRef, useState, type FocusEvent, type FormEvent } from 'react';
import { Info, Mic, Send, Square, Volume2, VolumeX } from 'lucide-react';
import { LuckyApiError } from '../../lib/luckyApi';
import { askPanchang, type AskContext, type AskReply } from '../../lib/panchangApi';
import { track } from '../../lib/events';
import { useSpeechRecognition } from '../chat-interface/useSpeechRecognition';
import AnswerSheet, { type AnswerSheetReply } from './AnswerSheet';
import { useSpeaker } from './useSpeaker';

const SUGGEST = ['When is Rahu Kaal?', 'Is now a good time?', 'Best day this week to begin', 'How is today for my Rashi?'];
const ASK_TIMEOUT_MS = 10_000;
const round = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors';

export interface AskBarProps {
  date?: string;
  onShow: (s: NonNullable<AskReply['show']>) => void;
  onChat: () => void;
  quota?: { remaining: number | null; limit: number | null } | null;
}

export default function AskBar({ date, onShow, onChat, quota }: AskBarProps) {
  const [text, setText] = useState('');
  const [reply, setReply] = useState<AnswerSheetReply | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [micConfirmOpen, setMicConfirmOpen] = useState(false);
  const [micInfoOpen, setMicInfoOpen] = useState(false);
  const [told, setTold] = useState(() => localStorage.getItem('happy.mic') === '1');

  const containerRef = useRef<HTMLDivElement>(null);
  const context = useRef<AskContext>({});
  const heard = useRef('');
  const wasListening = useRef(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestSeq = useRef(0);
  const speaker = useSpeaker();

  const clearAskTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  useEffect(() => () => clearAskTimer(), [clearAskTimer]);

  const onTranscript = useCallback((t: string) => {
    heard.current = t;
    setText(t);
  }, []);
  const mic = useSpeechRecognition({ onTranscript, lang: 'en-IN' });

  const listen = useCallback(() => {
    speaker.stop();
    heard.current = '';
    setText('');
    setError(null);
    localStorage.setItem('happy.mic', '1');
    setTold(true);
    setMicConfirmOpen(false);
    mic.startListening();
  }, [mic, speaker]);

  const handleMicTap = () => {
    if (mic.isListening) {
      mic.stopListening();
      return;
    }
    if (!told) {
      setMicConfirmOpen(true);
      return;
    }
    listen();
  };

  const send = useCallback(
    async (raw: string, spoken: boolean, confirmQuota?: boolean) => {
      const q = raw.trim();
      if (!q || busy) return;
      const seq = ++requestSeq.current;
      let timedOut = false;

      clearAskTimer();
      setBusy(true);
      setReply(null);
      setError(null);
      setText('');
      heard.current = '';
      track('ask_send', 'lucky', spoken ? 'voice' : 'text');

      timeoutRef.current = setTimeout(() => {
        if (requestSeq.current !== seq) return;
        timedOut = true;
        setBusy(false);
        setReply({
          q,
          say: 'The Panchang reply took longer than 10 seconds. Check Daily Timings on Aaj for Rahu Kaal and Abhijit Muhurta, or ask again.',
          context: context.current,
          tier: 'deterministic',
          timedOut: true,
        });
      }, ASK_TIMEOUT_MS);

      try {
        const body = { text: q, date, context: context.current, confirmQuota: Boolean(confirmQuota) };
        const r = await askPanchang(body);
        if (timedOut || requestSeq.current !== seq) return;
        clearAskTimer();
        context.current = r.context;
        const flaggedTimeout = Boolean((r as AskReply & { timedOut?: boolean; fallback?: boolean }).timedOut || (r as AskReply & { fallback?: boolean }).fallback);
        setReply({ ...r, q, timedOut: flaggedTimeout });
        if (spoken) setTold(true);
        if (r.show) onShow(r.show);
        // aloud only for someone who is talking to it; a question back opens the microphone again
        if (spoken && speaker.on) speaker.speak(r.say, r.ask ? listen : undefined);
      } catch (err) {
        if (timedOut || requestSeq.current !== seq) return;
        clearAskTimer();
        if (err instanceof LuckyApiError && (err.status === 402 || err.code === 'quota_exhausted')) {
          setError('You have reached your monthly question limit. Simple Panchang lookups remain available.');
        } else {
          setError('That did not go through. Please ask again.');
        }
      } finally {
        if (!timedOut && requestSeq.current === seq) {
          clearAskTimer();
          setBusy(false);
        }
      }
    },
    [busy, clearAskTimer, date, listen, onShow, speaker],
  );

  // the microphone closes itself after a pause: what was heard is the question
  useEffect(() => {
    if (wasListening.current && !mic.isListening && heard.current) void send(heard.current, true);
    wasListening.current = mic.isListening;
  }, [mic.isListening, send]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send(text, false);
  };

  const handleBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (containerRef.current && e.relatedTarget instanceof Node && containerRef.current.contains(e.relatedTarget)) return;
    setFocused(false);
  };

  const chips = reply?.ask?.chips ?? (!reply && !busy && focused ? SUGGEST : []);
  const quotaLine =
    quota && quota.limit !== null && quota.remaining !== null
      ? `${quota.remaining} of ${quota.limit} monthly questions left`
      : null;

  return (
    <div
      ref={containerRef}
      onFocus={() => setFocused(true)}
      onBlur={handleBlur}
      className="sticky bottom-0 z-30 border-t border-white/10 glass-bar px-4 py-2 backdrop-blur-md sm:px-6 lg:px-10"
      data-testid="ask-bar"
    >
      <div className="mx-auto max-w-4xl">
        <AnswerSheet
          asking={busy}
          reply={reply}
          onClose={() => {
            clearAskTimer();
            requestSeq.current += 1;
            speaker.stop();
            setBusy(false);
            setReply(null);
          }}
          onShow={onShow}
          onChat={onChat}
          onConfirmQuota={() => {
            if (reply) void send(reply.q, false, true);
          }}
        />

        {error && (
          <p role="alert" className="mb-2 text-sm text-red-300">
            {error}
          </p>
        )}

        {mic.permissionDenied && (
          <p role="alert" className="mb-2 text-sm text-amber-200">
            The microphone is blocked in your browser settings. You can type instead.
          </p>
        )}

        {mic.isSupported && micConfirmOpen && (
          <div className="mb-2 rounded-xl border border-white/15 bg-white/5 p-3 text-sm" data-testid="mic-privacy-confirm">
            <p className="text-white/80">
              Your browser turns speech into text and may send the audio to its maker to do so. We receive only the words.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={listen}
                className="min-h-[44px] rounded-full bg-amber-500 px-4 text-sm font-semibold text-black"
              >
                Continue with mic
              </button>
              <button
                type="button"
                onClick={() => setMicConfirmOpen(false)}
                className="min-h-[44px] rounded-full border border-white/15 px-4 text-sm text-white/80"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {mic.isSupported && micInfoOpen && !micConfirmOpen && (
          <p className="mb-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/70" data-testid="mic-privacy-info">
            Your browser turns speech into text and may send the audio to its maker to do so. We receive only the words.
          </p>
        )}

        {chips.length > 0 && (
          <div className="mb-2 flex gap-2 overflow-x-auto pb-1">
            {chips.map((c) => (
              <button
                key={c}
                type="button"
                disabled={busy}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void send(c, false)}
                className="min-h-[44px] shrink-0 rounded-full border border-white/10 bg-white/5 px-4 text-sm text-white/90 hover:bg-white/10"
              >
                {c}
              </button>
            ))}
          </div>
        )}

        {focused && quotaLine && !reply && (
          <p className="mb-1.5 text-xs text-white/60" data-testid="ask-quota-status">
            {quotaLine}
          </p>
        )}

        <form onSubmit={submit} className="flex items-center gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={300}
            aria-label="Ask the Panchang"
            placeholder={mic.isListening ? 'Listening…' : busy ? 'Consulting the Panchang…' : 'Ask: may I sign at 3 pm?'}
            className="h-12 min-w-0 flex-1 rounded-full border border-white/20 bg-white/5 px-5 text-base text-white placeholder:text-gray-500 focus:border-amber-400 focus:outline-none"
          />
          {text.trim() && !mic.isListening ? (
            <button type="submit" aria-label="Ask" disabled={busy} className={`${round} border-amber-400 bg-amber-500 text-black`}>
              <Send size={18} aria-hidden />
            </button>
          ) : (
            mic.isSupported && (
              <button
                type="button"
                aria-label={mic.isListening ? 'Stop listening' : 'Speak your question'}
                aria-pressed={mic.isListening}
                disabled={busy}
                onClick={handleMicTap}
                className={`${round} ${mic.isListening ? 'border-red-500 bg-red-500 text-white' : 'border-amber-400 bg-amber-500 text-black'}`}
              >
                {mic.isListening ? <Square size={16} aria-hidden /> : <Mic size={20} aria-hidden />}
              </button>
            )
          )}
          {mic.isSupported && (
            <button
              type="button"
              aria-label="Voice privacy information"
              aria-expanded={micInfoOpen}
              onClick={() => setMicInfoOpen((v) => !v)}
              className={`${round} border-white/10 text-white/70 hover:bg-white/5`}
            >
              <Info size={18} aria-hidden />
            </button>
          )}
          {speaker.supported && mic.isSupported && (
            <button
              type="button"
              aria-label={speaker.on ? 'Turn the voice off' : 'Turn the voice on'}
              aria-pressed={speaker.on}
              onClick={speaker.toggle}
              className={`${round} border-white/10 text-white/70 hover:bg-white/5`}
            >
              {speaker.on ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
