import type { QuizServerMessage } from '@slidezap/protocol';
import { initialQuizView, quizReduce, type QuizView } from './state.ts';

export function createQuizStore() {
  let view = $state.raw<QuizView>(initialQuizView());
  /** Set on a reconnection: what is on the glass may be from before. */
  let doubt = false;

  return {
    get view() {
      return view;
    },
    receive(message: QuizServerMessage, at: number): void {
      // The messages are complete: the first status of a new connection starts from nothing.
      const fresh = doubt && message.type === 'quizStatus';
      if (fresh) doubt = false;
      view = quizReduce(fresh ? initialQuizView() : view, message, at);
    },
    /** The room says where the quiz stands on each connection, also when it is over. */
    reopened(): void {
      doubt = true;
    },
  };
}
