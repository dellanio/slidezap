import { env } from 'cloudflare:workers';
import type { MeResponse } from '@slidezap/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { clearConfigCache } from '../src/db/config.js';
import { invitePath } from '../src/db/invites.js';
import {
  api,
  breakFirestore,
  dumpDatabase,
  invite,
  newUser,
  read,
  storedObjects,
  write,
} from './account-helpers.js';
import { call, errorCode } from './helpers.js';
import { steadyMinute } from './room-helpers.js';

const me = async (user: Parameters<typeof api>[0]) => {
  const response = await api(user, 'GET', '/api/me');
  expect(response.status).toBe(200);
  return response.json<MeResponse>();
};

async function setConfig(data: object | null) {
  await write(
    data ? { kind: 'set', path: 'config/app', data } : { kind: 'delete', path: 'config/app' },
  );
  clearConfigCache();
}

afterEach(async () => {
  await setConfig(null);
});

describe('GET /api/me', () => {
  it('creates the account on the first visit with an invite, and uses it up', async () => {
    const user = await newUser({ visit: false });
    expect(await me(user)).toEqual({
      status: 'active',
      emailVerified: true,
      limits: { decks: 10, deckBytes: 25 * 1024 * 1024, roomsPerDay: 10, audience: 300 },
      usage: { decks: 0, roomsToday: 0, liveRoomId: null },
    });
    expect(await read(`users/${user.uid}`)).toMatchObject({
      status: 'active',
      deckCount: 0,
      liveRoomId: null,
      rev: 1,
    });
    const used = await read(await invitePath(user.email));
    expect(used).toMatchObject({ usedBy: user.uid, usedAt: expect.any(Date) });
    expect(JSON.stringify([...(await dumpDatabase()).values()])).not.toContain(user.email);
  });

  it('matches the invite whatever the case of the address', async () => {
    const user = await newUser({ invited: false });
    await invite(`  ${user.email.toUpperCase()} `);
    expect((await me(user)).status).toBe('active');
  });

  it('lets an invite open one account only', async () => {
    const user = await newUser({ invited: false });
    const path = await invite(user.email);
    await write({ kind: 'update', path, data: { usedBy: 'someone-else' } });
    expect((await me(user)).status).toBe('waitlist');
    expect(await read(`users/${user.uid}`)).toBeNull();
  });

  it('creates one account for simultaneous first visits', async () => {
    const user = await newUser({ visit: false });
    const answers = await Promise.all([me(user), me(user), me(user)]);
    expect(answers.map((answer) => answer.status)).toEqual(['active', 'active', 'active']);
    expect(await read(`users/${user.uid}`)).toMatchObject({ rev: 1 });
  });

  it('admits anyone while sign-up is open', async () => {
    await setConfig({ signupMode: 'open', roomsOpen: true, uploadsOpen: true });
    const user = await newUser({ invited: false, verified: false });
    expect(await me(user)).toMatchObject({ status: 'active', emailVerified: false });
    expect(await read(`users/${user.uid}`)).toMatchObject({ status: 'active' });
  });

  it('writes lastSeenAt at most once a day', async () => {
    const user = await newUser();
    const first = await read(`users/${user.uid}`);
    await me(user);
    expect(await read(`users/${user.uid}`)).toEqual(first);

    await write({
      kind: 'update',
      path: `users/${user.uid}`,
      data: { lastSeenAt: new Date(Date.now() - 25 * 3_600_000) },
    });
    await me(user);
    const after = await read(`users/${user.uid}`);
    expect(Date.now() - (after?.['lastSeenAt'] as Date).getTime()).toBeLessThan(60_000);
    expect(after?.['rev']).toBe(2);
  });

  it('tells a blocked account so, and refuses it everything else', async () => {
    const user = await newUser();
    await write({ kind: 'update', path: `users/${user.uid}`, data: { status: 'blocked' } });
    expect((await me(user)).status).toBe('blocked');
    const response = await api(user, 'GET', '/api/decks');
    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('blocked');
  });

  it('answers 410 while the account is being deleted', async () => {
    const user = await newUser();
    await write({ kind: 'update', path: `users/${user.uid}`, data: { status: 'deleting' } });
    for (const path of ['/api/me', '/api/decks', '/api/rooms']) {
      const response = await api(user, 'GET', path);
      expect(response.status).toBe(410);
      expect(await errorCode(response)).toBe('account_deleting');
    }
  });

  it('limits an account to 120 calls a minute, not counting image uploads', async () => {
    const user = await newUser({ invited: false });
    const statuses = new Set<number>();
    await steadyMinute();
    for (let i = 0; i < 120; i += 1) statuses.add((await api(user, 'GET', '/api/me')).status);
    expect([...statuses]).toEqual([200]);
    const response = await api(user, 'GET', '/api/me');
    expect(response.status).toBe(429);
    expect(await errorCode(response)).toBe('rate_limited');
    const upload = await api(user, 'PUT', '/api/decks/x/slides/1/1280');
    expect(await errorCode(upload)).toBe('waitlist');
  });
});

describe('an account without an invite', () => {
  it('[T5] writes nothing anywhere, whatever it calls', async () => {
    const user = await newUser({ invited: false });
    const database = await dumpDatabase();
    const objects = await storedObjects();

    expect((await me(user)).status).toBe('waitlist');
    const deck = { title: 'x', slideCount: 1 };
    const attempts: [string, string, unknown?][] = [
      ['GET', '/api/decks'],
      ['POST', '/api/decks', deck],
      ['GET', '/api/decks/abc'],
      ['PATCH', '/api/decks/abc', { rev: 1, title: 'y' }],
      ['DELETE', '/api/decks/abc'],
      ['GET', '/api/decks/abc/images'],
      ['PUT', '/api/decks/abc/slides/1/1280'],
      ['POST', '/api/decks/abc/finish', { slides: [] }],
      ['POST', '/api/rooms', { deckId: 'abc' }],
      ['GET', '/api/rooms'],
      ['GET', '/api/rooms/ABCDxyz'],
      ['DELETE', '/api/rooms/ABCDxyz'],
      ['POST', '/api/rooms/ABCDxyz/pair', { kind: 'screen' }],
      ['POST', '/api/rooms/ABCDxyz/revoke', { kind: 'screen' }],
      ['POST', '/api/rooms/ABCDxyz/end'],
      ['GET', '/api/rooms/ABCDxyz/report'],
    ];
    for (const [method, path, body] of attempts) {
      const response = await api(user, method, path, body);
      expect([method, path, response.status]).toEqual([method, path, 403]);
      expect(await errorCode(response)).toBe('waitlist');
    }

    expect(await dumpDatabase()).toEqual(database);
    expect(await storedObjects()).toEqual(objects);
  });
});

describe('GET /api/config', () => {
  it('reads the switches from the database', async () => {
    await setConfig({ signupMode: 'open', roomsOpen: false, uploadsOpen: false });
    expect(await (await call('/api/config')).json()).toEqual({
      signupMode: 'open',
      signupCheck: null,
      roomsOpen: false,
      uploadsOpen: false,
    });
  });

  it('refuses uploads while they are closed', async () => {
    const user = await newUser();
    await setConfig({ uploadsOpen: false });
    const response = await api(user, 'POST', '/api/decks', { title: 'x', slideCount: 1 });
    expect(response.status).toBe(503);
  });

  it('keeps the last known switches through an outage, and answers 503 with none', async () => {
    clearConfigCache();
    const down = breakFirestore();
    try {
      expect((await call('/api/config')).status).toBe(503);
    } finally {
      down.mockRestore();
    }
    expect((await call('/api/config', {}, env)).status).toBe(200);
  });
});
