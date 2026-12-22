import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { LIMITS, ROOM_CEILINGS, type FlagReason } from '@slidezap/protocol';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  dumpDatabase,
  newUser,
  openApiRoom,
  read,
  readyDeck,
  resetDatabase,
  roomOf,
  write,
} from './account-helpers.js';
import { errorCode } from './helpers.js';
import {
  freshIp,
  makeDeck,
  openTestRoom,
  postJson,
  steadyMinute,
  type TestRoom,
} from './room-helpers.js';

/*
 * An owner of its own for each test: other files leave saves of `uid-1` half done, which the
 * emulator keeps locked for a while.
 */
let owner = '';
const setOwner = (status: 'active' | 'deleting') =>
  write({ kind: 'set', path: `users/${owner}`, data: { status, rev: 1 } });
const openOwnedRoom = () => openTestRoom(makeDeck(), owner);

beforeEach(async () => {
  await resetDatabase();
  owner = `flag-${crypto.randomUUID()}`;
  await setOwner('active');
});

const flag = (code: string, body: unknown, ip = freshIp()) =>
  postJson(`/api/j/${code}/flag`, body, ip);

async function reports(): Promise<Record<string, unknown>[]> {
  const paths = [...(await dumpDatabase()).keys()].filter((path) =>
    path.startsWith('abuseReports/'),
  );
  return Promise.all(paths.map(async (path) => (await read(path)) as Record<string, unknown>));
}

describe('POST /api/j/:code/flag', () => {
  it('records the report against the owner and nothing about who sent it', async () => {
    const user = await newUser();
    const room = await openApiRoom(user, (await readyDeck(user)).id);
    const ip = freshIp();

    const response = await flag(
      room.code.toLowerCase(),
      { reason: 'phishing', details: '  A fake login  ' },
      ip,
    );

    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
    expect(await reports()).toEqual([
      {
        roomId: room.id,
        code: room.code,
        ownerUid: user.uid,
        reason: 'phishing',
        details: 'A fake login',
        status: 'open',
        createdAt: expect.any(Date),
      },
    ]);
    expect(JSON.stringify([...(await dumpDatabase()).values()])).not.toContain(ip);
  });

  it('takes a report about the links page of an ended talk', async () => {
    const room = await openOwnedRoom();
    await room.stub.end(room.roomId);
    expect((await flag(room.code, { reason: 'offensive' })).status).toBe(204);
    expect(await reports()).toHaveLength(1);
  });

  it('answers for a room that is not there as the rest of the public API does', async () => {
    const missing = await flag('ZZZZ', { reason: 'other' });
    expect(missing.status).toBe(404);
    expect(await errorCode(missing)).toBe('not_found');
    expect((await flag('0000', { reason: 'other' })).status).toBe(404);

    const room = await openOwnedRoom();
    await roomOf(room.code).destroy(room.roomId);
    const gone = await flag(room.code, { reason: 'other' });
    expect(gone.status).toBe(410);
    expect(await reports()).toEqual([]);
  });

  it('refuses a body it does not know', async () => {
    const room = await openOwnedRoom();
    for (const body of [
      {},
      { reason: 'spam' },
      { reason: 'other', details: 'x'.repeat(LIMITS.flagDetails + 1) },
      { reason: 'other', email: 'someone@example.com' },
    ]) {
      const response = await flag(room.code, body);
      expect(await errorCode(response)).toBe('invalid_input');
    }
    expect(await reports()).toEqual([]);
  });

  it('limits each address without holding back the others', async () => {
    const room = await openOwnedRoom();
    const ip = freshIp();
    const statuses = [];
    await steadyMinute();
    for (let i = 0; i < 6; i += 1) {
      statuses.push((await flag(room.code, { reason: 'other' }, ip)).status);
    }
    expect(statuses).toEqual([204, 204, 204, 204, 204, 429]);
    expect((await flag(room.code, { reason: 'other' })).status).toBe(204);
  });

  /** As if the room had been reported this long ago. */
  const age = (room: TestRoom, ms: number) =>
    runInDurableObject(room.stub, (_room, state) => {
      const log = state.storage.kv.get<{ windows: Record<string, { since: number }> }>('flags');
      for (const window of Object.values(log?.windows ?? {})) window.since -= ms;
      state.storage.kv.put('flags', log);
    });

  const report = async (room: TestRoom, reason: FlagReason, times: number) => {
    for (let i = 0; i < times; i += 1) {
      expect((await flag(room.code, { reason })).status).toBe(204);
    }
  };

  it('records each reason so often a day, with the same answer past that', async () => {
    const room = await openOwnedRoom();
    await report(room, 'other', ROOM_CEILINGS.flagsPerReasonPerDay + 3);
    expect(await reports()).toHaveLength(ROOM_CEILINGS.flagsPerReasonPerDay);
    // One reason used up does not silence the others.
    await report(room, 'phishing', 1);
    expect(await reports()).toHaveLength(ROOM_CEILINGS.flagsPerReasonPerDay + 1);

    await evictDurableObject(room.stub);
    await report(room, 'other', 1);
    expect(await reports()).toHaveLength(ROOM_CEILINGS.flagsPerReasonPerDay + 1);

    await age(room, 24 * 3_600_000);
    await report(room, 'other', 1);
    expect(await reports()).toHaveLength(ROOM_CEILINGS.flagsPerReasonPerDay + 2);
  });

  it('records no more than its total for one room', async () => {
    const room = await openOwnedRoom();
    await runInDurableObject(room.stub, (_room, state) => {
      state.storage.kv.put('flags', { total: ROOM_CEILINGS.flagsPerRoom - 1, windows: {} });
    });
    await report(room, 'other', 1);
    await report(room, 'phishing', 1);
    expect(await reports()).toHaveLength(1);
  });

  it('records nothing about an account that is being deleted or is gone', async () => {
    const room = await openOwnedRoom();
    await setOwner('deleting');
    await report(room, 'other', 1);
    await write({ kind: 'delete', path: `users/${owner}` });
    await report(room, 'phishing', 1);
    expect(await reports()).toEqual([]);
  });
});
