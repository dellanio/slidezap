/**
 * Which presentation each file was sent to, kept in the browser, so that choosing the same PDF
 * again carries an interrupted upload on. Only hashes and ids: nothing from the file.
 */
export type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const UPLOADS_KEY = 'slidezap.uploads';
const LIMIT = 20;

function read(store: Store): [fingerprint: string, deckId: string][] {
  try {
    const value: unknown = JSON.parse(store.getItem(UPLOADS_KEY) ?? '[]');
    if (!Array.isArray(value)) return [];
    return value.filter(
      (entry): entry is [string, string] =>
        Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string',
    );
  } catch {
    return [];
  }
}

function write(store: Store, entries: [string, string][]): void {
  try {
    store.setItem(UPLOADS_KEY, JSON.stringify(entries.slice(-LIMIT)));
  } catch {
    // Without storage an interrupted upload sends everything again.
  }
}

export function rememberUpload(store: Store, fingerprint: string, deckId: string): void {
  const others = read(store).filter(([known, deck]) => known !== fingerprint && deck !== deckId);
  write(store, [...others, [fingerprint, deckId]]);
}

export function forgetDeck(store: Store, deckId: string): void {
  write(
    store,
    read(store).filter(([, deck]) => deck !== deckId),
  );
}

export function deckOfFile(store: Store, fingerprint: string): string | null {
  return read(store).find(([known]) => known === fingerprint)?.[1] ?? null;
}

/** `unknown`: this browser does not know which file the presentation was made from. */
export function matchFile(
  store: Store,
  fingerprint: string,
  deckId: string,
): 'same' | 'different' | 'unknown' {
  const entry = read(store).find(([, deck]) => deck === deckId);
  if (!entry) return 'unknown';
  return entry[0] === fingerprint ? 'same' : 'different';
}

/** `localStorage`, or nothing when the browser blocks it. */
export function browserStore(): Store {
  try {
    return localStorage;
  } catch {
    return { getItem: () => null, setItem: () => {} };
  }
}
