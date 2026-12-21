/*
 * Carries one notice from `/screen/:code` back to `/screen`: the room refused this browser.
 * It lives in memory only, so it does not survive a reload.
 */
let refusedCode: string | null = null;

export function refuse(code: string): void {
  refusedCode = code;
}

export function takeRefusal(code: string): boolean {
  const refused = refusedCode === code;
  refusedCode = null;
  return refused;
}
