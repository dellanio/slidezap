/**
 * What the big screen remembers of its room, so that a reload without network shows the slide it
 * was on. Only the stage: nothing about the audience is written.
 */
import type { StageState } from '@slidezap/protocol';
import type { LocalStage } from '../stage/local.ts';
import { STAGE_PREFIX, stageCache } from './store.ts';

export interface Memory {
  state: StageState;
  local: LocalStage;
  /** The screen moved on without the room: its slide wins when they meet again. */
  away: boolean;
}

const ROOMS = 'slidezap-screen';
const snapshotKey = (code: string) => `/screen/memory/${code}`;
const ownerKey = (code: string) => `/screen/owner/${code}`;

function isMemory(value: unknown, code: string): value is Memory {
  const memory = value as Partial<Memory> | null;
  return (
    memory?.state?.code === code &&
    typeof memory.state.deckId === 'string' &&
    Array.isArray(memory.state.deckImages) &&
    typeof memory.local === 'object' &&
    typeof memory.away === 'boolean'
  );
}

/**
 * One per loaded page. Every failure is ignored: without storage the screen only loses the reload
 * without network. `storage` is missing outside a secure context.
 */
export function roomMemory(
  code: string,
  storage: CacheStorage | undefined = globalThis.caches,
  owner = `${Date.now()}-${Math.random()}`,
) {
  let queue: Promise<unknown> = Promise.resolve();
  let written = '';
  let forgotten = false;

  /** One operation at a time, so that a late write cannot bring back what was erased. */
  function later<T>(task: (storage: CacheStorage) => Promise<T>, fallback: T): Promise<T> {
    const result = queue.then(() => (storage ? task(storage) : fallback)).catch(() => fallback);
    queue = result;
    return result;
  }

  async function read(cache: Cache, key: string): Promise<unknown> {
    return (await cache.match(key))?.json();
  }

  return {
    /** Marks this page as the one showing the room, before it takes the place of another tab. */
    claim: () =>
      later(async (storage) => {
        const cache = await storage.open(ROOMS);
        await cache.put(ownerKey(code), Response.json(owner));
      }, undefined),

    load: () =>
      later<Memory | null>(async (storage) => {
        const value = await read(await storage.open(ROOMS), snapshotKey(code));
        return isMemory(value, code) ? value : null;
      }, null),

    save(memory: Memory): Promise<void> {
      // The vote count is the audience's: it is not written.
      const text = JSON.stringify({ ...memory, state: { ...memory.state, poll: null } });
      return later(async (storage) => {
        if (forgotten || text === written) return;
        const cache = await storage.open(ROOMS);
        await cache.put(snapshotKey(code), new Response(text));
        written = text;
      }, undefined);
    },

    /** A screen paired with this room: whatever was kept for other rooms goes away. */
    keepOnly: (deckId: string) =>
      later(async (storage) => {
        const cache = await storage.open(ROOMS);
        const mine = [snapshotKey(code), ownerKey(code)];
        for (const request of await cache.keys()) {
          if (!mine.includes(new URL(request.url).pathname)) await cache.delete(request);
        }
        for (const name of await storage.keys()) {
          if (name.startsWith(STAGE_PREFIX) && name !== stageCache(deckId)) {
            await storage.delete(name);
          }
        }
      }, undefined),

    /** The room is over for this screen: erases it, unless a newer tab took the room over. */
    forget: (deckId?: string) =>
      later(async (storage) => {
        forgotten = true;
        const cache = await storage.open(ROOMS);
        const holder = await read(cache, ownerKey(code));
        if (holder !== undefined && holder !== owner) return;
        const value = await read(cache, snapshotKey(code));
        const kept = isMemory(value, code) ? value.state.deckId : deckId;
        await cache.delete(snapshotKey(code));
        await cache.delete(ownerKey(code));
        if (kept !== undefined) await storage.delete(stageCache(kept));
      }, undefined),
  };
}

export type RoomMemory = ReturnType<typeof roomMemory>;
