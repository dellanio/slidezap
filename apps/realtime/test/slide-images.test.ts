/* The experimental push of slide images over the audience socket. */
import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import type { RoomDeck } from '@slidezap/protocol';
import { describe, expect, it, vi } from 'vitest';
import { imagesOverSocket } from '../src/env.js';
import { imageHash } from '../src/lib/crypto.js';
import type { LoadImage } from '../src/room/images.js';
import type { RoomDO } from '../src/room/RoomDO.js';
import {
  connect,
  connectDevice,
  join,
  makeDeck,
  nextBatch,
  openTestRoom,
  sleep,
  type TestRoom,
  type TestSocket,
} from './room-helpers.js';

/** A room whose 1280 images really exist in the deck, under their real hashes. */
async function openImageRoom(push = true, slides = 4) {
  const deck: RoomDeck = { ...makeDeck(slides), deckId: `deck-${crypto.randomUUID()}` };
  const store = env.DECK.get(env.DECK.idFromName(deck.deckId));
  for (const slide of deck.slides) {
    const data = new TextEncoder().encode(`image of slide ${slide.n}`).buffer as ArrayBuffer;
    slide.h1280 = await imageHash(data);
    await store.put({ n: slide.n, size: 1280, hash: slide.h1280, data });
  }
  const room = await openTestRoom(deck);
  const reads: string[] = [];
  await control(room, (real) => {
    return async (deckId, hash) => {
      reads.push(hash);
      return real(deckId, hash);
    };
  });
  if (push) {
    await runInDurableObject<RoomDO, void>(room.stub, (instance) => {
      instance.images.enabled = true;
    });
  }
  const hash = (n: number) => deck.slides[n - 1]?.h1280 as string;
  return { room, deck, reads, hash };
}

/** Replaces the loader of the room with one built around it. */
function control(room: TestRoom, wrap: (real: LoadImage) => LoadImage) {
  return runInDurableObject<RoomDO, void>(room.stub, (instance) => {
    instance.images.load = wrap(instance.images.load);
  });
}

/** The hash a frame says it carries, checked against the bytes after it. */
async function frameHash(frame: ArrayBuffer): Promise<string> {
  const named = Array.from(new Uint8Array(frame, 0, 16), (b) => b.toString(16).padStart(2, '0'));
  expect(await imageHash(frame.slice(16))).toBe(named.join(''));
  return named.join('');
}

const hashes = (socket: TestSocket) => Promise.all(socket.frames.map(frameHash));

async function frames(socket: TestSocket, count: number): Promise<string[]> {
  await vi.waitFor(() => expect(socket.frames.length).toBeGreaterThanOrEqual(count), {
    timeout: 4000,
    interval: 10,
  });
  return hashes(socket);
}

/** Time for a frame that should not exist to show up. */
async function quiet(socket: TestSocket): Promise<void> {
  await socket.settle();
  await sleep(100);
}

describe('the switch', () => {
  it('is off unless the variable says on', () => {
    for (const value of [undefined, 'off', '', 'ON', 'true', '1']) {
      expect(imagesOverSocket({ ...env, IMAGES_OVER_WS: value }), String(value)).toBe(false);
    }
    expect(imagesOverSocket({ ...env, IMAGES_OVER_WS: 'on' })).toBe(true);
    // What the deployed configuration says.
    expect(env.IMAGES_OVER_WS).toBe('off');
  });

  it('off: no binary frame, nothing said about it, and the deck is not read', async () => {
    const { room, reads } = await openImageRoom(false);
    const remote = await connectDevice(room, 'remote');
    const phone = await join(room.code, 1);
    remote.send({ type: 'nav', dir: 'next' });
    await phone.next('delta');
    await quiet(phone);
    expect(phone.frames).toEqual([]);
    expect(await phone.next('snapshot')).not.toHaveProperty('images');
    expect(reads).toEqual([]);
  });
});

describe('images over the audience socket', () => {
  it('sends the current slide on arrival and at each change, read once for everyone', async () => {
    const { room, reads, hash } = await openImageRoom();
    const remote = await connectDevice(room, 'remote');
    const screen = await connectDevice(room, 'screen');
    const one = await join(room.code, 1);
    const two = await join(room.code, 2);
    expect((await one.next('snapshot')).images).toBe('ws');
    expect(await frames(one, 1)).toEqual([hash(1)]);
    expect(await frames(two, 1)).toEqual([hash(1)]);
    expect(one.arrivals.indexOf('snapshot')).toBeLessThan(one.arrivals.indexOf('binary'));

    remote.send({ type: 'nav', dir: 'next' });
    expect(await frames(one, 2)).toEqual([hash(1), hash(2)]);
    expect(await frames(two, 2)).toEqual([hash(1), hash(2)]);
    expect(one.arrivals.lastIndexOf('delta')).toBeLessThan(one.arrivals.lastIndexOf('binary'));
    expect(reads).toEqual([hash(1), hash(2)]);

    // Only the audience, and only the audience is told.
    for (const socket of [screen, remote]) {
      await quiet(socket);
      expect(socket.frames).toEqual([]);
      expect(await socket.next('snapshot')).not.toHaveProperty('images');
    }

    // A phone that comes late, or comes back, gets the current one and nothing else.
    const late = await join(room.code, 3);
    expect(await frames(late, 1)).toEqual([hash(2)]);
    await quiet(late);
    expect(late.frames).toHaveLength(1);
    expect(reads).toEqual([hash(1), hash(2)]);
  });

  it('sends no image again when something else changes', async () => {
    const { room } = await openImageRoom();
    const remote = await connectDevice(room, 'remote');
    const phone = await join(room.code, 1);
    await frames(phone, 1);
    remote.send({ type: 'poll', open: true });
    await remote.settle();
    phone.send({ type: 'vote', choice: 'up' });
    remote.send({ type: 'qrExpand', on: true });
    await nextBatch();
    await quiet(phone);
    expect(phone.frames).toHaveLength(1);
  });

  it('never sends a withheld image, and sends it once it is shared', async () => {
    const { room, reads, hash } = await openImageRoom();
    const remote = await connectDevice(room, 'remote');
    const phone = await join(room.code, 1);
    await frames(phone, 1);

    remote.send({ type: 'share', on: false });
    remote.send({ type: 'nav', dir: 'next' });
    await remote.settle();
    await quiet(phone);
    const paused = await join(room.code, 2);
    await quiet(paused);
    expect(phone.frames).toHaveLength(1);
    expect(paused.frames).toEqual([]);
    expect(reads).toEqual([hash(1)]);

    remote.send({ type: 'share', on: true });
    expect(await frames(paused, 1)).toEqual([hash(2)]);
    expect(await frames(phone, 2)).toEqual([hash(1), hash(2)]);
  });

  it('sends nothing while the screen is black, and the slide on stage once it is lit', async () => {
    const { room, reads, hash } = await openImageRoom();
    const remote = await connectDevice(room, 'remote');
    const phone = await join(room.code, 1);
    await frames(phone, 1);

    remote.send({ type: 'blackout', on: true });
    remote.send({ type: 'nav', dir: 'next' });
    await remote.settle();
    await quiet(phone);
    const late = await join(room.code, 2);
    await quiet(late);
    expect(phone.frames).toHaveLength(1);
    expect(late.frames).toEqual([]);
    expect(reads).toEqual([hash(1)]);

    remote.send({ type: 'blackout', on: false });
    expect(await frames(late, 1)).toEqual([hash(2)]);
    expect(await frames(phone, 2)).toEqual([hash(1), hash(2)]);
  });

  it('drops an image that stopped being visible while it was read', async () => {
    const { room, hash } = await openImageRoom();
    const remote = await connectDevice(room, 'remote');
    const phone = await join(room.code, 1);
    await frames(phone, 1);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await control(room, (real) => async (deckId, wanted) => {
      if (wanted === hash(2)) await held;
      return real(deckId, wanted);
    });

    remote.send({ type: 'nav', dir: 'next' });
    await remote.settle();
    remote.send({ type: 'nav', dir: 'next' });
    expect(await frames(phone, 2)).toEqual([hash(1), hash(3)]);
    await runInDurableObject(room.stub, () => release());
    await quiet(phone);
    expect(phone.frames).toHaveLength(2);
  });

  it('says nothing when the image cannot be read, and tries again next time', async () => {
    const { room, hash } = await openImageRoom();
    let failures = 1;
    await control(room, (real) => async (deckId, wanted) => {
      if (failures-- > 0) throw new Error('deck is unreachable');
      return real(deckId, wanted);
    });
    const first = await join(room.code, 1);
    await quiet(first);
    expect(first.frames).toEqual([]);
    expect(first.closeCode).toBeNull();

    const second = await join(room.code, 2);
    expect(await frames(second, 1)).toEqual([hash(1)]);
  });

  it('keeps to the environment after the room sleeps', async () => {
    const { room } = await openImageRoom();
    await evictDurableObject(room.stub);
    const phone = await connect(room.code, 'audience');
    await phone.next('snapshot');
    await quiet(phone);
    expect(phone.frames).toEqual([]);
  });
});
