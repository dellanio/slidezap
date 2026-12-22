import type { QuizServerMessage } from '@slidezap/protocol';
import { describe, expect, it } from 'vitest';
import { cueOf, initialQuizView, quizReduce, remainingMs, type QuizView } from './state.ts';

const status = (
  phase: 'off' | 'lobby' | 'question' | 'paused' | 'closed' | 'revealed' | 'podium',
  round = 1,
  counts: { players?: number; answers?: number } = {},
): QuizServerMessage => ({ type: 'quizStatus', phase, round, rounds: 3, ...counts });

const question = (
  extra: Partial<Extract<QuizServerMessage, { type: 'quizRound' }>> = {},
): QuizServerMessage => ({
  type: 'quizRound',
  id: 'r1',
  question: 'Which city is the capital?',
  options: ['Rio', 'Brasilia'],
  seconds: 20,
  remainingMs: 20_000,
  // A server clock far from the one of the device: it must not matter.
  now: 4_000_000_000_000,
  paused: false,
  ...extra,
});

const reveal: QuizServerMessage = {
  type: 'quizReveal',
  id: 'r1',
  question: 'Which city is the capital?',
  options: ['Rio', 'Brasilia'],
  correct: 1,
  counts: [1, 2],
  mine: { choice: 1, points: 138 },
};

const me = { nick: 'Ana', score: 0, place: null };

function play(messages: readonly QuizServerMessage[], at = 1000): QuizView {
  return messages.reduce((view, message) => quizReduce(view, message, at), initialQuizView());
}

describe('the quiz on a device', () => {
  it('is off until the room says otherwise, and knows the rounds of one that has a quiz', () => {
    expect(initialQuizView()).toMatchObject({ phase: 'off', rounds: 0 });
    expect(play([status('off', 0)])).toMatchObject({ phase: 'off', rounds: 3 });
  });

  it('counts down from the time left, on the monotonic clock of the device', () => {
    const view = play([status('question'), question({ remainingMs: 15_000 })], 1000);
    const asked = view.question!;
    expect(remainingMs(asked, 1000)).toBe(15_000);
    expect(remainingMs(asked, 11_000)).toBe(5000);
    expect(remainingMs(asked, 60_000)).toBe(0);
    // A clock read before the message arrived never gives more than the server said.
    expect(remainingMs(asked, 0)).toBe(15_000);
  });

  it('stands still while paused', () => {
    const view = play([status('paused'), question({ paused: true, remainingMs: 7000 })]);
    expect(remainingMs(view.question!, 1_000_000)).toBe(7000);
  });

  it('keeps what the phone answered when a later word of the question omits it', () => {
    const view = play([
      status('question'),
      question({ mine: 0 }),
      status('paused'),
      question({ paused: true, remainingMs: 100 }),
    ]);
    expect(view.question?.mine).toBe(0);
    // Another question starts with nothing answered.
    const next = quizReduce(quizReduce(view, status('question', 2), 0), question({ id: 'r2' }), 0);
    expect(next.question).toMatchObject({ id: 'r2', position: 2, mine: null });
  });

  it('keeps the question on the glass until the result arrives, and drops it with the next', () => {
    let view = play([status('question'), question(), status('revealed')]);
    expect(view.question).not.toBeNull();
    expect(view.result).toBeNull();
    view = quizReduce(view, reveal, 0);
    view = quizReduce(view, { type: 'quizStanding', me: { ...me, score: 138, place: 1 } }, 0);
    expect(view.result).toMatchObject({ correct: 1, position: 1, mine: { points: 138 } });
    expect(view.me?.score).toBe(138);
    // A new head count in the same reveal changes nothing else.
    expect(quizReduce(view, status('revealed', 1, { players: 4 }), 0)).toMatchObject({
      players: 4,
      result: { id: 'r1' },
      me: { score: 138 },
    });
    view = quizReduce(view, status('question', 2), 0);
    expect(view).toMatchObject({ question: null, result: null, top: null, me: { nick: 'Ana' } });
  });

  it('holds the ranking of a reveal only, and the head counts of the remote', () => {
    let view = play([
      status('question', 1, { players: 3, answers: 0 }),
      question(),
      status('question', 1, { players: 3, answers: 2 }),
    ]);
    expect(view).toMatchObject({ players: 3, answers: 2, question: { id: 'r1' } });
    view = quizReduce(view, status('revealed', 1, { players: 3, answers: 3 }), 0);
    view = quizReduce(view, reveal, 0);
    view = quizReduce(view, { type: 'quizStanding', top: [{ place: 1, nick: 'A', score: 1 }] }, 0);
    expect(view.top).toHaveLength(1);
    expect(quizReduce(view, status('revealed', 1), 0).top).toHaveLength(1);
    expect(quizReduce(view, status('lobby', 0), 0)).toMatchObject({ top: null, result: null });
  });

  it('shows the podium, and forgets everything when the quiz is left', () => {
    const places = [{ place: 1, nick: 'Ana', score: 138 }];
    let view = play([
      status('lobby', 0),
      { type: 'quizStanding', me },
      status('podium', 3),
      { type: 'quizPodium', places, me: { nick: 'Ana', score: 138, place: 1 } },
    ]);
    expect(view).toMatchObject({ phase: 'podium', podium: places, me: { place: 1 } });
    view = quizReduce(view, status('off', 0), 0);
    expect(view).toEqual({ ...initialQuizView(), rounds: 3 });
  });

  it('tells a refused nickname from the same refusal again', () => {
    const refused: QuizServerMessage = { type: 'quizRefused', reason: 'taken' };
    const once = play([status('lobby', 0), refused]);
    expect(once.refusal).toEqual({ reason: 'taken', count: 1 });
    expect(quizReduce(once, refused, 0).refusal).toEqual({ reason: 'taken', count: 2 });
  });
});

describe('what is said aloud', () => {
  const asked = play([status('question'), question()]);

  it('speaks at the start, at five seconds and at the end, not every second', () => {
    const cues = [20_000, 19_000, 12_000, 6000, 5001, 5000, 4000, 1000, 1, 0].map((left) =>
      cueOf(asked, left),
    );
    expect(cues).toEqual([
      'start',
      'start',
      'start',
      'start',
      'start',
      'warning',
      'warning',
      'warning',
      'warning',
      'end',
    ]);
  });

  it('gives no warning to a question of five seconds', () => {
    const short = play([status('question'), question({ seconds: 5, remainingMs: 5000 })]);
    expect(cueOf(short, 5000)).toBe('start');
  });

  it('follows the other phases, and says the reveal only once it is here', () => {
    expect(cueOf(initialQuizView(), 0)).toBeNull();
    expect(cueOf(play([status('lobby', 0)]), 0)).toBe('lobby');
    expect(cueOf(play([status('paused'), question({ paused: true })]), 3000)).toBe('paused');
    expect(cueOf(play([status('closed'), question({ remainingMs: 0 })]), 0)).toBe('end');
    expect(cueOf(play([status('revealed')]), 0)).toBeNull();
    expect(cueOf(play([status('revealed'), reveal]), 0)).toBe('revealed');
    expect(cueOf(play([status('podium', 3)]), 0)).toBe('podium');
  });
});
