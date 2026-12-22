import type { QuizServerMessage } from '@slidezap/protocol';
import { initialQuizView, quizReduce, type QuizView } from './state.ts';

/** After a reconnection, how long the room has to say that the quiz is still on. */
export const REGREET_MS = 5000;

export function createQuizStore() {
  let view = $state.raw<QuizView>(initialQuizView());
  /** Set on a reconnection: what is on the glass may be from before. */
  let doubt: ReturnType<typeof setTimeout> | undefined;

  function settle(): boolean {
    if (doubt === undefined) return false;
    clearTimeout(doubt);
    doubt = undefined;
    return true;
  }

  return {
    get view() {
      return view;
    },
    receive(message: QuizServerMessage, at: number): void {
      // The messages are complete: the first status of a new connection starts from nothing.
      const fresh = message.type === 'quizStatus' && settle();
      view = quizReduce(fresh ? initialQuizView() : view, message, at);
    },
    /**
     * A room whose quiz ended while this device was away says nothing to a screen or a phone:
     * with no word in time, the quiz is over.
     */
    reopened(): void {
      if (view.phase === 'off') return;
      settle();
      doubt = setTimeout(() => {
        doubt = undefined;
        view = { ...initialQuizView(), rounds: view.rounds };
      }, REGREET_MS);
    },
    stop(): void {
      settle();
    },
  };
}
