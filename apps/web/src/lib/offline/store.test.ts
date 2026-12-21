import { describe, expect, it, vi } from 'vitest';
import { slideStore, stageCache } from './store.ts';
import { TestCaches } from './testCaches.ts';

const signal = new AbortController().signal;
const reply = (type: string, status = 200) =>
  vi.fn(() =>
    Promise.resolve(new Response('bytes', { status, headers: { 'content-type': type } })),
  );

describe('the slides of a deck', () => {
  it('stores an image in the cache of its deck', async () => {
    const caches = new TestCaches();
    const store = slideStore('d1', caches.storage, reply('image/webp'));
    expect(await store.has('/img/d1/a')).toBe(false);
    await store.save('/img/d1/a', signal);
    expect(await store.has('/img/d1/a')).toBe(true);
    expect(await caches.keys()).toEqual([stageCache('d1')]);
  });

  it.each([
    ['text/html', 200],
    ['image/webp', 404],
  ])('keeps nothing from a %s answer with status %i', async (type, status) => {
    const store = slideStore('d1', new TestCaches().storage, reply(type, status));
    await expect(store.save('/img/d1/a', signal)).rejects.toThrow();
    expect(await store.has('/img/d1/a')).toBe(false);
  });

  it('does not create the cache again after it was stopped', async () => {
    const caches = new TestCaches();
    const stopped = new AbortController();
    stopped.abort();
    const store = slideStore('d1', caches.storage, reply('image/webp'));
    await expect(store.save('/img/d1/a', stopped.signal)).rejects.toThrow();
    expect(await caches.keys()).toEqual([]);
  });

  it('says it is blocked where there is no Cache Storage', async () => {
    const store = slideStore('d1', undefined, reply('image/webp'));
    await expect(store.has('/img/d1/a')).rejects.toMatchObject({ name: 'SecurityError' });
  });
});
