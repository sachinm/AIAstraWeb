/**
 * The ask bar, fixed under every Happy Hours screen (server docs/happy-hours/02 Stage 2). Tap once and speak: it sends
 * itself when you stop, answers aloud, opens the right screen, and listens again if it asked you something.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Mic, Send, Square, Volume2, VolumeX, X } from 'lucide-react';
import { askPanchang, type AskContext, type AskReply } from '../../lib/panchangApi';
import { track } from '../../lib/events';
import { useSpeechRecognition } from '../chat-interface/useSpeechRecognition';
import { useSpeaker } from './useSpeaker';

const SUGGEST = ['When is Rahu Kaal?', 'Is now a good time?', 'Best day this week to begin', 'How is today for my Rashi?'];
const round = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors';

export default function AskBar({ date, onShow, onChat }: { date?: string; onShow: (s: NonNullable<AskReply['show']>) => void; onChat: () => void }) {
  const [text, setText] = useState('');
  const [reply, setReply] = useState<(AskReply & { q: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const context = useRef<AskContext>({});
  const heard = useRef('');
  const wasListening = useRef(false);
  const speaker = useSpeaker();
  // said until the microphone has been used once
  const [told, setTold] = useState(() => localStorage.getItem('happy.mic') === '1');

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
    mic.startListening();
  }, [mic, speaker]);

  const send = useCallback(
    async (raw: string, spoken: boolean) => {
      const q = raw.trim();
      if (!q || busy) return;
      setBusy(true);
      setError(null);
      setText('');
      heard.current = '';
      track('ask_send', 'lucky', spoken ? 'voice' : 'text');
      try {
        const r = await askPanchang({ text: q, date, context: context.current });
        context.current = r.context;
        setReply({ ...r, q });
        if (spoken) setTold(true);
        if (r.show) onShow(r.show);
        // aloud only for someone who is talking to it; a question back opens the microphone again
        if (spoken && speaker.on) speaker.speak(r.say, r.ask ? listen : undefined);
      } catch {
        setError('That did not go through. Please ask again.');
      } finally {
        setBusy(false);
      }
    },
    [busy, date, listen, onShow, speaker],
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
  const chips = reply?.ask?.chips ?? (reply ? [] : SUGGEST);

  return (
    <div className="sticky bottom-0 z-30 border-t border-white/10 bg-[#0b0a1f]/95 px-4 py-2 backdrop-blur-md sm:px-6 lg:px-10" data-testid="ask-bar">
      <div className="mx-auto max-w-4xl">
        {reply && (
          <div className="mb-3 flex items-start gap-3" role="status" data-testid="ask-reply">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-white/60">{reply.q}</p>
              <p className="max-h-32 overflow-y-auto leading-relaxed">{reply.say}</p>
              {reply.handoff && (
                <button type="button" onClick={onChat} className="mt-1 min-h-[44px] text-sm font-medium text-amber-300 underline underline-offset-4">
                  Open the full reading
                </button>
              )}
            </div>
            <button type="button" aria-label="Close the answer" onClick={() => { speaker.stop(); setReply(null); }} className={`${round} border-transparent text-white/60`}>
              <X size={18} aria-hidden />
            </button>
          </div>
        )}
        {error && <p role="alert" className="mb-2 text-sm text-red-300">{error}</p>}
        {mic.permissionDenied && <p role="alert" className="mb-2 text-sm text-amber-200">The microphone is blocked in your browser settings. You can type instead.</p>}
        {chips.length > 0 && (
          <div className="mb-2 flex gap-2 overflow-x-auto pb-1">
            {chips.map((c) => (
              <button key={c} type="button" disabled={busy} onClick={() => void send(c, false)} className="min-h-[44px] shrink-0 rounded-full border border-white/10 bg-white/5 px-4 text-sm">
                {c}
              </button>
            ))}
          </div>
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
              <button type="button" aria-label={mic.isListening ? 'Stop listening' : 'Speak your question'} aria-pressed={mic.isListening} disabled={busy} onClick={() => (mic.isListening ? mic.stopListening() : listen())} className={`${round} ${mic.isListening ? 'border-red-500 bg-red-500 text-white' : 'border-amber-400 bg-amber-500 text-black'}`}>
                {mic.isListening ? <Square size={16} aria-hidden /> : <Mic size={20} aria-hidden />}
              </button>
            )
          )}
          {speaker.supported && mic.isSupported && (
            <button type="button" aria-label={speaker.on ? 'Turn the voice off' : 'Turn the voice on'} aria-pressed={speaker.on} onClick={speaker.toggle} className={`${round} border-white/10 text-white/70`}>
              {speaker.on ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}
            </button>
          )}
        </form>
        {mic.isSupported && !reply && !told && <p className="mt-2 text-xs text-white/50">Your browser turns speech into text and may send the audio to its maker to do so. We receive only the words.</p>}
      </div>
    </div>
  );
}
