/* Accounts of the Auth emulator and a direct look at the database, one fresh user per test. */
import { listDurableObjectIds, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import type {
  Deck,
  DeckResponse,
  ImageSize,
  RoomCreateResponse,
  SlideImage,
} from '@slidezap/protocol';
import { expect, vi } from 'vitest';
import { Firestore, type Write } from '../src/db/client.js';
import { invitePath } from '../src/db/invites.js';
import type { Data } from '../src/db/values.js';
import { sha256Hex } from '../src/lib/crypto.js';
import { call } from './helpers.js';

const project = env.FIREBASE_PROJECT_ID;
const auth = `http://${env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1`;
const documents = `projects/${project}/databases/(default)/documents`;
const firestore = `http://${env.FIRESTORE_EMULATOR_HOST}/v1/${documents}`;
const PASSWORD = 'correct-horse-battery';

export interface TestUser {
  uid: string;
  email: string;
  token: string;
}

async function authCall<T>(path: string, body: object, headers: HeadersInit = {}): Promise<T> {
  const response = await fetch(`${auth}/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  expect(response.status).toBe(200);
  return response.json<T>();
}

export interface UserOptions {
  email?: string;
  verified?: boolean;
  invited?: boolean;
  /** Creates the account document by visiting the panel. */
  visit?: boolean;
  name?: string;
}

function signIn(email: string): Promise<{ idToken: string }> {
  return authCall('accounts:signInWithPassword?key=demo-key', {
    email,
    password: PASSWORD,
    returnSecureToken: true,
  });
}

export async function newUser({
  email = `user-${crypto.randomUUID()}@example.com`,
  verified = true,
  invited = true,
  visit = true,
  name,
}: UserOptions = {}): Promise<TestUser> {
  const { localId } = await authCall<{ localId: string }>('accounts:signUp?key=demo-key', {
    email,
    password: PASSWORD,
    returnSecureToken: true,
  });
  if (verified || name) {
    await authCall(
      `projects/${project}/accounts:update`,
      { localId, emailVerified: verified, ...(name ? { displayName: name } : {}) },
      { authorization: 'Bearer owner' },
    );
  }
  const { idToken } = await signIn(email);
  const user = { uid: localId, email, token: idToken };
  if (invited) await invite(email);
  if (visit && invited) expect((await api(user, 'GET', '/api/me')).status).toBe(200);
  return user;
}

/** The same account with its e-mail no longer confirmed. */
export async function unconfirm(user: TestUser): Promise<TestUser> {
  await authCall(
    `projects/${project}/accounts:update`,
    { localId: user.uid, emailVerified: false },
    { authorization: 'Bearer owner' },
  );
  return { ...user, token: (await signIn(user.email)).idToken };
}

export function write(...writes: Write[]): Promise<void> {
  return new Firestore(env).commit(writes);
}

export async function read(path: string): Promise<Data | null> {
  const [doc] = await new Firestore(env).get([path]);
  return doc?.data ?? null;
}

export async function invite(email: string): Promise<string> {
  const path = await invitePath(email);
  await write({
    kind: 'set',
    path,
    data: { createdAt: new Date(), usedBy: null, usedAt: null },
  });
  return path;
}

export function api(
  user: TestUser | null,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const all = new Headers(headers);
  if (user) all.set('Authorization', `Bearer ${user.token}`);
  const raw = body instanceof ArrayBuffer || body instanceof Uint8Array;
  if (body !== undefined && !raw) all.set('Content-Type', 'application/json');
  return call(path, {
    method,
    headers: all,
    body: body === undefined ? undefined : raw ? (body as BodyInit) : JSON.stringify(body),
  });
}

/** A minimal WebP container, different for each label. */
export function webp(label: string, length = 0): Uint8Array<ArrayBuffer> {
  const tail = new TextEncoder().encode(label);
  const data = new Uint8Array(Math.max(12 + tail.length, length));
  data.set(new TextEncoder().encode('RIFF'), 0);
  data.set(new TextEncoder().encode('WEBP'), 8);
  data.set(tail, 12);
  return data;
}

export async function sendImage(
  user: TestUser | null,
  deckId: string,
  n: number | string,
  size: ImageSize | number,
  data: Uint8Array = webp(`${deckId}-${n}-${size}`),
  headers: Record<string, string> = {},
) {
  return api(user, 'PUT', `/api/decks/${deckId}/slides/${n}/${size}`, data, {
    'Content-Type': 'image/webp',
    'X-Content-SHA256': await sha256Hex(data),
    ...headers,
  });
}

export async function newDeck(user: TestUser, slideCount = 2, title = 'Demo talk'): Promise<Deck> {
  const response = await api(user, 'POST', '/api/decks', { title, slideCount });
  expect(response.status).toBe(201);
  return (await response.json<DeckResponse>()).deck;
}

export const slideList = (count: number): Omit<SlideImage, 'h1280' | 'h1920'>[] =>
  Array.from({ length: count }, (_, i) => ({ n: i + 1, title: `Slide ${i + 1}`, w: 16, h: 9 }));

export async function uploadAll(user: TestUser, deck: Deck): Promise<void> {
  for (let n = 1; n <= deck.slideCount; n += 1) {
    for (const size of [1280, 1920] as const) {
      expect((await sendImage(user, deck.id, n, size)).status).toBe(200);
    }
  }
}

export async function finish(user: TestUser, deck: Deck): Promise<Deck> {
  const response = await api(user, 'POST', `/api/decks/${deck.id}/finish`, {
    slides: slideList(deck.slideCount),
  });
  expect(response.status).toBe(200);
  return (await response.json<DeckResponse>()).deck;
}

export async function readyDeck(user: TestUser, slideCount = 2): Promise<Deck> {
  const deck = await newDeck(user, slideCount);
  await uploadAll(user, deck);
  return finish(user, deck);
}

export async function openApiRoom(user: TestUser, deckId: string): Promise<RoomCreateResponse> {
  const response = await api(user, 'POST', '/api/rooms', { deckId });
  expect(response.status).toBe(201);
  return response.json<RoomCreateResponse>();
}

export const roomOf = (code: string) => env.ROOM.get(env.ROOM.idFromName(code));
export const deckOf = (deckId: string) => env.DECK.get(env.DECK.idFromName(deckId));

interface RawDocument {
  name: string;
  fields?: unknown;
  updateTime: string;
}

/** Every document of the database, subcollections included, keyed by path. */
export async function dumpDatabase(): Promise<Map<string, RawDocument>> {
  const response = await fetch(`${firestore}:runQuery`, {
    method: 'POST',
    headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { from: [{ allDescendants: true }] } }),
  });
  expect(response.status).toBe(200);
  const results = await response.json<{ document?: RawDocument }[]>();
  return new Map(
    results.flatMap(({ document }) =>
      document ? [[document.name.slice(documents.length + 1), document] as const] : [],
    ),
  );
}

/** Empties the emulator's database, for tests that look at everything in it. */
export async function resetDatabase(): Promise<void> {
  const url = `http://${env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${project}`;
  const response = await fetch(`${url}/databases/(default)/documents`, { method: 'DELETE' });
  expect(response.status).toBe(200);
}

export const quota = () => env.QUOTA.get(env.QUOTA.idFromName('global'));

/** The decks the quota object is counting, with their sizes. */
export function quotaDecks(): Promise<Record<string, number>> {
  return runInDurableObject(quota(), (_quota, state) => {
    const exists = state.storage.sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'storage'");
    if (!exists.toArray().length) return {};
    const rows = state.storage.sql.exec<{ deck_id: string; bytes: number }>(
      'SELECT deck_id, bytes FROM storage',
    );
    return Object.fromEntries(rows.toArray().map((row) => [row.deck_id, row.bytes]));
  });
}

/** Every Durable Object that has ever stored something. */
export async function storedObjects(): Promise<string[]> {
  // Only the ids are asked for, so the classes behind the namespaces do not matter.
  const namespaces: DurableObjectNamespace[] = [env.ROOM, env.DECK, env.QUOTA];
  const spaces = await Promise.all(namespaces.map((space) => listDurableObjectIds(space)));
  return spaces.flatMap((ids) => ids.map(String)).sort();
}

/** The stored state of a room, to see that nothing touched it. */
export function roomTables(code: string) {
  return runInDurableObject(roomOf(code), (_room, state) =>
    JSON.stringify(
      [
        'SELECT * FROM room',
        'SELECT * FROM deck',
        'SELECT * FROM tokens',
        'SELECT * FROM pairing',
        'SELECT * FROM timers',
      ].map((query) => state.storage.sql.exec(query).toArray()),
    ),
  );
}

/** Makes every call to Firestore fail, from the Worker and from the objects. */
export function breakFirestore() {
  const real = globalThis.fetch;
  return vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    return url.includes(env.FIRESTORE_EMULATOR_HOST as string)
      ? Promise.reject(new TypeError('Firestore is down'))
      : real(input, init);
  });
}
