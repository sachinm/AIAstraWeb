/**
 * Where a signed-in person lands (the You board), with General Reading popped up over it (Sachin, 2026-12-26): closing it
 * leaves them on the dashboards. Opening the You board costs nothing by itself: the server makes the first reading only
 * once five cards are chosen.
 */
export const SIGNED_IN_HOME = '/dashboard/you';

/** set once the pop-up has opened in this browser tab, so moving around the app does not bring it back */
const SHOWN = 'aiastra.generalReading.shown';

/** True when General Reading should open by itself: a signed-in board page, not yet shown since this tab or sign-in. */
export function generalReadingDue(pathname: string): boolean {
  if (!pathname.startsWith('/dashboard') || pathname.replace(/\/+$/, '').endsWith('/chat')) return false;
  try {
    return window.sessionStorage.getItem(SHOWN) !== '1';
  } catch {
    return false;
  }
}

export function markGeneralReadingShown(): void {
  try {
    window.sessionStorage.setItem(SHOWN, '1');
  } catch {
    /* storage blocked: it may open again */
  }
}

/** A new sign-in: General Reading opens again on the next board page. */
export function resetGeneralReading(): void {
  try {
    window.sessionStorage.removeItem(SHOWN);
  } catch {
    /* storage blocked */
  }
}
