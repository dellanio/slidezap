import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { FREE_TIER, type ConfigResponse } from '@slidezap/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Usage } from '../src/quota/QuotaDO.js';
import { clearQuotaCache } from '../src/quota/client.js';
import type { RoomDO } from '../src/room/RoomDO.js';
import {
  api,
  finish,
  newDeck,
  newUser,
  openApiRoom,
  quota,
  quotaDecks,
  readyDeck,
  sendImage,
  uploadAll,
  webp,
} from './account-helpers.js';
import { call, errorCode } from './helpers.js';
import { connectDevice, join, openTestRoom, pid, postJson } from './room-helpers.js';

const DAY = 24 * 3_600_000;
const FULL_DAY = (FREE_TIER.workerRequestsPerDay * FREE_TIER.stopAtPercent) / 100;
const FULL_STORE = (FREE_TIER.storageBytes * FREE_TIER.stopAtPercent) / 100;
const spent = (usage: Partial<Usage>): Usage => ({
  worker: 0,
  doRequests: 0,
  rowsWritten: 0,
  ...usage,
});

afterEach(async () => {
  await runInDurableObject(quota(), (_quota, state) => state.storage.deleteAll());
  clearQuotaCache();
  vi.restoreAllMocks();
});

describe('QuotaDO', () => {
  it.each(['worker', 'doRequests', 'rowsWritten'] as const)(
    'closes rooms at 80%% of the daily %s, until the next UTC day',
    async (kind) => {
      await quota().add(spent({ [kind]: FULL_DAY - 1 }));
      expect(await quota().status()).toEqual({ roomsFull: false, storageFull: false });
      await quota().add(spent({ [kind]: 1 }));
      expect(await quota().status()).toEqual({ roomsFull: true, storageFull: false });
      expect((await quota().status(Date.now() + DAY)).roomsFull).toBe(false);
    },
  );

  it('closes uploads at 80% of the storage, counting each deck once', async () => {
    await quota().setDeck('a', FULL_STORE - 1);
    await quota().setDeck('a', FULL_STORE - 1);
    await quota().growDeck('a', 10);
    expect((await quota().status()).storageFull).toBe(false);
    await quota().setDeck('b', 1);
    expect((await quota().status()).storageFull).toBe(true);
    await quota().removeDeck('b');
    expect((await quota().status()).storageFull).toBe(false);
  });
});

describe('a spent quota', () => {
  const config = async () => (await call('/api/config')).json<ConfigResponse>();

  it('shows in /api/config only as closed, and is asked about once a minute', async () => {
    expect(await config()).toMatchObject({
      signupMode: 'invite',
      roomsOpen: true,
      uploadsOpen: true,
    });
    await quota().add(spent({ worker: FULL_DAY }));
    await quota().setDeck('a', FULL_STORE);
    expect((await config()).roomsOpen).toBe(true);
    clearQuotaCache();
    expect(await config()).toMatchObject({
      signupMode: 'invite',
      roomsOpen: false,
      uploadsOpen: false,
    });
  });

  it('opens no new room, while the talk on air goes on', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);
    const room = await openApiRoom(user, deck.id);
    const other = await newUser();
    const theirs = await readyDeck(other);
    await quota().add(spent({ doRequests: FULL_DAY }));

    const refused = await api(other, 'POST', '/api/rooms', { deckId: theirs.id });
    expect(refused.status).toBe(503);
    expect(await errorCode(refused)).toBe('quota_reached');

    const phone = await join(room.code, 1);
    await phone.next('snapshot');
    expect((await api(user, 'POST', `/api/rooms/${room.id}/pair`, { kind: 'screen' })).status).toBe(
      200,
    );
    expect((await api(user, 'POST', `/api/rooms/${room.id}/end`)).status).toBe(200);
  });

  it('takes no new presentation and no resend, and lets a running upload finish', async () => {
    const user = await newUser();
    const ready = await readyDeck(user, 1);
    const running = await newDeck(user, 1);
    await quota().setDeck('elsewhere', FULL_STORE);

    for (const response of [
      await api(user, 'POST', '/api/decks', { title: 'x', slideCount: 1 }),
      await sendImage(user, ready.id, 1, 1280, webp('new page')),
    ]) {
      expect(response.status).toBe(503);
      expect(await errorCode(response)).toBe('quota_reached');
    }
    await uploadAll(user, running);
    expect((await finish(user, running)).imagesState).toBe('ready');
  });

  it('counts the bytes of finished and of large unfinished decks', async () => {
    const user = await newUser();
    const ready = await readyDeck(user, 1);
    expect(await quotaDecks()).toEqual({ [ready.id]: ready.bytes });

    const draft = await newDeck(user, 3);
    for (const [n, size] of [
      [1, 1280],
      [1, 1920],
      [2, 1280],
      [2, 1920],
    ] as const) {
      const data = webp(`${n}-${size}`, 1_400_000);
      expect((await sendImage(user, draft.id, n, size, data)).status).toBe(200);
    }
    expect((await quotaDecks())[draft.id]).toBe(4 * 1_400_000);

    expect((await api(user, 'DELETE', `/api/decks/${draft.id}`)).status).toBe(204);
    expect(await quotaDecks()).toEqual({ [ready.id]: ready.bytes });
  });

  it('is not enforced when the quota object cannot be asked', async () => {
    const { QuotaDO } = await import('../src/quota/QuotaDO.js');
    vi.spyOn(QuotaDO.prototype, 'status').mockRejectedValue(new Error('object is down'));
    const user = await newUser();
    expect((await api(user, 'POST', '/api/decks', { title: 'x', slideCount: 1 })).status).toBe(201);
  });
});

describe('what a room reports', () => {
  /** Watches the reports of a room instead of sending them. */
  async function watch(stub: DurableObjectStub<RoomDO>) {
    const sent: Usage[] = [];
    let failures = 0;
    await runInDurableObject(stub, (room) => {
      room.usage.send = async (usage) => {
        if (failures > 0) {
          failures -= 1;
          throw new Error('object is down');
        }
        sent.push(usage);
      };
    });
    const flush = async (now: number) => {
      await runInDurableObject(stub, (room) => room.usage.flush(now));
    };
    return {
      sent,
      flush,
      failOnce: () => {
        failures = 1;
      },
    };
  }

  it('batches connections, images, polls and rows, at most once a minute', async () => {
    const room = await openTestRoom();
    const { sent, flush } = await watch(room.stub);
    const start = Date.now();

    await join(room.code, 1);
    await flush(start);
    expect(sent).toHaveLength(1);
    // The connection and the image of the new phone.
    expect(sent[0]?.worker).toBe(2);
    expect(sent[0]?.doRequests).toBeCloseTo(1 + 2 / 20, 5);
    expect(sent[0]?.rowsWritten).toBeGreaterThan(0);

    const remote = await connectDevice(room, 'remote');
    remote.send({ type: 'nav', dir: 'next' });
    await remote.settle();
    expect((await call(`/api/j/${room.code}/state?pid=${pid(2)}`)).status).toBe(200);
    await postJson(`/api/j/${room.code}/react`, { pid: pid(2), kind: 'clap', count: 1 });
    await flush(start + 30_000);
    expect(sent).toHaveLength(1);

    await flush(start + 61_000);
    expect(sent).toHaveLength(2);
    // Pairing, socket, the next slide for one phone, two calls of the fallback and its image.
    expect(sent[1]?.worker).toBe(1 + 1 + 1 + 2 + 1);
  });

  it('adds the whole deck for a screen that pairs', async () => {
    const room = await openTestRoom();
    const { sent, flush } = await watch(room.stub);
    await connectDevice(room, 'screen');
    await flush(Date.now());
    // Pairing call, six slides kept by the screen, and the socket.
    expect(sent[0]?.worker).toBe(1 + 6 + 1);
  });

  it('counts the page of a room on air, which asks for its title', async () => {
    const room = await openTestRoom();
    const { sent, flush } = await watch(room.stub);
    await call(`/j/${room.code}`);
    await flush(Date.now());
    expect(sent[0]?.worker).toBe(1);
    expect(sent[0]?.doRequests).toBe(1);
  });

  it('keeps what was not sent through hibernation and through a failed report', async () => {
    const room = await openTestRoom();
    const first = await watch(room.stub);
    const start = Date.now();
    await join(room.code, 1);
    await first.flush(start);
    await join(room.code, 2);
    await first.flush(start + 1000);
    await evictDurableObject(room.stub);

    const second = await watch(room.stub);
    second.failOnce();
    await second.flush(start + 61_000);
    expect(second.sent).toEqual([]);
    await second.flush(start + 122_000);
    expect(second.sent[0]?.worker).toBe(2);
  });

  it('reaches the quota object by itself, and has its last word when the talk ends', async () => {
    const room = await openTestRoom();
    await join(room.code, 1);
    await vi.waitFor(async () => expect(await rows()).toHaveLength(1), { timeout: 5000 });
    await join(room.code, 2);
    await room.stub.end(room.roomId);
    await vi.waitFor(async () => expect((await rows())[0]?.worker).toBe(4), { timeout: 5000 });
  });

  const rows = () =>
    runInDurableObject(quota(), (_quota, state) => {
      const exists = state.storage.sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'days'");
      return exists.toArray().length
        ? state.storage.sql.exec<{ worker: number }>('SELECT worker FROM days').toArray()
        : [];
    });
});
