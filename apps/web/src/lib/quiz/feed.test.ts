import type { QuizServerMessage } from '@slidezap/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomEvents } from '#lib/rt/types.ts';
import { quizText } from '#lib/i18n/quiz/index.ts';
import en from '#lib/i18n/quiz/quiz.en.ts';
import ptBR from '#lib/i18n/quiz/quiz.pt-BR.ts';
import { lazyQuiz } from './feed.svelte.ts';
import { createQuizStore } from './store.svelte.ts';

type Listener<K extends keyof RoomEvents> = (value: RoomEvents[K]) => void;

/** A room client of which only the events matter. */
function fakeClient() {
  const listeners = new Map<string, Set<(value: never) => void>>();
  return {
    on<K extends keyof RoomEvents>(event: K, listener: Listener<K>): () => void {
      const set = listeners.get(event) ?? new Set();
      listeners.set(event, set);
      set.add(listener as (value: never) => void);
      return () => void set.delete(listener as (value: never) => void);
    },
    emit<K extends keyof RoomEvents>(event: K, value: RoomEvents[K]): void {
      for (const listener of listeners.get(event) ?? []) (listener as Listener<K>)(value);
    },
  };
}

const lobby: QuizServerMessage = { type: 'quizStatus', phase: 'lobby', round: 0, rounds: 3 };
const off: QuizServerMessage = { type: 'quizStatus', phase: 'off', round: 0, rounds: 3 };

const module = { createStore: createQuizStore };

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => {
  vi.useRealTimers();
});

describe('the module of the quiz', () => {
  it('is never asked for by a room that says nothing about a quiz', () => {
    const client = fakeClient();
    const load = vi.fn(async () => module);
    const feed = lazyQuiz(client, load);
    client.emit('open', null);
    client.emit('burst', { clap: 1 });
    expect(load).not.toHaveBeenCalled();
    expect(feed.ready).toBeNull();
  });

  it('is not asked for after the quiz is over, except by the remote', async () => {
    const client = fakeClient();
    const load = vi.fn(async () => module);
    const feed = lazyQuiz(client, load);
    client.emit('quiz', off);
    expect(load).not.toHaveBeenCalled();
    feed.stop();

    const remote = lazyQuiz(client, load, { offered: true });
    client.emit('quiz', off);
    await vi.waitFor(() => expect(remote.ready?.store.view.rounds).toBe(3));
    remote.stop();
  });

  it('is loaded once, and gets what was said meanwhile', async () => {
    const client = fakeClient();
    let arrive = (_: typeof module) => {};
    const load = vi.fn(() => new Promise<typeof module>((resolve) => (arrive = resolve)));
    const feed = lazyQuiz(client, load);

    client.emit('quiz', lobby);
    client.emit('quiz', { type: 'quizStanding', me: { nick: 'Ana', score: 0, place: null } });
    expect(load).toHaveBeenCalledTimes(1);
    arrive(module);
    await vi.waitFor(() => expect(feed.ready).not.toBeNull());
    expect(feed.ready?.store.view).toMatchObject({ phase: 'lobby', me: { nick: 'Ana' } });

    client.emit('quiz', off);
    expect(feed.ready?.store.view.phase).toBe('off');
    feed.stop();
  });

  it('tries again when the code did not arrive', async () => {
    const client = fakeClient();
    const load = vi.fn(async () => module).mockRejectedValueOnce(new Error('offline'));
    const feed = lazyQuiz(client, load);
    client.emit('quiz', lobby);
    await vi.advanceTimersByTimeAsync(3000);
    expect(load).toHaveBeenCalledTimes(2);
    expect(feed.ready?.store.view.phase).toBe('lobby');
    feed.stop();
  });

  it('starts over after a reconnection, and leaves a quiz that ended meanwhile', async () => {
    const client = fakeClient();
    const feed = lazyQuiz(client, async () => module);
    client.emit('quiz', lobby);
    client.emit('quiz', { type: 'quizStanding', me: { nick: 'Ana', score: 0, place: null } });
    await vi.advanceTimersByTimeAsync(0);
    const view = () => feed.ready?.store.view;

    // Back in a room where the nickname was forgotten: only what is said again stays.
    client.emit('open', null);
    expect(view()?.me).not.toBeNull();
    client.emit('quiz', lobby);
    expect(view()).toMatchObject({ phase: 'lobby', me: null });

    // Back after the quiz ended: the room says so.
    client.emit('open', null);
    client.emit('quiz', off);
    expect(view()).toMatchObject({ phase: 'off', rounds: 3 });
    feed.stop();
  });
});

describe('the words of the quiz', () => {
  type Tree = Record<string, string | ((...args: never[]) => string)>;
  const shape = (tree: Tree) =>
    Object.entries(tree)
      .map(([key, value]) => `${key}: ${typeof value === 'string' ? 'text' : value.length}`)
      .sort();

  it('are the same in both languages, and none is empty', () => {
    expect(shape(en)).toEqual(shape(ptBR));
    const texts = [...Object.values(ptBR), ...Object.values(en)].filter(
      (value) => typeof value === 'string',
    );
    expect(texts.filter((text) => text.trim() === '')).toEqual([]);
    expect(quizText()).toBe(ptBR);
  });

  it('writes places and counts in each language', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21].map(en.place)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
    ]);
    expect(ptBR.place(3)).toBe('3º');
    expect([ptBR.points(1), ptBR.points(2), en.points(1)]).toEqual([
      '1 ponto',
      '2 pontos',
      '1 point',
    ]);
  });
});
