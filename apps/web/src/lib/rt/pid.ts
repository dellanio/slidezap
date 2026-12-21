/** Kept for this visit when the browser blocks storage. */
const memory = new Map<string, string>();
const VALID = /^[0-9a-f]{32}$/;

function random128(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The anonymous id of this device in one room: 128 random bits, never shared between rooms. */
export function participantId(code: string): string {
  const known = memory.get(code);
  if (known) return known;

  const key = `slidezap.pid.${code}`;
  let id: string | null = null;
  try {
    id = localStorage.getItem(key);
  } catch {
    // Storage can be blocked; the id then lasts as long as the page.
  }
  if (id === null || !VALID.test(id)) {
    id = random128();
    try {
      localStorage.setItem(key, id);
    } catch {
      // Same as above.
    }
  }
  memory.set(code, id);
  return id;
}
