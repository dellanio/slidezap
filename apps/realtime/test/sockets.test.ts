import { runInDurableObject } from 'cloudflare:test';
import { CLOSE, initialClient, PING, reduce, type PublicState } from '@slidezap/protocol';
import { describe, expect, it } from 'vitest';
import type { RoomDO } from '../src/room/RoomDO.js';
import { errorCode } from './helpers.js';
import {
  connect,
  connectDevice,
  fakeHash,
  join,
  nextBatch,
  openTestRoom,
  pid,
  sleep,
  upgrade,
  type TestRoom,
  type TestSocket,
} from './room-helpers.js';

describe('connecting', () => {
  it('sends the snapshot of the role at once', async () => {
    const room = await openTestRoom();
    const phone = await connect(room.code, 'audience');
    const snapshot = await phone.next('snapshot');
    expect(snapshot).toMatchObject({ seq: 0, state: { code: room.code, slide: 1 } });
    expect(Math.abs(Date.now() - snapshot.now)).toBeLessThan(5_000);
  });

  it.each([undefined, 'https://evil.example', 'http://localhost:8788'])(
    'refuses the origin %s',
    async (origin) => {
      const room = await openTestRoom();
      const response = await upgrade(`/ws/${room.code}/audience`, {
        origin: origin ?? 'null',
      });
      expect(response.status).toBe(403);
      expect(await errorCode(response)).toBe('forbidden');
    },
  );

  it('turns away the audience of a full room, counting open connections only', async () => {
    const room = await openTestRoom();
    await runInDurableObject<RoomDO, void>(room.stub, (instance) => {
      instance.audienceLimit = 2;
    });
    const one = await join(room.code, 1);
    await join(room.code, 2);
    // Screen and remote have their own places.
    await connectDevice(room, 'screen');

    const extra = await connect(room.code, 'audience');
    expect(await extra.closed()).toBe(CLOSE.full);
    expect(extra.messages).toEqual([]);

    one.ws.close(1000);
    await sleep(100);
    const next = await connect(room.code, 'audience');
    await next.next('snapshot');
  });
});

describe('bad input', () => {
  const invalid = (socket: TestSocket, times: number) => {
    for (let i = 0; i < times; i += 1) socket.ws.send('{"type":"nav","dir":"next"}');
  };

  it('closes after 10 invalid messages in a row', async () => {
    const room = await openTestRoom();
    const phone = await join(room.code, 1);
    invalid(phone, 9);
    await phone.settle();
    invalid(phone, 9);
    phone.ws.send('not json');
    expect(await phone.closed()).toBe(CLOSE.excess);
    expect((await (await join(room.code, 2)).next('snapshot')).state.slide).toBe(1);
  });

  it.each([
    ['a frame over 4 KB', JSON.stringify({ type: 'sync', pad: 'x'.repeat(4100) })],
    ['4 KB of multi-byte text', `"${'é'.repeat(2500)}"`],
  ])('closes on %s', async (_name, frame) => {
    const room = await openTestRoom();
    const phone = await join(room.code, 1);
    phone.ws.send(frame);
    expect(await phone.closed()).toBe(CLOSE.excess);
  });
});

async function talk(room: TestRoom) {
  const remote = await connectDevice(room, 'remote');
  const screen = await connectDevice(room, 'screen');
  const phone = await join(room.code, 1);
  return { remote, screen, phone };
}

describe('the stage', () => {
  it('adopts the slide the screen reached while offline', async () => {
    const { screen, phone, remote } = await talk(await openTestRoom());
    screen.send({ type: 'ready', cachedSlides: 6, offlineSlide: 4 });
    expect((await phone.next('delta')).patch.slide).toBe(4);
    expect((await remote.next('delta')).patch.slide).toBe(4);
    screen.send({ type: 'goto', slide: 2 });
    expect((await phone.next('delta', 2)).patch.slide).toBe(2);
    screen.send({ type: 'blackout', on: true });
    expect((await remote.next('delta', 3)).patch.blackout).toBe(true);
    expect((await phone.next('delta', 3)).patch.blackout).toBe(true);
    remote.send({ type: 'qrExpand', on: true });
    expect((await remote.next('delta', 4)).patch).toEqual({ qrExpanded: true });
    await phone.settle();
    // What the audience cannot see does not move its sequence.
    expect(phone.of('delta')).toHaveLength(3);
    expect(phone.of('delta').map((delta) => delta.seq)).toEqual([1, 2, 3]);
  });

  it('keeps the image of a paused slide away from the audience', async () => {
    const { remote, screen, phone } = await talk(await openTestRoom());
    remote.send({ type: 'share', on: false });
    remote.send({ type: 'goto', slide: 2 });
    await remote.settle();
    await phone.settle();
    const seen = () =>
      phone.messages.reduce(
        (client, message) => reduce(client, message, 0),
        initialClient<PublicState>(),
      ).state;
    expect(seen()?.slides.at(-1)).toMatchObject({
      n: 2,
      title: 'Title of slide 2',
      h1280: null,
      h1920: null,
    });
    expect(JSON.stringify(phone.messages)).not.toContain(fakeHash(2, 1280));
    expect(screen.of('snapshot')[0]?.state).toMatchObject({ totalSlides: 6 });

    remote.send({ type: 'share', on: true });
    await remote.settle();
    await phone.settle();
    expect(seen()?.slides.at(-1)?.h1280).toBe(fakeHash(2, 1280));
  });

  it('passes the pointer to the screen alone, about 20 times a second, without a sequence', async () => {
    const { remote, screen, phone } = await talk(await openTestRoom());
    for (let i = 0; i < 60; i += 1) {
      remote.send({ type: 'pointer', x: i / 100, y: 0.5, mode: 'spotlight' });
    }
    remote.send({ type: 'pointer', x: 0.9, y: 0.9, mode: 'laser', tap: true });
    remote.send({ type: 'pointer', off: true });
    await remote.settle();
    await screen.settle();
    await phone.settle();

    const moves = screen.of('pointer');
    expect(moves.length).toBeGreaterThanOrEqual(3);
    expect(moves.length).toBeLessThan(15);
    expect(moves.at(-2)).toEqual({ type: 'pointer', x: 0.9, y: 0.9, mode: 'laser', tap: true });
    expect(moves.at(-1)).toEqual({ type: 'pointer', off: true });
    expect(phone.of('pointer')).toEqual([]);
    expect(screen.of('delta')).toEqual([]);
  });
});

describe('metrics', () => {
  it('reach the remote only', async () => {
    const room = await openTestRoom();
    const { remote, screen, phone } = await talk(room);
    const second = await join(room.code, 1);
    phone.send({ type: 'react', kind: 'clap', count: 3 });
    await nextBatch();
    await nextBatch();

    // The same device on two connections is one person.
    expect(remote.of('metrics').at(-1)).toEqual({
      type: 'metrics',
      connected: 1,
      reactions10s: 3,
      screenOnline: true,
      screenPaired: true,
    });
    await join(room.code, 2);
    await nextBatch();
    expect(remote.of('metrics').at(-1)?.connected).toBe(2);
    second.ws.close(1000);
    expect(screen.of('metrics')).toEqual([]);
    expect(phone.of('metrics')).toEqual([]);
  });

  async function silence(room: TestRoom) {
    await runInDurableObject(room.stub, (_room, state) => {
      for (const ws of state.getWebSockets('screen')) {
        ws.serializeAttachment({ ...ws.deserializeAttachment(), seenAt: Date.now() - 60_000 });
      }
    });
  }

  it('report a screen that went silent, on the next ping of the remote', async () => {
    const room = await openTestRoom();
    const { remote, screen } = await talk(room);
    await nextBatch();
    expect(remote.of('metrics').at(-1)?.screenOnline).toBe(true);
    const sent = remote.of('metrics').length;

    await silence(room);
    await remote.settle();
    await nextBatch();
    expect(remote.of('metrics').at(-1)?.screenOnline).toBe(false);
    expect(remote.of('metrics')).toHaveLength(sent + 1);

    // Unchanged numbers are not sent again.
    await remote.settle();
    await nextBatch();
    expect(remote.of('metrics')).toHaveLength(sent + 1);

    // An automatic ping is a sign of life, although it never wakes the room.
    screen.ws.send(PING);
    await screen.next('pong');
    await remote.settle();
    await nextBatch();
    expect(remote.of('metrics').at(-1)?.screenOnline).toBe(true);
  });

  it('report a screen that closed its socket', async () => {
    const { remote, screen } = await talk(await openTestRoom());
    await nextBatch();
    screen.ws.close(1000);
    await nextBatch();
    await nextBatch();
    expect(remote.of('metrics').at(-1)).toMatchObject({ screenOnline: false, screenPaired: true });
  });

  it('tell a talk with no big screen from one that lost it', async () => {
    const room = await openTestRoom();
    const remote = await connectDevice(room, 'remote');
    expect(await remote.next('metrics')).toMatchObject({
      screenOnline: false,
      screenPaired: false,
    });
    await connectDevice(room, 'screen');
    await nextBatch();
    await nextBatch();
    expect(remote.of('metrics').at(-1)).toMatchObject({ screenOnline: true, screenPaired: true });
  });

  it('counts devices on the HTTP fallback', async () => {
    const room = await openTestRoom();
    const remote = await connectDevice(room, 'remote');
    await room.stub.audienceState(pid(5), null);
    await nextBatch();
    expect(remote.of('metrics').at(-1)?.connected).toBe(1);
  });
});
