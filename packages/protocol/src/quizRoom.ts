/*
 * The quiz of a live room as a pure state machine: no platform, no storage, the clock comes in.
 * The room keeps the players and their answers; this only says where the quiz stands.
 */
import type { QuizPhase, QuizRound } from './quiz.js';

/** Serializable: the room stores it as JSON. */
export interface QuizState {
  phase: QuizPhase | 'off';
  /** Index of the round on screen; -1 when there is none. */
  round: number;
  /** Ids of the rounds that counted: their points are in the scores and they are not asked again. */
  done: string[];
  /** When the open question closes, on the server clock; null unless `question`. */
  deadline: number | null;
  /** Time left of a paused question. */
  leftMs: number;
}

export type QuizEvent =
  /** Nothing but time passing. */
  | { type: 'tick' }
  | { type: 'start' }
  | { type: 'pause'; on: boolean }
  | { type: 'reveal' }
  | { type: 'next' }
  | { type: 'end' };

export type QuizEffect =
  /** The round counts: add its points to the scores. */
  | { type: 'score'; round: string }
  /** The round was left before it closed: forget its answers. */
  | { type: 'discard'; round: string };

export interface QuizStep {
  state: QuizState;
  effects: QuizEffect[];
}

export function initialQuiz(): QuizState {
  return { phase: 'off', round: -1, done: [], deadline: null, leftMs: 0 };
}

export function quizRemainingMs(state: QuizState, now: number): number {
  if (state.phase === 'paused') return state.leftMs;
  return state.deadline === null ? 0 : Math.max(0, state.deadline - now);
}

/**
 * Time is applied first, so a question past its deadline is closed even when nothing has closed
 * it yet. An event that does not fit the phase changes nothing, and then the same object comes
 * back, unless time closed the question.
 */
export function quizStep(
  state: QuizState,
  event: QuizEvent,
  rounds: readonly QuizRound[],
  now: number,
): QuizStep {
  const current: QuizState =
    state.phase === 'question' && now >= (state.deadline ?? 0)
      ? { ...state, phase: 'closed', deadline: null, leftMs: 0 }
      : state;
  const id = rounds[current.round]?.id;
  const same: QuizStep = { state: current, effects: [] };
  const open = current.phase === 'question' || current.phase === 'paused';

  switch (event.type) {
    case 'tick':
      return same;
    case 'start':
      if (current.phase !== 'off') return same;
      return { state: { ...current, phase: 'lobby', round: -1 }, effects: [] };
    case 'pause':
      if (event.on && current.phase === 'question') {
        const leftMs = quizRemainingMs(current, now);
        return { state: { ...current, phase: 'paused', deadline: null, leftMs }, effects: [] };
      }
      if (!event.on && current.phase === 'paused') {
        const deadline = now + current.leftMs;
        return { state: { ...current, phase: 'question', deadline, leftMs: 0 }, effects: [] };
      }
      return same;
    case 'reveal':
      if (!id || !(open || current.phase === 'closed')) return same;
      return {
        state: {
          ...current,
          phase: 'revealed',
          deadline: null,
          leftMs: 0,
          done: [...current.done, id],
        },
        effects: [{ type: 'score', round: id }],
      };
    case 'next': {
      if (current.phase !== 'lobby' && current.phase !== 'revealed') return same;
      const next = rounds.findIndex((round) => !current.done.includes(round.id));
      const round = rounds[next];
      if (!round) return { state: { ...current, phase: 'podium', round: -1 }, effects: [] };
      const deadline = now + round.seconds * 1000;
      return { state: { ...current, phase: 'question', round: next, deadline }, effects: [] };
    }
    case 'end': {
      if (current.phase === 'off') return same;
      const effects: QuizEffect[] = [];
      let { done } = current;
      if (id && current.phase === 'closed') {
        // Every answer is in: the round counts, revealed or not.
        effects.push({ type: 'score', round: id });
        done = [...done, id];
      } else if (id && open) {
        effects.push({ type: 'discard', round: id });
      }
      return { state: { phase: 'off', round: -1, done, deadline: null, leftMs: 0 }, effects };
    }
  }
}
