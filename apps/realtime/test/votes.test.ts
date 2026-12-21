import { describe, expect, it } from 'vitest';
import { call, errorCode } from './helpers.js';
import {
  connect,
  connectDevice,
  freshIp,
  join,
  nextBatch,
  openTestRoom,
  pid,
  postJson,
  value,
  type TestRoom,
  type TestSocket,
} from './room-helpers.js';

async function score(room: TestRoom) {
  await nextBatch();
  const response = await call(`/api/j/${room.code}/state`);
  const { state } = await response.json<{ state: { poll: { up: number; down: number } | null } }>();
  return state.poll && { up: state.poll.up, down: state.poll.down };
}

async function poll(remote: TestSocket, open: boolean) {
  remote.send({ type: 'poll', open });
  await remote.settle();
}

const vote = (room: TestRoom, device: number, choice: 'up' | 'down') =>
  postJson(`/api/j/${room.code}/vote`, { pid: pid(device), choice });

describe('votes', () => {
  it('[T7] does not count a device twice when it reconnects', async () => {
    const room = await openTestRoom();
    await poll(await connectDevice(room, 'remote'), true);

    const first = await join(room.code, 1);
    first.send({ type: 'vote', choice: 'up' });
    expect(await first.next('myVote', 2)).toMatchObject({ pollId: 1, choice: 'up' });
    first.ws.close(1000);

    const again = await join(room.code, 1);
    expect(again.of('myVote')[0]).toEqual({ type: 'myVote', pollId: 1, choice: 'up' });
    again.send({ type: 'vote', choice: 'up' });
    await again.settle();
    expect(await score(room)).toEqual({ up: 1, down: 0 });

    again.send({ type: 'vote', choice: 'down' });
    await again.settle();
    expect(await score(room)).toEqual({ up: 0, down: 1 });
  });

  it('[T7] starts from zero when the poll is opened again', async () => {
    const room = await openTestRoom();
    const remote = await connectDevice(room, 'remote');
    await poll(remote, true);
    const phone = await join(room.code, 1);
    phone.send({ type: 'vote', choice: 'up' });
    await phone.settle();

    await poll(remote, false);
    phone.send({ type: 'vote', choice: 'down' });
    await phone.settle();
    expect(phone.of('myVote').at(-1)).toEqual({ type: 'myVote', pollId: 1, choice: 'up' });
    expect(await score(room)).toEqual({ up: 1, down: 0 });

    await poll(remote, true);
    expect(await score(room)).toEqual({ up: 0, down: 0 });
    phone.send({ type: 'vote', choice: 'down' });
    await phone.settle();
    expect(phone.of('myVote').at(-1)).toEqual({ type: 'myVote', pollId: 2, choice: 'down' });
    expect(await score(room)).toEqual({ up: 0, down: 1 });
  });

  it('[T7] counts one vote for the same device over HTTP, WebSocket and two connections', async () => {
    const room = await openTestRoom();
    await poll(await connectDevice(room, 'remote'), true);
    const one = await join(room.code, 1);
    const two = await join(room.code, 1);

    expect((await vote(room, 1, 'up')).status).toBe(204);
    one.send({ type: 'vote', choice: 'up' });
    two.send({ type: 'vote', choice: 'up' });
    await one.settle();
    await two.settle();
    expect(await score(room)).toEqual({ up: 1, down: 0 });
  });

  it('ignores votes, reactions and clicks before hello', async () => {
    const room = await openTestRoom();
    const remote = await connectDevice(room, 'remote');
    await poll(remote, true);
    const silent = await connect(room.code, 'audience');
    silent.send({ type: 'vote', choice: 'up' });
    silent.send({ type: 'react', kind: 'clap' });
    silent.send({ type: 'clickLink', linkId: 'l1' });
    await silent.settle();
    await nextBatch();

    expect(silent.of('myVote')).toEqual([]);
    expect(silent.of('burst')).toEqual([]);
    expect(await score(room)).toEqual({ up: 0, down: 0 });
    expect(value(await room.stub.end(room.roomId))).toMatchObject({
      uniqueDevices: 0,
      reactionsTotal: 0,
      openedLinkPct: 0,
    });
  });

  it('keeps the first id a connection announced', async () => {
    const room = await openTestRoom();
    await poll(await connectDevice(room, 'remote'), true);
    const phone = await join(room.code, 1);
    phone.send({ type: 'vote', choice: 'up' });
    phone.send({ type: 'hello', participantId: pid(2) });
    phone.send({ type: 'vote', choice: 'up' });
    await phone.settle();
    expect(await score(room)).toEqual({ up: 1, down: 0 });
  });
});

describe('reactions', () => {
  it('are grouped, limited per connection and filtered by the deck', async () => {
    const room = await openTestRoom();
    const phone = await join(room.code, 1);
    const other = await join(room.code, 2);
    phone.send({ type: 'react', kind: 'clap', count: 5 });
    phone.send({ type: 'react', kind: 'clap', count: 5 });
    phone.send({ type: 'react', kind: 'wow' });
    await phone.settle();

    expect(await other.next('burst')).toEqual({ type: 'burst', counts: { clap: 5 } });
    await nextBatch();
    expect(other.of('burst')).toHaveLength(1);
  });

  it('are limited per device over HTTP', async () => {
    const room = await openTestRoom();
    const phone = await join(room.code, 1);
    const react = () =>
      postJson(`/api/j/${room.code}/react`, { pid: pid(9), kind: 'heart', count: 5 });
    expect((await react()).status).toBe(204);
    expect((await react()).status).toBe(204);
    await nextBatch();
    expect(phone.of('burst').map((m) => m.counts)).toEqual([{ heart: 5 }]);
  });

  it('ride inside a delta that was already waiting', async () => {
    const room = await openTestRoom();
    const remote = await connectDevice(room, 'remote');
    await poll(remote, true);
    const phone = await join(room.code, 1);
    await nextBatch();
    const before = phone.of('delta').length;

    phone.send({ type: 'vote', choice: 'up' });
    phone.send({ type: 'react', kind: 'clap' });
    const delta = await phone.next('delta', before + 1);
    expect(delta.patch.poll).toMatchObject({ up: 1 });
    expect(delta.burst).toEqual({ clap: 1 });
    await nextBatch();
    expect(phone.of('burst')).toEqual([]);
  });
});

describe('HTTP fallback', () => {
  it('answers 304 when there is nothing new and counts who asks', async () => {
    const room = await openTestRoom();
    const state = (query: string) => call(`/api/j/${room.code}/state${query}`);

    const first = await state(`?pid=${pid(1)}`);
    expect(first.status).toBe(200);
    expect(first.headers.get('cache-control')).toBe('no-store');
    const { seq, now } = await first.json<{ seq: number; now: number }>();
    expect(Math.abs(Date.now() - now)).toBeLessThan(5_000);
    expect((await state(`?pid=${pid(1)}&since=${seq}`)).status).toBe(304);

    const remote = await connectDevice(room, 'remote');
    remote.send({ type: 'goto', slide: 2 });
    await remote.settle();
    const changed = await state(`?pid=${pid(1)}&since=${seq}`);
    expect(await changed.json()).toMatchObject({ seq: seq + 1, state: { slide: 2 } });

    expect(value(await room.stub.end(room.roomId)).uniqueDevices).toBe(1);
  });

  it.each(['?pid=abc', '?since=-1', '?since=1.5'])('refuses %s', async (query) => {
    const room = await openTestRoom();
    const response = await call(`/api/j/${room.code}/state${query}`);
    expect(await errorCode(response)).toBe('invalid_input');
  });

  it.each([
    ['vote', { pid: pid(1), choice: 'maybe' }],
    ['react', { pid: pid(1), kind: 'clap', count: 6 }],
    ['click', { pid: 'x', linkId: 'l1' }],
  ])('validates the body of %s', async (action, body) => {
    const room = await openTestRoom();
    const response = await postJson(`/api/j/${room.code}/${action}`, body);
    expect(await errorCode(response)).toBe('invalid_input');
  });

  it('takes 50 devices a minute, and not one more', async () => {
    const room = await openTestRoom();
    const ip = freshIp();
    const state = (query: string) =>
      call(`/api/j/${room.code}/state${query}`, { headers: { 'CF-Connecting-IP': ip } });

    for (let device = 1; device <= 50; device += 1) {
      expect((await state(`?pid=${pid(device)}`)).status).toBe(200);
    }
    const extra = await state(`?pid=${pid(51)}`);
    expect(extra.status).toBe(429);
    expect(await errorCode(extra)).toBe('rate_limited');
    expect((await vote(room, 51, 'up')).status).toBe(429);
    expect((await state(`?pid=${pid(1)}`)).status).toBe(200);
    expect((await state('')).status).toBe(200);

    // The links page is not capped and does not count.
    value(await room.stub.end(room.roomId));
    expect((await state(`?pid=${pid(51)}`)).status).toBe(200);
    expect((await vote(room, 51, 'up')).status).toBe(204);
  });
});
