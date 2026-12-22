/*
 * The only part of the quiz that every live page carries. It waits for the first message of the
 * quiz, then fetches the screens of the module and hands them what was said meanwhile. A room
 * without a quiz never sends one, so nothing else is ever downloaded. Neither is it by a screen or
 * a phone that arrives after the quiz; the remote (`offered`) can start one, so it always needs it.
 */
import type { QuizServerMessage, Role } from '@slidezap/protocol';
import type { RoomClient } from '#lib/rt/types.ts';

const RETRY_MS = 3000;

/** What keeps the state, on the lazy side. */
export interface QuizSink {
  receive(message: QuizServerMessage, at: number): void;
  reopened(): void;
}

/** What the lazy side has to offer; each page brings its own. */
export interface QuizModule {
  createStore(): QuizSink;
}

interface Ready<M extends QuizModule> {
  ui: M;
  store: ReturnType<M['createStore']>;
}

export interface QuizFeed<M extends QuizModule> {
  /** Null until a quiz shows up. Reactive. */
  readonly ready: Ready<M> | null;
  stop(): void;
}

export function lazyQuiz<M extends QuizModule>(
  client: Pick<RoomClient<Role>, 'on'>,
  load: () => Promise<M>,
  { offered = false } = {},
): QuizFeed<M> {
  let ready = $state.raw<Ready<M> | null>(null);
  const waiting: [QuizServerMessage, number][] = [];
  let loading = false;
  let stopped = false;
  let retry: ReturnType<typeof setTimeout> | undefined;

  async function fetchModule(): Promise<void> {
    if (loading || stopped) return;
    loading = true;
    clearTimeout(retry);
    try {
      const ui = await load();
      if (stopped) return;
      const store = ui.createStore() as ReturnType<M['createStore']>;
      for (const [message, at] of waiting.splice(0)) store.receive(message, at);
      ready = { ui, store };
    } catch {
      // The network dropped before the code arrived.
      loading = false;
      retry = setTimeout(() => void fetchModule(), RETRY_MS);
    }
  }

  const offs = [
    client.on('quiz', (message) => {
      // Stamped here: a countdown starts when the message arrives, not when the code does.
      const at = performance.now();
      if (ready) return ready.store.receive(message, at);
      if (!loading && !offered && message.type === 'quizStatus' && message.phase === 'off') {
        clearTimeout(retry);
        waiting.length = 0;
        return;
      }
      waiting.push([message, at]);
      void fetchModule();
    }),
    client.on('open', () => ready?.store.reopened()),
  ];

  return {
    get ready() {
      return ready;
    },
    stop() {
      stopped = true;
      clearTimeout(retry);
      for (const off of offs) off();
    },
  };
}
