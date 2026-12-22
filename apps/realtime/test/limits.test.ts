import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { CLOSE, LIMITS, ROOM_CEILINGS, WAKE_PING } from '@slidezap/protocol';
import { describe, expect, it } from 'vitest';
import type { RoomDO } from '../src/room/RoomDO.js';
import type { RoomLimits } from '../src/room/roster.js';
import { call, errorCode } from './helpers.js';
import {
  connect,
  connectDevice,
  join,
  nextBatch,
  openTestRoom,
  pid,
  postJson,
  sleep,
  value,
  type TestRoom,
  type TestSocket,
} from './room-helpers.js';

/** Counts the rows the room writes through SQL from now on. */
async function countRows(room: TestRoom): Promise<() => number> {
  let rows = 0;
  await runInDurableObject(room.stub, (_room, state) => {
    const { sql } = state.storage;
    const exec = sql.exec.bind(sql);
    sql.exec = ((query: string, ...bindings: unknown[]) => {
      const cursor = exec(query, ...bindings);
      rows += cursor.rowsWritten;
      return cursor;
    }) as typeof sql.exec;
  });
  return () => rows;
}

async function openPoll(room: TestRoom) {
  const remote = await connectDevice(room, 'remote');
  remote.send({ type: 'poll', open: true });
  await remote.settle();
  return remote;
}

const choice = (i: number) => (i % 2 ? 'up' : 'down');

describe('what one device can make a room write', () => {
  it('stays small however fast it changes its vote, on either path', async () => {
    const room = await openTestRoom();
    await openPoll(room);
    const phone = await join(room.code, 1);
    await join(room.code, 2);
    await nextBatch();
    const rows = await countRows(room);

    for (let i = 0; i < 200; i += 1) phone.send({ type: 'vote', choice: choice(i) });
    await nextBatch();
    const overSocket = rows();
    for (let i = 0; i < 100; i += 1) {
      await postJson(`/api/j/${room.code}/vote`, { pid: pid(2), choice: choice(i) });
    }
    await nextBatch();
    await nextBatch();
    expect(overSocket).toBeLessThan(30);
    expect(rows() - overSocket).toBeLessThan(30);
  });
});

const lower = (room: TestRoom, limits: Partial<RoomLimits>) =>
  runInDurableObject<RoomDO, void>(room.stub, (instance) => {
    Object.assign(instance.limits, limits);
  });

const sql = <T extends Record<string, SqlStorageValue>>(room: TestRoom, query: string) =>
  runInDurableObject(room.stub, (_room, state) => state.storage.sql.exec<T>(query).toArray());

async function score(room: TestRoom) {
  await nextBatch();
  const response = await call(`/api/j/${room.code}/state`);
  const { state } = await response.json<{ state: { poll: { up: number; down: number } | null } }>();
  return state.poll && { up: state.poll.up, down: state.poll.down };
}

const httpVote = (room: TestRoom, device: number, vote: 'up' | 'down') =>
  postJson(`/api/j/${room.code}/vote`, { pid: pid(device), choice: vote });

/** Sends a vote and waits for the answer, which says what stands. */
async function vote(phone: TestSocket, wanted: 'up' | 'down') {
  const answers = phone.of('myVote').length;
  phone.send({ type: 'vote', choice: wanted });
  return (await phone.next('myVote', answers + 1)).choice;
}

describe('messages of the audience', () => {
  const sendMany = (phone: TestSocket, frame: string, times: number) => {
    for (let i = 0; i < times; i += 1) phone.ws.send(frame);
  };

  it.each([
    ['sync', '{"type":"sync"}', 'snapshot'],
    ['a ping that wakes the room', WAKE_PING, 'pong'],
  ] as const)(
    'answers a burst of %s, drops the rest and then closes',
    async (_name, frame, type) => {
      const room = await openTestRoom();
      const phone = await join(room.code, 1);
      const before = phone.of(type).length;
      sendMany(phone, frame, 500);

      expect(await phone.closed()).toBe(CLOSE.excess);
      const answered = phone.of(type).length - before;
      expect(answered).toBeGreaterThanOrEqual(ROOM_CEILINGS.audienceMessageBurst - 2);
      expect(answered).toBeLessThan(ROOM_CEILINGS.audienceMessageBurst + 5);
    },
  );

  it('forgets past excess once the phone has been quiet', async () => {
    const room = await openTestRoom();
    const phone = await join(room.code, 1);
    const over = () => sendMany(phone, '{"type":"sync"}', ROOM_CEILINGS.audienceMessageBurst + 30);
    over();
    await sleep(300);
    // As after a quiet minute: the allowance is whole again.
    await runInDurableObject(room.stub, (_room, state) => {
      for (const ws of state.getWebSockets('audience')) {
        const attachment = ws.deserializeAttachment();
        attachment.frames.updatedAt -= 60_000;
        ws.serializeAttachment(attachment);
      }
    });
    over();
    await sleep(300);
    expect(phone.closeCode).toBeNull();
  });

  it('does not hold back the remote', async () => {
    const room = await openTestRoom();
    const remote = await connectDevice(room, 'remote');
    sendMany(remote, WAKE_PING, 200);
    await remote.next('pong', 200);
  });
});

describe('changing a vote', () => {
  it('takes a few changes at once, answers the rest with what stands, then takes one', async () => {
    const room = await openTestRoom();
    await openPoll(room);
    const phone = await join(room.code, 1);

    expect(await vote(phone, 'up')).toBe('up');
    expect(await vote(phone, 'down')).toBe('down');
    expect(await vote(phone, 'up')).toBe('up');
    expect(await vote(phone, 'down')).toBe('up');
    const overHttp = await httpVote(room, 1, 'down');
    expect(overHttp.status).toBe(429);
    expect(await errorCode(overHttp)).toBe('rate_limited');
    // Repeating what stands is not a change.
    expect((await httpVote(room, 1, 'up')).status).toBe(204);
    expect(await score(room)).toEqual({ up: 1, down: 0 });

    await sleep(ROOM_CEILINGS.voteRefillMs);
    expect(await vote(phone, 'down')).toBe('down');
    expect(await score(room)).toEqual({ up: 0, down: 1 });
  });

  it('stops at the ceiling of the poll, even after a restart, and never a first vote', async () => {
    const room = await openTestRoom();
    const remote = await openPoll(room);
    await lower(room, { voteChangesPerPoll: 1 });
    const one = await join(room.code, 1);
    expect(await vote(one, 'up')).toBe('up');
    expect(await vote(one, 'down')).toBe('down');
    await nextBatch();

    await evictDurableObject(room.stub);
    await lower(room, { voteChangesPerPoll: 1 });

    expect(await vote(one, 'up')).toBe('down');
    const two = await join(room.code, 2);
    expect(await vote(two, 'up')).toBe('up');
    expect(await score(room)).toEqual({ up: 1, down: 1 });

    remote.send({ type: 'poll', open: false });
    remote.send({ type: 'poll', open: true });
    await remote.settle();
    expect(await vote(one, 'up')).toBe('up');
    expect(await vote(one, 'down')).toBe('down');
  });
});

describe('the ceiling of devices in a room', () => {
  const count = async (room: TestRoom) =>
    (await sql<{ n: number }>(room, 'SELECT COUNT(*) AS n FROM participants'))[0]?.n;

  it.each([
    ['in all', { participants: 2 }],
    ['per minute', { newParticipantsPerMinute: 2 }],
  ] as const)(
    '%s leaves a phone following, uncounted and writing nothing',
    async (_name, limit) => {
      const room = await openTestRoom();
      const remote = await openPoll(room);
      await lower(room, limit);
      await join(room.code, 1);
      await join(room.code, 2);
      await nextBatch();
      // What the room knows survives it being discarded.
      await evictDurableObject(room.stub);
      await lower(room, limit);
      const rows = await countRows(room);

      const extra = await join(room.code, 3);
      expect((await extra.next('snapshot')).state.slide).toBe(1);
      expect(await vote(extra, 'up')).toBeNull();
      extra.send({ type: 'clickLink', linkId: 'l1' });
      extra.send({ type: 'react', kind: 'clap' });
      await extra.settle();
      expect((await httpVote(room, 4, 'up')).status).toBe(429);
      for (const action of [
        ['click', { pid: pid(4), linkId: 'l1' }],
        ['react', { pid: pid(4), kind: 'clap', count: 1 }],
      ] as const) {
        expect((await postJson(`/api/j/${room.code}/${action[0]}`, action[1])).status).toBe(204);
      }
      expect((await call(`/api/j/${room.code}/state?pid=${pid(4)}`)).status).toBe(200);
      await nextBatch();
      // Only the idle deadline and the like may be written, never anything about these two.
      expect(rows()).toBeLessThanOrEqual(1);
      expect(extra.of('burst')).toEqual([]);
      expect(remote.of('metrics').at(-1)?.connected).toBe(2);
      expect(await count(room)).toBe(2);

      remote.send({ type: 'goto', slide: 2 });
      expect((await extra.next('delta')).patch.slide).toBe(2);
      expect(value(await room.stub.end(room.roomId))).toMatchObject({
        uniqueDevices: 2,
        reactionsTotal: 0,
        openedLinkPct: 0,
      });
    },
  );

  it('lets a phone in once the minute has passed', async () => {
    const room = await openTestRoom();
    await lower(room, { newParticipantsPerMinute: 1 });
    await join(room.code, 1);
    const late = await join(room.code, 2);
    expect(await count(room)).toBe(1);
    await runInDurableObject(room.stub, (_room, state) => {
      state.storage.sql.exec('UPDATE participants SET first_at = first_at - 60000');
    });
    await evictDurableObject(room.stub);
    await lower(room, { newParticipantsPerMinute: 1 });

    late.send({ type: 'clickLink', linkId: 'l1' });
    await late.settle();
    expect(await count(room)).toBe(2);
  });

  it('fits twice a full room arriving within a minute', async () => {
    const room = await openTestRoom();
    await runInDurableObject<RoomDO, void>(room.stub, (instance) => {
      const limits = instance.limits;
      expect(limits.newParticipantsPerMinute).toBeGreaterThanOrEqual(2 * LIMITS.audiencePerRoom);
      expect(limits.participants).toBeGreaterThanOrEqual(10 * LIMITS.audiencePerRoom);
    });
  });
});

describe('a full room', () => {
  const small = (room: TestRoom) =>
    runInDurableObject<RoomDO, void>(room.stub, (instance) => {
      instance.audienceLimit = 2;
    });

  /** As if every socket had connected that long ago. */
  const age = (room: TestRoom, ms: number) =>
    runInDurableObject(room.stub, (_room, state) => {
      for (const ws of state.getWebSockets('audience')) {
        const attachment = ws.deserializeAttachment();
        ws.serializeAttachment({ ...attachment, connectedAt: attachment.connectedAt - ms });
      }
    });

  it('gives the places of sockets that never said hello to phones that arrive', async () => {
    const room = await openTestRoom();
    await small(room);
    const silent = await connect(room.code, 'audience');
    await silent.next('snapshot');
    const phone = await join(room.code, 1);

    const early = await connect(room.code, 'audience');
    expect(await early.closed()).toBe(CLOSE.full);
    await age(room, ROOM_CEILINGS.helloTimeoutMs);

    const late = await join(room.code, 2);
    expect((await late.next('snapshot')).state.slide).toBe(1);
    expect(await silent.closed()).toBe(CLOSE.excess);
    // The phone that did say hello keeps its place, however old.
    await phone.settle();
    expect(phone.closeCode).toBeNull();
    const extra = await connect(room.code, 'audience');
    expect(await extra.closed()).toBe(CLOSE.full);
  });

  it('leaves silent sockets alone while there is still room', async () => {
    const room = await openTestRoom();
    const silent = await connect(room.code, 'audience');
    await silent.next('snapshot');
    await age(room, 60_000);
    await join(room.code, 1);
    expect(silent.closeCode).toBeNull();
  });
});

describe('a talk that is over', () => {
  it('keeps no speaker notes in the room', async () => {
    const room = await openTestRoom();
    // Read every table, but never turn a schema identifier into executable SQL.
    const queries = [
      'SELECT * FROM clicks',
      'SELECT * FROM deck',
      'SELECT * FROM meta',
      'SELECT * FROM pairing',
      'SELECT * FROM participants',
      'SELECT * FROM polls',
      'SELECT * FROM presence',
      'SELECT * FROM quiz_answers',
      'SELECT * FROM quiz_players',
      'SELECT * FROM quiz_state',
      'SELECT * FROM reactions',
      'SELECT * FROM room',
      'SELECT * FROM slide_time',
      'SELECT * FROM timers',
      'SELECT * FROM tokens',
      'SELECT * FROM votes',
    ];
    const dump = () =>
      runInDurableObject(room.stub, (_room, state) => {
        const { sql: db, kv } = state.storage;
        const tables = db
          .exec<{ name: string }>(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\'",
          )
          .toArray();
        // Fail if a migration adds storage that the privacy check would miss.
        expect(tables.map(({ name }) => name).sort()).toEqual(
          queries.map((query) => query.slice('SELECT * FROM '.length)),
        );
        return JSON.stringify([queries.map((query) => db.exec(query).toArray()), [...kv.list()]]);
      });
    expect(await dump()).toContain('SECRET-NOTE');

    value(await room.stub.end(room.roomId));

    expect(await dump()).not.toContain('SECRET-NOTE');
    // The links page still has its slides and links.
    expect((await call(`/api/j/${room.code}/state`)).status).toBe(200);
  });
});
