import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { CLOSE, PING, PONG, WAKE_PING } from '@slidezap/protocol';
import { env } from 'cloudflare:workers';
import { describe, expect, it, vi } from 'vitest';
import type { RoomDO } from '../src/room/RoomDO.js';
import { retryDelay, type SummaryInput } from '../src/room/summary.js';
import { call, errorCode } from './helpers.js';
import {
  connect,
  connectDevice,
  freshIp,
  join,
  makeDeck,
  nextBatch,
  openTestRoom,
  pairCookie,
  pid,
  value,
  type TestRoom,
} from './room-helpers.js';
import { openRoom } from '../src/room/open.js';

const DAY = 24 * 60 * 60 * 1000;

function sql<T extends Record<string, SqlStorageValue>>(
  room: TestRoom,
  query: string,
  ...bindings: SqlStorageValue[]
) {
  return runInDurableObject(room.stub, (_room, state) =>
    state.storage.sql.exec<T>(query, ...bindings).toArray(),
  );
}

const timer = async (room: TestRoom, kind: string) =>
  (await sql<{ due_at: number }>(room, 'SELECT due_at FROM timers WHERE kind = ?', kind))[0]
    ?.due_at;

/** Brings a deadline to the past and fires the alarm, as time passing would. */
async function expire(room: TestRoom, kind: string): Promise<void> {
  await sql(room, 'UPDATE timers SET due_at = 0 WHERE kind = ?', kind);
  expect(await runDurableObjectAlarm(room.stub)).toBe(true);
}

/** A sink that fails the given number of times before it saves. */
function flakySink(failures: number) {
  const saved: SummaryInput[] = [];
  let calls = 0;
  const sink = {
    save: async (input: SummaryInput) => {
      calls += 1;
      if (calls <= failures) throw new Error('store is down');
      saved.push(input);
    },
  };
  return { sink, saved, calls: () => calls };
}

describe('hibernation', () => {
  it('[T8] keeps slide, votes, roles and sockets when the instance is discarded', async () => {
    const room = await openTestRoom();
    const remote = await connectDevice(room, 'remote');
    const screen = await connectDevice(room, 'screen');
    const one = await join(room.code, 1);
    const two = await join(room.code, 2);
    remote.send({ type: 'goto', slide: 3 });
    remote.send({ type: 'poll', open: true });
    await remote.settle();
    one.send({ type: 'vote', choice: 'up' });
    await one.settle();
    await nextBatch();
    const seq = one.of('delta').at(-1)?.seq as number;

    await evictDurableObject(room.stub);

    // Automatic pings are answered without waking the room.
    const pongs = one.of('pong').length;
    one.ws.send(PING);
    await one.next('pong', pongs + 1);
    expect(one.messages.at(-1)).toEqual(JSON.parse(PONG));

    two.send({ type: 'vote', choice: 'down' });
    await two.settle();
    one.send({ type: 'vote', choice: 'down' });
    await one.settle();
    await nextBatch();
    const after = one.of('delta').filter((delta) => delta.seq > seq);
    expect(after.map((delta) => delta.seq)).toEqual(after.map((_, i) => seq + i + 1));
    expect(after.at(-1)?.patch.poll).toMatchObject({ open: true, up: 0, down: 2 });

    // Roles survive: the audience still cannot drive, the remote still can.
    one.send({ type: 'nav', dir: 'next' });
    await one.settle();
    remote.send({ type: 'nav', dir: 'next' });
    expect((await screen.next('delta', screen.of('delta').length + 1)).patch.slide).toBe(4);

    const late = await join(room.code, 1);
    expect((await late.next('snapshot')).state).toMatchObject({
      slide: 4,
      poll: { slide: 3, up: 0, down: 2 },
    });
    expect(late.of('myVote')[0]?.choice).toBe('down');
  });

  it('[T8] sends a change whose batch was lost, and trusts the votes table', async () => {
    const room = await openTestRoom();
    const remote = await connectDevice(room, 'remote');
    remote.send({ type: 'poll', open: true });
    await remote.settle();
    const phone = await join(room.code, 1);
    // A vote that reached the table but not the stored score.
    await sql(room, "INSERT INTO votes (poll_id, pid, choice) VALUES (1, ?, 'up')", pid(7));

    await evictDurableObject(room.stub);
    phone.send({ type: 'sync' });
    await phone.settle();
    await nextBatch();
    expect(phone.of('delta').at(-1)?.patch.poll).toMatchObject({ up: 1, down: 0 });
  });
});

describe('the end of a talk', () => {
  it('[T8] sends the last delta, says goodbye and closes every socket with 4000', async () => {
    const room = await openTestRoom();
    const screenCookie = await pairCookie(room, 'screen');
    const screen = await connect(room.code, 'screen', { cookie: screenCookie });
    const remote = await connectDevice(room, 'remote');
    const phone = await join(room.code, 1);

    remote.send({ type: 'end' });
    for (const socket of [screen, remote, phone]) {
      expect(await socket.closed()).toBe(CLOSE.ended);
      expect(socket.of('delta').at(-1)?.patch.status).toBe('ended');
    }
    const [ended] = phone.of('ended');
    expect((ended?.linksUntil ?? 0) - Date.now()).toBeGreaterThan(7 * DAY - 60_000);

    for (const [role, cookie] of [
      ['audience', undefined],
      ['screen', screenCookie],
      ['remote', undefined],
    ] as const) {
      const socket = await connect(room.code, role, cookie ? { cookie } : {});
      expect(await socket.closed()).toBe(CLOSE.ended);
    }
    expect(await room.stub.startPairing(room.roomId, 'screen')).toEqual({
      ok: false,
      code: 'conflict',
    });
    expect(value(await room.stub.liveStatus(room.roomId))).toEqual({
      status: 'ended',
      screen: 'offline',
      remote: 'offline',
    });
  });

  it('[T8] saves the summary later when the permanent store is down', async () => {
    const room = await openTestRoom();
    const flaky = flakySink(2);
    await runInDurableObject<RoomDO, void>(room.stub, (instance) => {
      instance.sink = flaky.sink;
    });

    const before = Date.now();
    const summary = value(await room.stub.end(room.roomId));
    await vi.waitFor(async () => {
      expect(flaky.calls()).toBe(1);
      expect((await timer(room, 'summary')) ?? 0).toBeGreaterThanOrEqual(before + retryDelay(1));
    });

    await expire(room, 'summary');
    expect(flaky.calls()).toBe(2);
    expect((await timer(room, 'summary')) ?? 0).toBeGreaterThanOrEqual(before + retryDelay(2));
    await runInDurableObject(room.stub, async (_room, state) => {
      expect(await state.storage.getAlarm()).toBe(
        state.storage.sql.exec<{ due: number }>('SELECT MIN(due_at) AS due FROM timers').one().due,
      );
    });

    await expire(room, 'summary');
    expect(flaky.saved).toEqual([
      expect.objectContaining({
        roomId: room.roomId,
        ownerUid: 'uid-1',
        code: room.code,
        summary,
      }),
    ]);
    expect(await timer(room, 'summary')).toBeUndefined();
    expect(value(await room.stub.end(room.roomId))).toEqual(summary);
    expect(flaky.calls()).toBe(3);
  });

  it('retries after 1, 5 and 30 minutes, then every 6 hours', () => {
    expect([1, 2, 3, 4, 9].map(retryDelay).map((ms) => ms / 60_000)).toEqual([1, 5, 30, 360, 360]);
  });

  it('keeps the links page for 7 days and then answers gone', async () => {
    const room = await openTestRoom();
    value(await room.stub.end(room.roomId));
    const state = () => call(`/api/j/${room.code}/state`);
    expect((await state()).status).toBe(200);
    // The summary is written in the background; a room that still owes it is not erased.
    await vi.waitFor(async () => expect(await timer(room, 'summary')).toBeUndefined());

    await expire(room, 'links');

    const gone = await state();
    expect(gone.status).toBe(410);
    expect(await errorCode(gone)).toBe('gone');
    const socket = await connect(room.code, 'audience');
    expect(await socket.closed()).toBe(CLOSE.notFound);
    expect(await room.stub.liveStatus(room.roomId)).toEqual({ ok: false, code: 'gone' });
    expect(await room.stub.destroy(room.roomId)).toEqual({ ok: true, value: null });
    await runInDurableObject(room.stub, async (_room, storage) => {
      expect(await storage.storage.getAlarm()).toBeNull();
    });
  });

  it('erases a room on request, closing everyone, and frees the code', async () => {
    const room = await openTestRoom();
    const phone = await join(room.code, 1);
    value(await room.stub.destroy(room.roomId));
    expect(await phone.closed()).toBe(CLOSE.notFound);

    const ip = freshIp();
    // A code that did exist never counts as a guess.
    for (let i = 0; i < 25; i += 1) {
      const response = await call(`/api/j/${room.code}/state`, {
        headers: { 'CF-Connecting-IP': ip },
      });
      expect(response.status).toBe(410);
    }

    const roomId = crypto.randomUUID();
    const opened = await openRoom(env, { roomId, ownerUid: 'uid-2', deck: makeDeck(3) }, () => {
      return room.code;
    });
    expect(value(opened).code).toBe(room.code);
    const back = await join(room.code, 1);
    expect((await back.next('snapshot')).state).toMatchObject({ slide: 1, status: 'live' });
    expect(await sql(room, 'SELECT * FROM participants')).toHaveLength(1);
  });

  it('ends a room left alone for 7 days', async () => {
    const room = await openTestRoom();
    const before = Date.now();
    const due = (await timer(room, 'idle')) ?? 0;
    expect(due - before).toBeLessThanOrEqual(7 * DAY);
    expect(due - before).toBeGreaterThan(7 * DAY - 60_000);
    const remote = await connectDevice(room, 'remote');
    remote.send({ type: 'nav', dir: 'next' });
    await remote.settle();
    // Not moved again within the hour: each move costs a row and an alarm.
    expect(await timer(room, 'idle')).toBe(due);

    await expire(room, 'idle');
    expect(await remote.closed()).toBe(CLOSE.ended);
    expect(value(await room.stub.liveStatus(room.roomId)).status).toBe('ended');
    expect(await timer(room, 'idle')).toBeUndefined();
    expect(await timer(room, 'links')).toBeGreaterThan(Date.now());
  });

  it('wakes for the remote ping, which differs from the automatic one', () => {
    expect(WAKE_PING).not.toBe(PING);
    expect(JSON.parse(WAKE_PING)).toEqual(JSON.parse(PING));
  });
});

describe('drawing a code', () => {
  it('draws again while the code is taken, up to 5 times', async () => {
    const taken = await openTestRoom();
    const codes = [taken.code, taken.code, 'WXYZ'];
    const input = { roomId: crypto.randomUUID(), ownerUid: 'uid-1', deck: makeDeck() };
    expect(value(await openRoom(env, input, () => codes.shift() as string)).code).toBe('WXYZ');

    let draws = 0;
    const result = await openRoom(env, input, () => {
      draws += 1;
      return taken.code;
    });
    expect(result).toEqual({ ok: false, code: 'unavailable' });
    expect(draws).toBe(5);
  });
});
