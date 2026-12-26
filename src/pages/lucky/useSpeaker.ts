/** Says a reply aloud in the browser's own voice. No audio is sent anywhere by this code. */
import { useCallback, useEffect, useRef, useState } from 'react';

const KEY = 'happy.voice';

export function useSpeaker() {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  const [on, setOn] = useState(() => localStorage.getItem(KEY) !== 'off');
  const [speaking, setSpeaking] = useState(false);
  const turn = useRef(0);

  const stop = useCallback(() => {
    turn.current += 1;
    if (supported) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, [supported]);

  /** `then` runs only when this reply was heard to its end */
  const speak = useCallback(
    (text: string, then?: () => void) => {
      if (!supported) return;
      stop();
      const mine = turn.current;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-IN';
      u.rate = 0.95;
      const voices = window.speechSynthesis.getVoices();
      u.voice = voices.find((v) => v.lang === 'en-IN') ?? voices.find((v) => v.lang.startsWith('en')) ?? null;
      const end = (heard: boolean) => () => {
        if (turn.current !== mine) return;
        setSpeaking(false);
        if (heard) then?.();
      };
      u.onend = end(true);
      u.onerror = end(false);
      setSpeaking(true);
      window.speechSynthesis.speak(u);
    },
    [supported, stop],
  );

  const toggle = useCallback(() => {
    setOn((v) => {
      localStorage.setItem(KEY, v ? 'off' : 'on');
      return !v;
    });
    stop();
  }, [stop]);

  useEffect(() => stop, [stop]);
  return { supported, on, toggle, speaking, speak, stop };
}
