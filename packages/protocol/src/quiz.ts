/**
 * Contract of the quiz, an optional module. It lives apart from `RoomState` and its views on
 * purpose: a room without a running quiz carries no field and no message of it.
 *
 * lobby -> question <-> paused -> closed -> revealed -> question ... -> podium -> off
 */

export const QUIZ_LIMITS = {
  rounds: 30,
  question: 200,
  option: 80,
  minOptions: 2,
  maxOptions: 4,
  minSeconds: 5,
  maxSeconds: 120,
  minPoints: 100,
  maxPoints: 1000,
  minNick: 3,
  maxNick: 16,
  /** Lines of the ranking on the big screen and on the remote. */
  top: 5,
} as const;

export const QUIZ_DEFAULTS = { seconds: 20, basePoints: 100, podium: 3 } as const;

export const PODIUM_SIZES = [1, 3, 5] as const;
export type PodiumSize = (typeof PODIUM_SIZES)[number];

/** As registered by the presenter. `correct` is an index of `options`. */
export interface QuizRound {
  id: string;
  question: string;
  options: string[];
  correct: number;
  seconds: number;
  basePoints: number;
}

/** Kept with the presentation. Off, or with no round, the room never offers a quiz. */
export interface QuizDeck {
  enabled: boolean;
  podium: PodiumSize;
  rounds: QuizRound[];
}

export type QuizPhase =
  | 'lobby'
  | 'question'
  | 'paused'
  /** Time is up, answers are no longer taken, and the right one is still a secret. */
  | 'closed'
  | 'revealed'
  | 'podium';

/** A place in the ranking. Equal scores share the place. */
export interface QuizPlace {
  place: number;
  nick: string;
  score: number;
}

export interface QuizMe {
  nick: string;
  score: number;
  /** Null until the first reveal. */
  place: number | null;
}

// ---------------------------------------------------------------- client -> server

export type QuizAudienceMessage =
  | { type: 'quizJoin'; nick: string }
  /** `round` is the id of the question on screen: a late answer never lands on the next one. */
  | { type: 'quizAnswer'; round: string; choice: number };

export type QuizRemoteMessage =
  /** Opens the lobby, where phones choose a nickname. */
  | { type: 'quizStart' }
  | { type: 'quizPause'; on: boolean }
  /** Shows the right answer; while the question is open, closes it first. */
  | { type: 'quizReveal' }
  /** The next question or, after the last, the podium. Only from the lobby or a reveal. */
  | { type: 'quizNext' }
  /** Leaves the quiz at any point. The scores so far stay in the report. */
  | { type: 'quizEnd' };

// ---------------------------------------------------------------- server -> client

/**
 * Sent on each change, and after `hello`, `ready` or `sync` while a quiz runs. The messages are
 * complete: a phone that lost some needs only the latest ones, so they carry no `seq`.
 */
export type QuizServerMessage =
  | {
      type: 'quizStatus';
      phase: QuizPhase | 'off';
      /** Position of the current question, from 1; 0 in the lobby. */
      round: number;
      rounds: number;
      /** Head counts, for the remote only. */
      players?: number;
      answers?: number;
    }
  | {
      type: 'quizRound';
      id: string;
      question: string;
      options: string[];
      seconds: number;
      /** Time left at `now`, on the server clock. It stands still while paused. */
      remainingMs: number;
      now: number;
      paused: boolean;
      /** Only to a phone: what it answered, if it did. */
      mine?: number;
    }
  | {
      type: 'quizReveal';
      id: string;
      question: string;
      options: string[];
      correct: number;
      /** Answers for each option. */
      counts: number[];
      /** Only to a phone that joined. `choice` is null when it did not answer in time. */
      mine?: { choice: number | null; points: number };
    }
  /** `top` goes to the screen and the remote; `me` to each phone that joined. */
  | { type: 'quizStanding'; top?: QuizPlace[]; me?: QuizMe }
  | { type: 'quizPodium'; places: QuizPlace[]; me?: QuizMe }
  /** Answer to a `quizJoin` that was not accepted. */
  | { type: 'quizRefused'; reason: 'taken' | 'invalid' | 'blocked' | 'full' };

// ---------------------------------------------------------------- report

export interface QuizReport {
  players: number;
  podium: QuizPlace[];
  rounds: {
    question: string;
    options: string[];
    correct: number;
    counts: number[];
    /** Median time to answer, in seconds; null when nobody did. */
    medianSeconds: number | null;
  }[];
}

/** The bonus depends on the time left, not on the order of arrival. */
export function quizPoints(
  { basePoints, seconds }: Pick<QuizRound, 'basePoints' | 'seconds'>,
  remainingMs: number,
): number {
  const left = Math.min(1, Math.max(0, remainingMs / (seconds * 1000)));
  return Math.round(basePoints * (1 + 0.5 * left));
}
