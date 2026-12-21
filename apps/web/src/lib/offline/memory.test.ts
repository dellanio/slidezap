import type { StageState } from '@slidezap/protocol';
import { describe, expect, it } from 'vitest';
import { initialLocal } from '../stage/local.ts';
import { roomMemory, type Memory } from './memory.ts';
import { stageCache } from './store.ts';
import { TestCaches } from './testCaches.ts';

function memoryOf(code: string, deckId: string): Memory {
  const state = {
    code,
    deckId,
    deckImages: [],
    slide: 3,
    poll: { id: 1, slide: 3, open: true, up: 12, down: 4 },
  } as unknown as StageState;
  return { state, local: initialLocal, away: true };
}

async function filled(caches: TestCaches, code = 'ABCD', deckId = 'd1', owner = 'tab') {
  const memory = roomMemory(code, caches.storage, owner);
  await memory.claim();
  await memory.save(memoryOf(code, deckId));
  await caches.open(stageCache(deckId));
  return memory;
}

describe('the memory of the room', () => {
  it('brings back the stage after a reload, without the votes', async () => {
    const caches = new TestCaches();
    await filled(caches);
    const found = await roomMemory('ABCD', caches.storage, 'reload').load();
    expect(found).toMatchObject({ away: true, local: initialLocal, state: { slide: 3 } });
    expect(found?.state.poll).toBeNull();
    expect(await roomMemory('WXYZ', caches.storage).load()).toBeNull();
  });

  it('erases the room and its slides when it is over', async () => {
    const caches = new TestCaches();
    const memory = await filled(caches);
    await memory.forget('d1');
    expect(await memory.load()).toBeNull();
    expect(await caches.keys()).not.toContain(stageCache('d1'));
    // Nothing written after that comes back.
    await memory.save(memoryOf('ABCD', 'd1'));
    expect(await memory.load()).toBeNull();
  });

  it('leaves everything to a newer tab that took the room over', async () => {
    const caches = new TestCaches();
    const old = await filled(caches);
    const fresh = await filled(caches, 'ABCD', 'd1', 'newer');
    await old.forget('d1');
    expect(await fresh.load()).not.toBeNull();
    expect(await caches.keys()).toContain(stageCache('d1'));
  });

  it('drops other rooms and decks once another room is paired', async () => {
    const caches = new TestCaches();
    const before = await filled(caches, 'ABCD', 'd1');
    const now = await filled(caches, 'WXYZ', 'd2');
    await caches.open('slidezap-shell-1');
    await now.keepOnly('d2');
    expect(await before.load()).toBeNull();
    expect(await now.load()).not.toBeNull();
    expect((await caches.keys()).sort()).toEqual(
      ['slidezap-screen', 'slidezap-shell-1', stageCache('d2')].sort(),
    );
  });

  it('does without storage', async () => {
    const memory = roomMemory('ABCD', undefined);
    await memory.claim();
    await memory.save(memoryOf('ABCD', 'd1'));
    expect(await memory.load()).toBeNull();
  });
});
