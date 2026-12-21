import { LIMITS } from '@slidezap/protocol';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  dumpDatabase,
  newUser,
  openApiRoom,
  read,
  readyDeck,
  resetDatabase,
  roomOf,
} from './account-helpers.js';
import { errorCode } from './helpers.js';
import { freshIp, openTestRoom, postJson } from './room-helpers.js';

beforeEach(async () => {
  await resetDatabase();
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
    const room = await openTestRoom();
    await room.stub.end(room.roomId);
    expect((await flag(room.code, { reason: 'offensive' })).status).toBe(204);
    expect(await reports()).toHaveLength(1);
  });

  it('answers for a room that is not there as the rest of the public API does', async () => {
    const missing = await flag('ZZZZ', { reason: 'other' });
    expect(missing.status).toBe(404);
    expect(await errorCode(missing)).toBe('not_found');
    expect((await flag('0000', { reason: 'other' })).status).toBe(404);

    const room = await openTestRoom();
    await roomOf(room.code).destroy(room.roomId);
    const gone = await flag(room.code, { reason: 'other' });
    expect(gone.status).toBe(410);
    expect(await reports()).toEqual([]);
  });

  it('refuses a body it does not know', async () => {
    const room = await openTestRoom();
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
    const room = await openTestRoom();
    const ip = freshIp();
    const statuses = [];
    for (let i = 0; i < 6; i += 1) {
      statuses.push((await flag(room.code, { reason: 'other' }, ip)).status);
    }
    expect(statuses).toEqual([204, 204, 204, 204, 204, 429]);
    expect((await flag(room.code, { reason: 'other' })).status).toBe(204);
  });

  it('stops recording a room that was reported enough, with the same answer', async () => {
    const room = await openTestRoom();
    for (let i = 0; i < LIMITS.flagsPerRoom + 3; i += 1) {
      expect((await flag(room.code, { reason: 'other' })).status).toBe(204);
    }
    expect(await reports()).toHaveLength(LIMITS.flagsPerRoom);
  });
});
