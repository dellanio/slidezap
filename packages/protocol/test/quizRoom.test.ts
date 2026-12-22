import { describe, expect, it } from 'vitest';
import { quizPoints, type QuizRound } from '../src/quiz.js';
import {
  initialQuiz,
  quizRemainingMs,
  quizStep,
  type QuizEvent,
  type QuizState,
} from '../src/quizRoom.js';

const rounds: QuizRound[] = [1, 2].map((n) => ({
  id: `r${n}`,
  question: `Question ${n}`,
  options: ['a', 'b'],
  correct: 0,
  seconds: 20,
  basePoints: 100,
}));

const T = 1_000_000;
const step = (state: QuizState, event: QuizEvent, now = T) => quizStep(state, event, rounds, now);
const run = (...events: QuizEvent[]) =>
  events.reduce((state, event) => step(state, event).state, initialQuiz());

const start: QuizEvent = { type: 'start' };
const next: QuizEvent = { type: 'next' };
const reveal: QuizEvent = { type: 'reveal' };
const end: QuizEvent = { type: 'end' };
const pause: QuizEvent = { type: 'pause', on: true };
const resume: QuizEvent = { type: 'pause', on: false };

describe('quiz state machine', () => {
  it('goes from the lobby through every round to the podium', () => {
    expect(run(start).phase).toBe('lobby');
    expect(run(start, next)).toMatchObject({ phase: 'question', round: 0, deadline: T + 20_000 });
    expect(run(start, next, reveal)).toMatchObject({ phase: 'revealed', done: ['r1'] });
    expect(run(start, next, reveal, next)).toMatchObject({ phase: 'question', round: 1 });
    expect(run(start, next, reveal, next, reveal, next)).toMatchObject({ phase: 'podium' });
    expect(run(start, next, reveal, next, reveal, next, end).phase).toBe('off');
  });

  it('gives the same object back for an event that does not fit the phase', () => {
    const cases: [QuizState, QuizEvent[]][] = [
      [initialQuiz(), [next, reveal, end, pause, resume]],
      [run(start), [start, reveal, pause, resume]],
      [run(start, next), [start, next, resume]],
      [run(start, next, pause), [start, next, pause]],
      [run(start, next, reveal), [start, reveal, pause]],
      [run(start, next, reveal, next, reveal, next), [start, next, reveal, pause]],
    ];
    for (const [state, events] of cases) {
      for (const event of events) expect(step(state, event)).toEqual({ state, effects: [] });
    }
  });

  it('closes a question at its deadline, whatever the event', () => {
    const open = run(start, next);
    expect(step(open, { type: 'tick' }, T + 19_999).state).toBe(open);
    expect(step(open, { type: 'tick' }, T + 20_000).state).toMatchObject({
      phase: 'closed',
      deadline: null,
    });
    // Too late to pause: the question is already over.
    expect(step(open, pause, T + 25_000).state.phase).toBe('closed');
  });

  it('keeps the time left while paused', () => {
    const paused = step(run(start, next), pause, T + 5_000).state;
    expect(paused).toMatchObject({ phase: 'paused', deadline: null, leftMs: 15_000 });
    expect(quizRemainingMs(paused, T + 90_000)).toBe(15_000);
    expect(step(paused, { type: 'tick' }, T + 90_000).state).toBe(paused);
    const back = step(paused, resume, T + 90_000).state;
    expect(back).toMatchObject({ phase: 'question', deadline: T + 105_000 });
  });

  it('counts a closed round that is left, and forgets one that is still open', () => {
    const closed = step(run(start, next), { type: 'tick' }, T + 20_000).state;
    expect(step(closed, end, T + 20_000)).toMatchObject({
      state: { phase: 'off', done: ['r1'] },
      effects: [{ type: 'score', round: 'r1' }],
    });
    for (const state of [run(start, next), run(start, next, pause)]) {
      expect(step(state, end)).toMatchObject({
        state: { phase: 'off', done: [] },
        effects: [{ type: 'discard', round: 'r1' }],
      });
    }
  });

  it('asks again only the rounds that did not count when it starts over', () => {
    const again = run(start, next, reveal, next, end, start, next);
    expect(again).toMatchObject({ phase: 'question', round: 1, done: ['r1'] });
  });

  it('gives the bonus for the time left', () => {
    const round = { basePoints: 100, seconds: 20 };
    expect(quizPoints(round, 20_000)).toBe(150);
    expect(quizPoints(round, 10_000)).toBe(125);
    expect(quizPoints(round, 0)).toBe(100);
  });
});
