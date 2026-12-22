/*
 * What one device knows of the quiz, built from the messages of the room alone. The server sends
 * each role only what it may know, so this has no notion of role: a phone simply never hears a
 * `top` ranking, and nobody hears the right answer before the reveal.
 *
 * Time is kept as the server said it: the time left when the message arrived, counted down with a
 * monotonic clock. The wall clock of the device never enters.
 */
import type { QuizMe, QuizPhase, QuizPlace, QuizServerMessage } from '@slidezap/protocol';

export type QuizRefusal = 'taken' | 'invalid' | 'blocked' | 'full';

export interface QuizQuestion {
  id: string;
  /** Position among the rounds, from 1. */
  position: number;
  question: string;
  options: string[];
  seconds: number;
  paused: boolean;
  /** Time left when it arrived. */
  leftMs: number;
  /** When it closes, on the monotonic clock of this device. */
  endsAt: number;
  /** What this phone answered. */
  mine: number | null;
}

export interface QuizResult {
  id: string;
  position: number;
  question: string;
  options: string[];
  correct: number;
  counts: number[];
  /** Only on a phone that joined. */
  mine: { choice: number | null; points: number } | null;
}

export interface QuizView {
  phase: QuizPhase | 'off';
  /** Position of the current question, from 1; 0 in the lobby. */
  round: number;
  /** 0 until the room has said it has a quiz. */
  rounds: number;
  /** Head counts, on the remote only. */
  players: number;
  answers: number;
  question: QuizQuestion | null;
  result: QuizResult | null;
  /** This phone, once it joined. */
  me: QuizMe | null;
  /** The ranking of the big screen and the remote. */
  top: QuizPlace[] | null;
  podium: QuizPlace[] | null;
  /** The last nickname that was not accepted; `count` tells a repeat from the one before. */
  refusal: { reason: QuizRefusal; count: number } | null;
}

export const initialQuizView = (): QuizView => ({
  phase: 'off',
  round: 0,
  rounds: 0,
  players: 0,
  answers: 0,
  question: null,
  result: null,
  me: null,
  top: null,
  podium: null,
  refusal: null,
});

/** `at` is when the message arrived, on the monotonic clock (`performance.now()`). */
export function quizReduce(view: QuizView, message: QuizServerMessage, at: number): QuizView {
  switch (message.type) {
    case 'quizStatus': {
      const { phase, round, rounds } = message;
      // Out of the quiz nothing of it stays, the nickname included.
      if (phase === 'off') return { ...initialQuizView(), rounds };
      const moved = round !== view.round;
      const asking = phase === 'question' || phase === 'paused' || phase === 'closed';
      const stale = asking && view.question?.position !== round;
      return {
        ...view,
        phase,
        round,
        rounds,
        players: message.players ?? view.players,
        answers: message.answers ?? (moved ? 0 : view.answers),
        // Kept through the reveal: it stays on the glass until the result arrives.
        question: phase === 'lobby' || phase === 'podium' || stale ? null : view.question,
        result: phase === 'revealed' && view.result?.position === round ? view.result : null,
        top: phase === 'revealed' && !moved ? view.top : null,
        podium: phase === 'podium' ? view.podium : null,
      };
    }
    case 'quizRound': {
      const before = view.question?.id === message.id ? view.question.mine : null;
      return {
        ...view,
        question: {
          id: message.id,
          position: view.round,
          question: message.question,
          options: message.options,
          seconds: message.seconds,
          paused: message.paused,
          leftMs: message.remainingMs,
          endsAt: at + message.remainingMs,
          mine: message.mine ?? before,
        },
      };
    }
    case 'quizReveal':
      return {
        ...view,
        result: {
          id: message.id,
          position: view.round,
          question: message.question,
          options: message.options,
          correct: message.correct,
          counts: message.counts,
          mine: message.mine ?? null,
        },
      };
    case 'quizStanding':
      return { ...view, top: message.top ?? view.top, me: message.me ?? view.me };
    case 'quizPodium':
      return { ...view, podium: message.places, me: message.me ?? view.me };
    case 'quizRefused':
      return {
        ...view,
        refusal: { reason: message.reason, count: (view.refusal?.count ?? 0) + 1 },
      };
    default:
      return view;
  }
}

/** Time left of a question at `now`, on the monotonic clock of this device. */
export function remainingMs(question: QuizQuestion, now: number): number {
  if (question.paused) return question.leftMs;
  return Math.min(question.leftMs, Math.max(0, question.endsAt - now));
}

export const secondsLeft = (ms: number): number => Math.ceil(ms / 1000);

/** Seconds before the end at which the countdown is said aloud once more. */
export const WARNING_SECONDS = 5;

export type Cue = 'lobby' | 'start' | 'warning' | 'end' | 'paused' | 'revealed' | 'podium';

/**
 * What deserves to be said by a screen reader now. It changes a few times a round, never once a
 * second: `${cue} ${question}` is the same while there is nothing new to say.
 */
export function cueOf(view: QuizView, leftMs: number): Cue | null {
  switch (view.phase) {
    case 'off':
      return null;
    case 'lobby':
    case 'paused':
    case 'podium':
      return view.phase;
    case 'revealed':
      return view.result ? 'revealed' : null;
    case 'closed':
      return 'end';
    case 'question': {
      if (!view.question) return null;
      const left = secondsLeft(leftMs);
      if (left <= 0) return 'end';
      return left <= WARNING_SECONDS && view.question.seconds > WARNING_SECONDS
        ? 'warning'
        : 'start';
    }
  }
}

export const LETTERS = ['A', 'B', 'C', 'D'] as const;
