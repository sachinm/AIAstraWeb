/**
 * General Reading lives at /dashboard/chat so the app header and footer stay anchored at the top and bottom of the
 * viewport on mobile and desktop, letting the person switch to any board or menu at any time.
 */
import { createContext, useCallback, useContext, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { User } from '../App';
import { track } from '../lib/events';

const Ctx = createContext<{ open: () => void } | null>(null);

/** Opens General Reading; outside the provider (tests, public pages) it is a no-op. */
export function useGeneralReading(): () => void {
  return useContext(Ctx)?.open ?? (() => undefined);
}

/** Opens General Reading, or null outside the provider (the signed-in header on public pages such as /pricing). */
export function useGeneralReadingIfAvailable(): (() => void) | null {
  return useContext(Ctx)?.open ?? null;
}

export function GeneralReadingProvider({ user: _user, children }: { user: User; children: ReactNode }) {
  const navigate = useNavigate();
  const open = useCallback(() => {
    track('board_open', 'header', 'general_reading');
    navigate('/dashboard/chat');
  }, [navigate]);
  return <Ctx.Provider value={{ open }}>{children}</Ctx.Provider>;
}
