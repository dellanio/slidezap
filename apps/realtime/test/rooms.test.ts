import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import {
  CLOSE,
  type EndRoomResponse,
  type MeResponse,
  type PairStartResponse,
  type ReportResponse,
  type RoomCreateResponse,
  type RoomListResponse,
  type RoomStatusResponse,
} from '@slidezap/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearConfigCache } from '../src/db/config.js';
import { brasiliaDay } from '../src/db/users.js';
import { createSummarySink } from '../src/room/sink.js';
import {
  api,
  breakFirestore,
  dumpDatabase,
  newDeck,
  newUser,
  openApiRoom,
  read,
  readyDeck,
  roomOf,
  storedObjects,
  write,
  type TestUser,
} from './account-helpers.js';
import { errorCode } from './helpers.js';
import { connect, join, postJson, TestSocket } from './room-helpers.js';

const DAY = 24 * 3_600_000;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function outcome(response: Response): Promise<string> {
  return response.ok ? String(response.status) : errorCode(response);
}

async function host(slides = 2) {
  const user = await newUser({ name: 'Ada Lovelace' });
  const deck = await readyDeck(user, slides);
  return { user, deck };
}

async function pair(user: TestUser, room: RoomCreateResponse, kind: 'screen' | 'remote') {
  const response = await api(user, 'POST', `/api/rooms/${room.id}/pair`, { kind });
  expect(response.status).toBe(200);
  return response.json<PairStartResponse & { pin: string; url: string }>();
}

async function device(
  user: TestUser,
  room: RoomCreateResponse,
  kind: 'screen' | 'remote',
): Promise<TestSocket> {
  const started = await pair(user, room, kind);
  const secret = kind === 'screen' ? started.pin : (started.url.split('#')[1] as string);
  const paired = await postJson('/api/pair', { code: room.code, kind, secret });
  expect(paired.status).toBe(204);
  const cookie = (paired.headers.get('set-cookie') ?? '').split(';')[0] as string;
  const socket = await connect(room.code, kind, { cookie });
  await socket.next('snapshot');
  return socket;
}

const end = (user: TestUser, room: RoomCreateResponse) =>
  api(user, 'POST', `/api/rooms/${room.id}/end`);

const saved = (roomId: string) =>
  vi.waitFor(async () => {
    const doc = await read(`rooms/${roomId}`);
    expect(doc?.['summary']).not.toBeNull();
    return doc as Record<string, unknown>;
  });

const failures = (code: string) =>
  runInDurableObject(
    roomOf(code),
    (_room, state) => state.storage.kv.get<{ failures: number }>('summary')?.failures ?? 0,
  );

const failedOnce = (code: string) =>
  vi.waitFor(async () => expect(await failures(code)).toBeGreaterThan(0), { timeout: 5000 });

/** Brings one deadline forward and lets the alarm run. */
async function expire(code: string, kind: 'summary' | 'links') {
  await runInDurableObject(roomOf(code), (_room, state) => {
    state.storage.sql.exec('UPDATE timers SET due_at = ? WHERE kind = ?', Date.now() - 1, kind);
  });
  await runDurableObjectAlarm(roomOf(code));
}

describe('opening a room', () => {
  it('copies the deck into the room and records it', async () => {
    const { user, deck } = await host();
    const links = [
      { id: 'on', slide: 1, label: 'On', url: 'https://example.com/on', active: true },
      { id: 'off', slide: 1, label: 'Off', url: 'https://example.com/off', active: false },
      { id: 'far', slide: 9, label: 'Far', url: 'https://example.com/far', active: true },
    ];
    const patched = await api(user, 'PATCH', `/api/decks/${deck.id}`, {
      rev: deck.rev,
      links,
      notes: { '1': 'note one' },
    });
    expect(patched.status).toBe(200);

    const room = await openApiRoom(user, deck.id);
    expect(room.id).toMatch(/^[A-Za-z0-9]{26}$/);
    expect(room.audienceUrl).toBe(`${env.APP_ORIGIN}/j/${room.code}`);
    await runInDurableObject(roomOf(room.code), (_room, state) => {
      const row = state.storage.sql.exec<{ json: string }>('SELECT json FROM deck').one();
      expect(JSON.parse(row.json)).toMatchObject({
        deckId: deck.id,
        author: 'Ada Lovelace',
        links: [{ id: 'on', slide: 1, label: 'On', url: 'https://example.com/on' }],
        notes: { '1': 'note one' },
      });
    });
    expect(await read(`rooms/${room.id}`)).toMatchObject({
      ownerUid: user.uid,
      deckId: deck.id,
      deckTitle: deck.title,
      code: room.code,
      status: 'live',
      summary: null,
    });
    expect(await read(`users/${user.uid}`)).toMatchObject({
      liveRoomId: room.id,
      roomsDay: { day: brasiliaDay(Date.now()), count: 1 },
    });
    const stored = await read(`decks/${deck.id}`);
    expect(stored?.['rev']).toBe(deck.rev + 2);

    const status = await api(user, 'GET', `/api/rooms/${room.id}`);
    expect(await status.json<RoomStatusResponse>()).toEqual({
      id: room.id,
      status: 'live',
      code: room.code,
      deckId: deck.id,
      deckTitle: deck.title,
      audienceUrl: room.audienceUrl,
      screen: 'offline',
      remote: 'offline',
    });
  });

  it('asks for a confirmed e-mail, a ready deck and open rooms', async () => {
    const unverified = await newUser({ verified: false });
    const deck = await readyDeck(unverified);
    const refused = await api(unverified, 'POST', '/api/rooms', { deckId: deck.id });
    expect(refused.status).toBe(403);
    expect(await errorCode(refused)).toBe('email_not_verified');

    const user = await newUser();
    const empty = await newDeck(user);
    expect(await outcome(await api(user, 'POST', '/api/rooms', { deckId: empty.id }))).toBe(
      'images_missing',
    );

    const ready = await readyDeck(user);
    await write({ kind: 'set', path: 'config/app', data: { roomsOpen: false } });
    clearConfigCache();
    try {
      expect(await outcome(await api(user, 'POST', '/api/rooms', { deckId: ready.id }))).toBe(
        'unavailable',
      );
    } finally {
      await write({ kind: 'delete', path: 'config/app' });
      clearConfigCache();
    }
  });

  it('[T6] keeps one live room per account under simultaneous calls', async () => {
    const { user, deck } = await host();
    const before = await storedObjects();
    const answers = await Promise.all(
      Array.from({ length: 5 }, () => api(user, 'POST', '/api/rooms', { deckId: deck.id })),
    );
    const results = await Promise.all(answers.map(outcome));
    expect(results.sort()).toEqual(['201', ...Array<string>(4).fill('room_already_live')]);
    const rooms = [...(await dumpDatabase()).values()].filter(
      (doc) => doc.name.includes('/rooms/') && JSON.stringify(doc.fields).includes(user.uid),
    );
    expect(rooms).toHaveLength(1);

    // The rooms that lost the race were erased again.
    const created = (await storedObjects()).filter((id) => !before.includes(id));
    const live = await Promise.all(
      created.map((id) =>
        runInDurableObject(env.ROOM.get(env.ROOM.idFromString(id)), (_room, state) =>
          state.storage.kv.get('gone') ? 0 : 1,
        ),
      ),
    );
    expect(live.reduce<number>((total, one) => total + one, 0)).toBe(1);
  });

  it('[T6] keeps to 10 rooms a day under simultaneous calls', async () => {
    const { user, deck } = await host();
    await write({
      kind: 'update',
      path: `users/${user.uid}`,
      data: { roomsDay: { day: brasiliaDay(Date.now()), count: 9 } },
    });
    const answers = await Promise.all(
      Array.from({ length: 4 }, () => api(user, 'POST', '/api/rooms', { deckId: deck.id })),
    );
    const opened = answers.find((response) => response.status === 201) as Response;
    const room = await opened.json<RoomCreateResponse>();
    expect(answers.filter((response) => response.status === 201)).toHaveLength(1);
    expect(await read(`users/${user.uid}`)).toMatchObject({ roomsDay: { count: 10 } });

    expect((await end(user, room)).status).toBe(200);
    const next = await api(user, 'POST', '/api/rooms', { deckId: deck.id });
    expect(next.status).toBe(429);
    expect(await errorCode(next)).toBe('rooms_day_limit');

    // Another day, another count.
    await write({
      kind: 'update',
      path: `users/${user.uid}`,
      data: { roomsDay: { day: brasiliaDay(Date.now() - DAY), count: 10 } },
    });
    await openApiRoom(user, deck.id);
  });
});

describe('pairing through the HTTP API', () => {
  it('[T4] gives a PIN that 5 errors void, and that works once within 20 minutes', async () => {
    const { user, deck } = await host();
    const room = await openApiRoom(user, deck.id);
    const trade = async (secret: string, kind = 'screen') =>
      outcome(await postJson('/api/pair', { code: room.code, kind, secret }));

    const first = await pair(user, room, 'screen');
    expect(first.pin).toMatch(/^\d{6}$/);
    expect(first.expiresAt - Date.now()).toBeLessThanOrEqual(20 * 60_000);
    const wrong = first.pin === '000000' ? '000001' : '000000';
    const tries = [];
    for (let i = 0; i < 5; i += 1) tries.push(await trade(wrong));
    expect(tries).toEqual([...Array<string>(4).fill('pin_invalid'), 'pin_expired']);
    expect(await trade(first.pin)).toBe('pin_expired');

    const second = await pair(user, room, 'screen');
    expect(await trade(second.pin)).toBe('204');
    expect(await trade(second.pin)).toBe('pin_expired');

    const third = await pair(user, room, 'screen');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 20 * 60_000 + 1000);
    expect(await trade(third.pin)).toBe('pin_expired');
    vi.useRealTimers();

    const remote = await pair(user, room, 'remote');
    expect(remote.url.startsWith(`${env.APP_ORIGIN}/remote/${room.code}#`)).toBe(true);
    const secret = remote.url.split('#')[1] as string;
    expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await trade(secret, 'remote')).toBe('204');
    expect(await trade(secret, 'remote')).toBe('pin_expired');
  });

  it('revokes a device and closes its connection', async () => {
    const { user, deck } = await host();
    const room = await openApiRoom(user, deck.id);
    const screen = await device(user, room, 'screen');
    const revoked = await api(user, 'POST', `/api/rooms/${room.id}/revoke`, { kind: 'screen' });
    expect(revoked.status).toBe(204);
    expect(await screen.closed()).toBe(CLOSE.unauthorized);
  });
});

describe('ending, reading and deleting', () => {
  it('writes the summary and frees the account, whoever ends the talk', async () => {
    const { user, deck } = await host();
    const room = await openApiRoom(user, deck.id);
    await join(room.code, 1);

    const response = await end(user, room);
    expect(response.status).toBe(200);
    const { summary } = await response.json<EndRoomResponse>();
    expect(summary.uniqueDevices).toBe(1);
    const doc = await saved(room.id);
    expect(doc).toMatchObject({ status: 'ended', summary });
    const endedAt = doc['endedAt'] as Date;
    expect((doc['linksUntil'] as Date).getTime()).toBe(endedAt.getTime() + 7 * DAY);
    const reportUntil = new Date(endedAt);
    reportUntil.setUTCMonth(reportUntil.getUTCMonth() + 12);
    expect(doc['reportUntil']).toEqual(reportUntil);
    expect(await read(`users/${user.uid}`)).toMatchObject({ liveRoomId: null });

    // Repeating answers the same and writes nothing more.
    expect(await (await end(user, room)).json()).toEqual({ summary });
    expect((await read(`rooms/${room.id}`))?.['rev']).toBe(doc['rev']);

    const report = await api(user, 'GET', `/api/rooms/${room.id}/report`);
    expect(await report.json<ReportResponse>()).toMatchObject({
      room: { id: room.id, status: 'ended', summary },
      summary,
    });
    const list = await api(user, 'GET', '/api/rooms');
    expect((await list.json<RoomListResponse>()).rooms).toMatchObject([
      { id: room.id, status: 'ended', deckTitle: deck.title, summary },
    ]);

    // The record outlives the live room, which expires with the links page.
    await vi.waitFor(() =>
      runInDurableObject(roomOf(room.code), (_room, state) => {
        const due = state.storage.sql.exec("SELECT 1 FROM timers WHERE kind = 'summary'");
        expect(due.toArray()).toEqual([]);
      }),
    );
    await expire(room.code, 'links');
    expect(await (await end(user, room)).json()).toEqual({ summary });
    const status = await api(user, 'GET', `/api/rooms/${room.id}`);
    expect(await status.json()).toMatchObject({ status: 'ended', screen: 'offline' });
    expect(
      await outcome(await api(user, 'POST', `/api/rooms/${room.id}/pair`, { kind: 'screen' })),
    ).toBe('gone');
  });

  it('records a talk ended from the remote', async () => {
    const { user, deck } = await host();
    const room = await openApiRoom(user, deck.id);
    const remote = await device(user, room, 'remote');
    remote.send({ type: 'end' });
    expect(await remote.closed()).toBe(CLOSE.ended);
    expect(await saved(room.id)).toMatchObject({ status: 'ended' });
    await vi.waitFor(async () =>
      expect(await read(`users/${user.uid}`)).toMatchObject({ liveRoomId: null }),
    );
  });

  it('lists the last 10 talks, newest first', async () => {
    const { user } = await host();
    for (let i = 1; i <= 11; i += 1) {
      await write({
        kind: 'set',
        path: `rooms/ABCD${user.uid}${i}`,
        data: {
          ownerUid: user.uid,
          code: 'ABCD',
          deckId: 'd',
          deckTitle: `Talk ${i}`,
          status: 'ended',
          createdAt: new Date(Date.UTC(2026, 0, i)),
          rev: 1,
        },
      });
    }
    const list = await (await api(user, 'GET', '/api/rooms')).json<RoomListResponse>();
    expect(list.rooms.map((room) => room.deckTitle)).toEqual(
      Array.from({ length: 10 }, (_, i) => `Talk ${11 - i}`),
    );
  });

  it('erases a deleted room everywhere and does not bring it back', async () => {
    const { user, deck } = await host();
    const room = await openApiRoom(user, deck.id);
    const phone = await join(room.code, 1);
    expect((await api(user, 'DELETE', `/api/rooms/${room.id}`)).status).toBe(204);
    expect(await phone.closed()).toBe(CLOSE.notFound);
    expect(await read(`rooms/${room.id}`)).toBeNull();
    expect(await read(`users/${user.uid}`)).toMatchObject({ liveRoomId: null });
    expect(await outcome(await api(user, 'GET', `/api/rooms/${room.id}`))).toBe('not_found');

    // A late save of the summary finds nothing to write to.
    await createSummarySink(env).save({
      roomId: room.id,
      ownerUid: user.uid,
      code: room.code,
      summary: {
        uniqueDevices: 0,
        peak: 0,
        openedLinkPct: 0,
        reactionsTotal: 0,
        reactionsByKind: {},
        polls: [],
        topLinks: [],
        durationMin: 0,
      },
      endedAt: Date.now(),
      linksUntil: Date.now() + DAY,
    });
    expect(await read(`rooms/${room.id}`)).toBeNull();
  });
});

describe('with Firestore down', () => {
  it('[T8] ends from the panel, answers the summary and writes it later', async () => {
    const { user, deck } = await host();
    const room = await openApiRoom(user, deck.id);
    await join(room.code, 1);
    const before = await dumpDatabase();

    const down = breakFirestore();
    const response = await end(user, room);
    expect(response.status).toBe(200);
    const { summary } = await response.json<EndRoomResponse>();
    expect(summary.uniqueDevices).toBe(1);
    await failedOnce(room.code);
    down.mockRestore();
    expect(await dumpDatabase()).toEqual(before);

    await expire(room.code, 'summary');
    expect(await read(`rooms/${room.id}`)).toMatchObject({ status: 'ended', summary });
    expect(await read(`users/${user.uid}`)).toMatchObject({ liveRoomId: null });
  });

  it('[T8] lets only the owner end a talk while the database cannot say who that is', async () => {
    const { user, deck } = await host();
    const room = await openApiRoom(user, deck.id);
    const intruder = await newUser();
    const down = breakFirestore();
    const response = await end(intruder, room);
    down.mockRestore();
    expect(response.status).toBe(503);
    expect(await roomOf(room.code).outcome(room.id)).toEqual({ ok: true, value: null });
  });

  it('[T8] frees the account at once when the next room is opened', async () => {
    const { user, deck } = await host();
    const first = await openApiRoom(user, deck.id);
    const down = breakFirestore();
    expect((await end(user, first)).status).toBe(200);
    await failedOnce(first.code);
    down.mockRestore();
    expect(await read(`users/${user.uid}`)).toMatchObject({ liveRoomId: first.id });

    const second = await openApiRoom(user, deck.id);
    expect(await read(`rooms/${first.id}`)).toMatchObject({ status: 'ended' });
    expect((await read(`rooms/${first.id}`))?.['summary']).not.toBeNull();
    expect(await read(`users/${user.uid}`)).toMatchObject({ liveRoomId: second.id });
  });

  it('frees an account whose live room no longer exists', async () => {
    const { user, deck } = await host();
    const room = await openApiRoom(user, deck.id);
    await roomOf(room.code).destroy(room.id);
    const me = await (await api(user, 'GET', '/api/me')).json<MeResponse>();
    expect(me.usage.liveRoomId).toBeNull();
    expect(await read(`rooms/${room.id}`)).toMatchObject({ status: 'ended', summary: null });
  });

  it('[T8] keeps an expired room until its summary is written', async () => {
    const { user, deck } = await host();
    const room = await openApiRoom(user, deck.id);
    const down = breakFirestore();
    expect((await end(user, room)).status).toBe(200);
    await failedOnce(room.code);

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 8 * DAY);
    await runDurableObjectAlarm(roomOf(room.code));
    const held = await roomOf(room.code).outcome(room.id);
    expect(held.ok && held.value).toBeTruthy();

    down.mockRestore();
    await expire(room.code, 'summary');
    expect(await read(`rooms/${room.id}`)).toMatchObject({ status: 'ended' });
    expect(await roomOf(room.code).outcome(room.id)).toEqual({ ok: false, code: 'gone' });
  });

  it('gives up on an expired room after 7 more days', async () => {
    const { user, deck } = await host();
    const room = await openApiRoom(user, deck.id);
    breakFirestore();
    expect((await end(user, room)).status).toBe(200);
    await failedOnce(room.code);

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 15 * DAY);
    await runDurableObjectAlarm(roomOf(room.code));
    expect(await roomOf(room.code).outcome(room.id)).toEqual({ ok: false, code: 'gone' });
  });
});

describe('logs', () => {
  it('carry the route, status, duration and room id only', async () => {
    const lines: unknown[] = [];
    vi.spyOn(console, 'log').mockImplementation((line) => void lines.push(line));
    const { user, deck } = await host();
    const room = await openApiRoom(user, deck.id);
    const screen = await pair(user, room, 'screen');
    await postJson('/api/pair', { code: room.code, kind: 'screen', secret: screen.pin });
    await end(user, room);

    expect(lines.length).toBeGreaterThan(5);
    for (const line of lines) {
      expect(['ms', 'roomId', 'route', 'status']).toEqual(
        expect.arrayContaining(Object.keys(line as object)),
      );
    }
    const text = JSON.stringify(lines);
    for (const secret of [user.email, user.uid, user.token, room.code, screen.pin]) {
      expect(text).not.toContain(secret);
    }
    expect(text).toContain(room.id.slice(4));
  });
});
