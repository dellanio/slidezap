/* The detailed report: its numbers against a known sequence of events on a controlled clock. */
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import type { ReportResponse, RoomReport, RoomStatusResponse } from '@slidezap/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runDailyCleanup } from '../src/cron.js';
import { createDb } from '../src/db/index.js';
import { roomStub } from '../src/room/open.js';
import {
  api,
  breakFirestore,
  dumpDatabase,
  newUser,
  openApiRoom,
  read,
  readyDeck,
  roomOf,
  write,
  type TestUser,
} from './account-helpers.js';
import { errorCode } from './helpers.js';
import {
  connect,
  connectDevice,
  join,
  makeDeck,
  openTestRoom,
  pairCookie,
  pid,
  postJson,
  value,
  type TestRoom,
  type TestSocket,
} from './room-helpers.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The start of a 10 s window a little ahead, so that every offset falls where it is meant to. */
let start = 0;
let now = 0;
const at = (seconds: number) => {
  now = start + seconds * 1000;
};

beforeEach(() => {
  start = (Math.ceil(Date.now() / 10_000) + 1) * 10_000;
  now = start;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const LINKS = [
  { id: 'l1', slide: 1, label: 'First', url: 'https://example.com/1', active: true },
  { id: 'l2', slide: 2, label: 'Second', url: 'https://example.com/2', active: true },
  { id: 'l3', slide: 2, label: 'Third', url: 'https://example.com/3', active: true },
  { id: 'l4', slide: 4, label: 'Never shown', url: 'https://example.com/4', active: true },
];

async function host(slides = 4) {
  const user = await newUser();
  const deck = await readyDeck(user, slides);
  const patched = await api(user, 'PATCH', `/api/decks/${deck.id}`, {
    rev: deck.rev,
    links: LINKS.filter((link) => link.slide <= slides),
  });
  expect(patched.status).toBe(200);
  const room = await openApiRoom(user, deck.id);
  const test: TestRoom = { roomId: room.id, code: room.code, stub: roomStub(env, room.code) };
  return { user, room, test };
}

/** A command or an action that the room has handled by the time this returns. */
async function send(socket: TestSocket, message: object): Promise<void> {
  socket.send(message);
  await socket.settle();
}

function rows<T extends Record<string, SqlStorageValue>>(code: string, query: string) {
  return runInDurableObject(roomOf(code), (_room, state) =>
    state.storage.sql.exec<T>(query).toArray(),
  );
}

/** Reactions and presence are written in batches: waits until these have reached the tables. */
async function written(code: string, reactions: number, connected: number): Promise<void> {
  await vi.waitFor(
    async () => {
      const [sum] = await rows(code, 'SELECT COALESCE(SUM(count), 0) AS n FROM reactions');
      const [last] = await rows(code, 'SELECT last FROM presence ORDER BY bucket DESC LIMIT 1');
      expect([sum?.['n'], last?.['last']]).toEqual([reactions, connected]);
    },
    { timeout: 5000, interval: 100 },
  );
}

const end = (user: TestUser, roomId: string) => api(user, 'POST', `/api/rooms/${roomId}/end`);

const stored = (roomId: string) =>
  vi.waitFor(async () => {
    const doc = await read(`rooms/${roomId}/report/full`);
    expect(doc).not.toBeNull();
    return doc as unknown as RoomReport;
  });

async function report(user: TestUser, roomId: string): Promise<ReportResponse> {
  const response = await api(user, 'GET', `/api/rooms/${roomId}/report`);
  expect(response.status).toBe(200);
  return response.json<ReportResponse>();
}

const connectedOf = (full: RoomReport) => full.timeline.map((point) => point.connected);
const reactionsOf = (full: RoomReport) => full.timeline.map((point) => point.reactions);

describe('the report of a talk', () => {
  it('matches what happened, through hibernation, a pause and a lost screen', async () => {
    const { user, room, test } = await host();
    const remote = await connectDevice(test, 'remote');
    const cookie = await pairCookie(test, 'screen');
    const screen = await connect(room.code, 'screen', { cookie });
    await screen.next('snapshot');
    const one = await join(room.code, 1);
    const two = await join(room.code, 2);

    at(12);
    const three = await join(room.code, 3);
    at(15);
    await send(one, { type: 'react', kind: 'clap', count: 2 });
    await send(two, { type: 'react', kind: 'heart' });

    at(20);
    await send(remote, { type: 'goto', slide: 2 });
    at(25);
    await send(one, { type: 'clickLink', linkId: 'l1' });
    await send(one, { type: 'clickLink', linkId: 'l2' });
    await send(one, { type: 'clickLink', linkId: 'l2' });
    await send(two, { type: 'clickLink', linkId: 'l2' });
    // Not released yet: it does not count.
    await send(two, { type: 'clickLink', linkId: 'l4' });
    at(27);
    await send(remote, { type: 'poll', open: true });
    await send(one, { type: 'vote', choice: 'up' });
    await send(two, { type: 'vote', choice: 'down' });
    await send(three, { type: 'vote', choice: 'down' });
    await send(three, { type: 'vote', choice: 'up' });
    at(31);
    await send(three, { type: 'react', kind: 'idea', count: 3 });
    await written(room.code, 6, 3);
    at(33);
    three.ws.close(1000);
    await written(room.code, 6, 2);

    // Past the 10 s of the live reaction counter, whose timer would keep the instance busy
    // for as long as the clock stands still.
    at(45);
    await evictDurableObject(test.stub);

    at(50);
    await send(remote, { type: 'goto', slide: 3 });
    await send(remote, { type: 'share', on: false });
    at(58);
    await send(one, { type: 'react', kind: 'clap' });
    await send(remote, { type: 'share', on: true });
    at(65);
    await send(remote, { type: 'goto', slide: 2 });
    // The screen goes down, moves on by itself and tells where it is when it comes back.
    screen.ws.close(1000);
    at(75);
    const back = await connect(room.code, 'screen', { cookie });
    await back.next('snapshot');
    await send(back, { type: 'ready', cachedSlides: 4, offlineSlide: 3 });
    await written(room.code, 7, 2);

    at(100);
    const ended = await end(user, room.id);
    expect(ended.status).toBe(200);

    const full = await stored(room.id);
    expect(full.startedAt).toBe(start);
    expect(full.stepSeconds).toBe(10);
    expect(full.slides).toEqual([
      { n: 1, enteredAt: start, seconds: 20, reactions: 3, clicks: 1 },
      { n: 2, enteredAt: start + 20_000, seconds: 40, reactions: 3, clicks: 2 },
      { n: 3, enteredAt: start + 50_000, seconds: 40, reactions: 1, clicks: 0 },
      { n: 4, enteredAt: null, seconds: 0, reactions: 0, clicks: 0 },
    ]);
    expect(full.timeline.map((point) => point.t)).toEqual([
      0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100,
    ]);
    expect(reactionsOf(full)).toEqual([0, 3, 0, 3, 0, 1, 0, 0, 0, 0, 0]);
    expect(connectedOf(full)).toEqual([2, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2]);
    expect(full.links).toEqual([
      { id: 'l1', slide: 1, label: 'First', clicks: 1 },
      { id: 'l2', slide: 2, label: 'Second', clicks: 2 },
      { id: 'l3', slide: 2, label: 'Third', clicks: 0 },
      { id: 'l4', slide: 4, label: 'Never shown', clicks: 0 },
    ]);

    const answer = await report(user, room.id);
    expect(answer.full).toEqual(full);
    expect(answer.summary).toEqual({
      uniqueDevices: 3,
      peak: 3,
      openedLinkPct: 67,
      reactionsTotal: 7,
      reactionsByKind: { clap: 3, heart: 1, idea: 3 },
      polls: [{ slide: 2, up: 2, down: 1 }],
      topLinks: [
        { label: 'Second', clicks: 2 },
        { label: 'First', clicks: 1 },
      ],
      durationMin: 2,
    });

    // Numbers only: nobody can be picked out of what is kept or answered.
    const kept = JSON.stringify([answer, await read(`rooms/${room.id}`), full]);
    for (const device of [1, 2, 3]) expect(kept).not.toContain(pid(device));
    expect(kept).not.toContain('"pid"');

    // Past its twelve months the report goes with the room.
    await write({
      kind: 'update',
      path: `rooms/${room.id}`,
      data: { reportUntil: new Date(0) },
    });
    await runDailyCleanup(env);
    expect(await read(`rooms/${room.id}/report/full`)).toBeNull();
    expect(await read(`rooms/${room.id}`)).toBeNull();
  });

  it('is deleted with the room', async () => {
    const { user, room } = await host(1);
    at(5);
    await end(user, room.id);
    const full = await stored(room.id);
    expect(full.slides).toEqual([{ n: 1, enteredAt: start, seconds: 5, reactions: 0, clicks: 0 }]);
    expect(full.timeline).toEqual([{ t: 0, reactions: 0, connected: 0 }]);

    expect((await api(user, 'DELETE', `/api/rooms/${room.id}`)).status).toBe(204);
    expect([...(await dumpDatabase()).keys()].filter((path) => path.includes(room.id))).toEqual([]);
  });

  it('[T2] is read by the account that owns the room and by no other', async () => {
    const { user, room } = await host(1);
    await end(user, room.id);
    await stored(room.id);
    const intruder = await newUser();
    const refused = await api(intruder, 'GET', `/api/rooms/${room.id}/report`);
    expect(refused.status).toBe(404);
    expect(await errorCode(refused)).toBe('not_found');
    expect((await api(null, 'GET', `/api/rooms/${room.id}/report`)).status).toBe(401);
    expect((await report(user, room.id)).full).toBeDefined();
  });

  it('is absent for a talk recorded without one', async () => {
    const { user, room } = await host(1);
    await end(user, room.id);
    await stored(room.id);
    await write({ kind: 'delete', path: `rooms/${room.id}/report/full` });
    const answer = await report(user, room.id);
    expect(answer.summary).not.toBeNull();
    expect(answer).not.toHaveProperty('full');
  });

  it('[T8] waits for the database like the summary, and can be read meanwhile', async () => {
    const { user, room } = await host(2);
    await join(room.code, 1);
    at(30);
    const down = breakFirestore();
    expect((await end(user, room.id)).status).toBe(200);
    await vi.waitFor(
      async () => {
        const failures = await runInDurableObject(
          roomOf(room.code),
          (_room, state) => state.storage.kv.get<{ failures: number }>('summary')?.failures ?? 0,
        );
        expect(failures).toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );
    down.mockRestore();
    expect(await read(`rooms/${room.id}/report/full`)).toBeNull();

    const meanwhile = await report(user, room.id);
    expect(meanwhile.summary?.uniqueDevices).toBe(1);
    expect(meanwhile.full?.slides[0]).toMatchObject({ seconds: 30 });
    expect(meanwhile.room).not.toHaveProperty('full');

    await runInDurableObject(roomOf(room.code), (_room, state) => {
      state.storage.sql.exec("UPDATE timers SET due_at = 0 WHERE kind = 'summary'");
    });
    await runDurableObjectAlarm(roomOf(room.code));
    expect(await read(`rooms/${room.id}/report/full`)).toEqual(meanwhile.full);
    expect(await read(`rooms/${room.id}`)).toMatchObject({ summary: meanwhile.summary });
  });

  it('stops the clock of a forgotten room at the last thing that happened', async () => {
    const test = await openTestRoom(makeDeck(2));
    const remote = await connectDevice(test, 'remote');
    const phone = await join(test.code, 1);
    at(30);
    await send(remote, { type: 'nav', dir: 'next' });
    at(60);
    phone.ws.close(1000);
    await written(test.code, 0, 0);

    now = start + 7 * DAY + HOUR;
    await runInDurableObject(test.stub, (_room, state) => {
      state.storage.sql.exec("UPDATE timers SET due_at = 0 WHERE kind = 'idle'");
    });
    await runDurableObjectAlarm(test.stub);

    const outcome = value(await test.stub.outcome(test.roomId));
    expect(outcome?.summary.durationMin).toBe(1);
    expect(outcome?.full?.slides.map((slide) => slide.seconds)).toEqual([30, 30]);
    expect(outcome?.full?.timeline).toHaveLength(7);
  });

  it('upgrades a room that started before reports were kept', async () => {
    const test = await openTestRoom(makeDeck(2));
    await runInDurableObject(test.stub, (_room, state) => {
      state.storage.sql.exec('DROP TABLE slide_time');
      state.storage.sql.exec('ALTER TABLE presence DROP COLUMN last');
      state.storage.sql.exec("UPDATE meta SET value = '1' WHERE key = 'schema_version'");
    });
    await evictDurableObject(test.stub);

    const remote = await connectDevice(test, 'remote');
    at(10);
    await send(remote, { type: 'nav', dir: 'next' });
    at(25);
    value(await test.stub.end(test.roomId));
    const full = value(await test.stub.outcome(test.roomId))?.full;
    expect(full?.slides.map((slide) => slide.seconds)).toEqual([0, 15]);
  });

  it('is written when the operator takes a talk off the air', async () => {
    const test = await openTestRoom(makeDeck(1));
    value(await test.stub.end(test.roomId));
    const outcome = value(await test.stub.outcome(test.roomId));
    await write({
      kind: 'set',
      path: `rooms/${test.roomId}`,
      data: { ownerUid: 'uid-1', code: test.code, status: 'live', rev: 1 },
    });
    await createDb(env).rooms.takeDown('uid-1', test.roomId, outcome, now);
    expect(await read(`rooms/${test.roomId}/report/full`)).toEqual(outcome?.full);
  });

  it('arriving after a takedown is kept, and does not bring the links page back', async () => {
    const test = await openTestRoom(makeDeck(1));
    value(await test.stub.end(test.roomId));
    const outcome = value(await test.stub.outcome(test.roomId));
    // Of another account than the live room, whose own late summary then stays out of the way.
    await write({
      kind: 'set',
      path: `rooms/${test.roomId}`,
      data: { ownerUid: 'uid-2', code: test.code, status: 'live', rev: 1 },
    });
    const { rooms } = createDb(env);
    await rooms.takeDown('uid-2', test.roomId, null, now);
    await rooms.end('uid-2', test.roomId, outcome, now);
    expect(await read(`rooms/${test.roomId}`)).toMatchObject({
      status: 'ended',
      linksUntil: null,
      summary: outcome?.summary,
    });
  });
});

describe('after a rehearsal', () => {
  const reset = (user: TestUser, roomId: string) =>
    api(user, 'POST', `/api/rooms/${roomId}/reset-metrics`);

  it('forgets the numbers and keeps the room, the slide and the released links', async () => {
    const { user, room, test } = await host(3);
    const remote = await connectDevice(test, 'remote');
    const one = await join(room.code, 1);
    const two = await join(room.code, 2);
    at(10);
    await send(remote, { type: 'goto', slide: 2 });
    await send(one, { type: 'react', kind: 'clap', count: 5 });
    await send(one, { type: 'clickLink', linkId: 'l1' });
    await send(remote, { type: 'poll', open: true });
    await send(one, { type: 'vote', choice: 'up' });
    await send(two, { type: 'vote', choice: 'up' });
    at(20);
    await send(remote, { type: 'goto', slide: 3 });
    at(40);
    await send(remote, { type: 'goto', slide: 2 });
    two.ws.close(1000);
    await written(room.code, 5, 1);
    // A phone on the fallback is in the room too.
    expect((await api(null, 'GET', `/api/j/${room.code}/state?pid=${pid(9)}`)).status).toBe(200);

    at(60);
    expect((await reset(user, room.id)).status).toBe(204);

    const devices = await rows(room.code, 'SELECT pid FROM participants ORDER BY pid');
    expect(devices).toEqual([{ pid: pid(1) }, { pid: pid(9) }]);
    expect(await rows(room.code, 'SELECT * FROM reactions')).toEqual([]);
    expect(await rows(room.code, 'SELECT * FROM clicks')).toEqual([]);
    expect(await rows(room.code, 'SELECT * FROM polls')).toEqual([]);
    expect(await rows(room.code, 'SELECT * FROM votes')).toEqual([]);
    await one.settle();
    const patches = one.of('delta').map((delta) => delta.patch);
    expect(patches.at(-1)).toEqual({ poll: null });
    const late = await join(room.code, 1);
    expect((await late.next('snapshot')).state).toMatchObject({
      slide: 2,
      maxSlideReached: 3,
      poll: null,
      links: [{ id: 'l1' }, { id: 'l2' }, { id: 'l3' }],
    });
    const status = await api(user, 'GET', `/api/rooms/${room.id}`);
    expect(await status.json<RoomStatusResponse>()).toMatchObject({
      status: 'live',
      remote: 'online',
    });

    await evictDurableObject(test.stub);

    // The talk itself. The same phone counts again, once.
    at(70);
    await join(room.code, 3);
    await send(one, { type: 'react', kind: 'heart' });
    await send(one, { type: 'clickLink', linkId: 'l1' });
    at(80);
    await send(remote, { type: 'goto', slide: 3 });
    await written(room.code, 1, 2);
    at(100);
    await end(user, room.id);

    const full = await stored(room.id);
    expect(full.startedAt).toBe(start + 60_000);
    expect(full.slides).toEqual([
      { n: 1, enteredAt: null, seconds: 0, reactions: 0, clicks: 1 },
      { n: 2, enteredAt: start + 60_000, seconds: 20, reactions: 1, clicks: 0 },
      { n: 3, enteredAt: start + 80_000, seconds: 20, reactions: 0, clicks: 0 },
    ]);
    expect(reactionsOf(full)).toEqual([0, 1, 0, 0, 0]);
    // The fallback phone has not called since the restart, which only remembers sockets.
    expect(connectedOf(full)).toEqual([2, 2, 2, 2, 2]);
    expect((await report(user, room.id)).summary).toMatchObject({
      uniqueDevices: 3,
      peak: 2,
      reactionsTotal: 1,
      reactionsByKind: { heart: 1 },
      polls: [],
      topLinks: [{ label: 'First', clicks: 1 }],
      durationMin: 1,
    });
  });

  it('is refused once the talk has ended', async () => {
    const { user, room } = await host(1);
    await end(user, room.id);
    const refused = await reset(user, room.id);
    expect(refused.status).toBe(409);
    expect(await errorCode(refused)).toBe('conflict');
  });

  it('changes nothing for who does not own the room', async () => {
    const { room } = await host(2);
    const phone = await join(room.code, 1);
    await send(phone, { type: 'react', kind: 'clap' });
    await written(room.code, 1, 1);
    expect((await reset(await newUser(), room.id)).status).toBe(404);
    expect((await postJson(`/api/rooms/${room.id}/reset-metrics`, {})).status).toBe(401);
    const [sum] = await rows(room.code, 'SELECT SUM(count) AS n FROM reactions');
    expect(sum?.['n']).toBe(1);
  });
});

describe('a very long talk', () => {
  /** A full deck, the most links, and something in every window. */
  async function crowded(hours: number, extraMs: number) {
    const deck = makeDeck(120);
    deck.links = Array.from({ length: 200 }, (_, i) => ({
      id: `link-${i}`.padEnd(32, 'x'),
      slide: (i % 120) + 1,
      label: 'Ã'.repeat(120),
      url: `https://example.com/${i}`,
    }));
    const test = await openTestRoom(deck);
    const windows = hours * 360;
    await runInDurableObject(test.stub, (_room, state) => {
      for (let i = 0; i < windows; i += 1) {
        const bucket = start / 10_000 + i;
        state.storage.sql.exec(
          "INSERT INTO reactions (bucket, slide, kind, count) VALUES (?, ?, 'clap', 1000)",
          bucket,
          (i % 120) + 1,
        );
        state.storage.sql.exec(
          'INSERT INTO presence (bucket, connected, last) VALUES (?, ?, ?)',
          bucket,
          i === 7 ? 300 : 299,
          299,
        );
      }
    });
    await write({
      kind: 'set',
      path: `rooms/${test.roomId}`,
      data: { ownerUid: 'uid-1', code: test.code, status: 'live', rev: 1 },
    });
    now = start + hours * HOUR + extraMs;
    value(await test.stub.end(test.roomId));
    const full = await stored(test.roomId);
    // Well under the 1 MiB of a document, which the emulator enforces too.
    expect(new TextEncoder().encode(JSON.stringify(full)).byteLength).toBeLessThan(500_000);
    expect(reactionsOf(full).reduce((sum, count) => sum + count, 0)).toBe(windows * 1000);
    expect(Math.max(...connectedOf(full))).toBe(300);
    expect(full.slides).toHaveLength(120);
    expect(full.links).toHaveLength(200);
    return full;
  }

  it('keeps every window up to 8 hours', async () => {
    const full = await crowded(8, -1);
    expect(full.stepSeconds).toBe(10);
    expect(full.timeline).toHaveLength(2880);
  });

  it('joins windows past that', async () => {
    const full = await crowded(10, 0);
    expect(full.stepSeconds).toBe(20);
    expect(full.timeline).toHaveLength(1801);
    expect(full.timeline[1]).toEqual({ t: 20, reactions: 2000, connected: 299 });
  });
});
