/**
 * Where a signed-in person lands: General Reading (/dashboard/chat).
 */
export const SIGNED_IN_HOME = '/dashboard/chat';

/** set once the pop-up has opened in this browser tab, so moving around the app does not bring it back */
const SHOWN = 'aiastra.generalReading.shown';

/** General Reading is now the default route (/dashboard/chat) rather than an auto-opened modal. */
export function generalReadingDue(_pathname: string): boolean {
  return false;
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
