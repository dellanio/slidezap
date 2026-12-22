import { exportPKCS8, generateKeyPair, jwtVerify } from 'jose';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { backoff, clearTokenCache, Firestore, TOKEN_URL } from '../src/db/client.js';
import { brasiliaDay } from '../src/db/users.js';
import { decodeFields, encodeFields } from '../src/db/values.js';
import type { Env } from '../src/env.js';
import { codeOfRoomId, randomId, roomIdFor, roomIdForLog } from '../src/lib/ids.js';
import { productionEnv } from './helpers.js';

let env: Env;
let publicKey: CryptoKey;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256', { extractable: true });
  publicKey = pair.publicKey;
  env = {
    ...productionEnv(),
    FIREBASE_SERVICE_ACCOUNT: JSON.stringify({
      client_email: 'worker@example.com',
      private_key: await exportPKCS8(pair.privateKey),
    }),
  };
});

afterEach(() => {
  clearTokenCache();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

interface Sent {
  url: string;
  init: RequestInit;
}

function google(firestore: () => Response = () => Response.json([])) {
  const sent: Sent[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    sent.push({ url: String(input), init: init ?? {} });
    if (String(input) === TOKEN_URL) return Response.json({ access_token: 'access-1' });
    return firestore();
  });
  return {
    sent,
    tokens: () => sent.filter(({ url }) => url === TOKEN_URL),
    calls: () => sent.filter(({ url }) => url !== TOKEN_URL),
  };
}

describe('Firestore on a real project', () => {
  it('signs in as the service account and keeps the token for 50 minutes', async () => {
    const server = google();
    const db = new Firestore(env);
    await db.get(['users/a']);
    await db.get(['users/a']);
    expect(server.tokens()).toHaveLength(1);

    const form = new URLSearchParams(server.tokens()[0]?.init.body as string);
    const { payload } = await jwtVerify(form.get('assertion') as string, publicKey, {
      audience: TOKEN_URL,
      issuer: 'worker@example.com',
    });
    expect(payload['scope']).toBe('https://www.googleapis.com/auth/datastore');

    const [first] = server.calls();
    expect(first?.url).toBe(
      'https://firestore.googleapis.com/v1/projects/slidezap/databases/(default)/documents:batchGet',
    );
    expect(new Headers(first?.init.headers).get('authorization')).toBe('Bearer access-1');

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 51 * 60_000);
    await db.get(['users/a']);
    expect(server.tokens()).toHaveLength(2);
  });

  it('tries twice more on a failure, then answers unavailable', async () => {
    let failures = 2;
    const server = google(() =>
      failures-- > 0 ? new Response('', { status: 503 }) : Response.json([]),
    );
    await expect(new Firestore(env).get(['users/a'])).resolves.toEqual([null]);
    expect(server.calls()).toHaveLength(3);

    failures = 100;
    await expect(new Firestore(env).get(['users/a'])).rejects.toMatchObject({
      code: 'unavailable',
    });
    expect(server.calls()).toHaveLength(6);
  });

  it('runs a contended transaction again from the start', async () => {
    let commits = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === TOKEN_URL) return Response.json({ access_token: 'access-1' });
      if (url.endsWith(':beginTransaction')) return Response.json({ transaction: 'tx' });
      if (url.endsWith(':commit') && (commits += 1) < 3) {
        return Response.json({ error: { status: 'ABORTED' } }, { status: 409 });
      }
      return Response.json({});
    });
    let runs = 0;
    await new Firestore(env).transaction(async (tx) => {
      runs += 1;
      tx.set('users/a', { n: runs });
    });
    expect([runs, commits]).toEqual([3, 3]);
  });

  it('spreads the tries of a contended transaction further apart each time, up to 2 s', () => {
    const longest = Array.from({ length: 7 }, (_, i) => backoff(i + 1, () => 1));
    expect(longest).toEqual([200, 400, 800, 1600, 2000, 2000, 2000]);
    expect(backoff(3, () => 0.25)).toBe(200);
  });

  it('answers unavailable without a service account and never claims to be the owner', async () => {
    const server = google();
    const bare = { ...env, FIREBASE_SERVICE_ACCOUNT: undefined };
    await expect(new Firestore(bare).get(['users/a'])).rejects.toMatchObject({
      code: 'unavailable',
    });
    expect(server.sent).toHaveLength(0);
  });
});

describe('values', () => {
  it('survive the round trip', () => {
    const data = {
      text: 'a',
      count: 3,
      ratio: 0.5,
      on: true,
      none: null,
      at: new Date(1_700_000_000_123),
      list: [{ n: 1 }, []],
      map: { '1': 'note' },
    };
    expect(decodeFields(encodeFields(data))).toEqual(data);
  });
});

describe('ids and days', () => {
  it('draws ids of letters and digits', () => {
    const ids = Array.from({ length: 50 }, randomId);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9]{22}$/);
    expect(new Set(ids).size).toBe(50);
  });

  it('carries the room code inside the room id, and keeps it out of the logs', () => {
    const id = roomIdFor('ABCD');
    expect(codeOfRoomId(id)).toBe('ABCD');
    expect(roomIdForLog(id)).toBe(id.slice(4));
    expect(codeOfRoomId('0000xx')).toBeNull();
  });

  it('counts rooms on the day of Brasília', () => {
    expect(brasiliaDay(Date.parse('2026-12-21T02:59:00Z'))).toBe('2026-12-20');
    expect(brasiliaDay(Date.parse('2026-12-21T03:00:00Z'))).toBe('2026-12-21');
  });
});
