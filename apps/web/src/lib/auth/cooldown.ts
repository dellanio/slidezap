export const RESEND_SECONDS = 60;

/** Seconds still to wait before another e-mail may be asked for. */
export function secondsLeft(sentAt: number | null, now: number, wait = RESEND_SECONDS): number {
  if (sentAt === null || !Number.isFinite(sentAt)) return 0;
  return Math.min(wait, Math.max(0, Math.ceil((sentAt + wait * 1000 - now) / 1000)));
}

const KEY = 'slidezap.verificationSentAt';

/** Kept for the tab, so that reloading does not reset the wait. */
export function readSentAt(): number | null {
  try {
    const value = sessionStorage.getItem(KEY);
    return value === null ? null : Number(value);
  } catch {
    return null;
  }
}

export function storeSentAt(at: number): void {
  try {
    sessionStorage.setItem(KEY, String(at));
  } catch {
    // Without storage the wait only lasts while the page is open.
  }
}
