import { QUIZ_LIMITS, type QuizDeck } from '@slidezap/protocol';
import { deckQuizSchema } from '@slidezap/protocol/schemas';
import { describe, expect, it } from 'vitest';
import {
  copyRound,
  draftOfQuiz,
  moveRound,
  newRound,
  quizOf,
  quizProblems,
  rebaseQuiz,
  removeOption,
  sameQuiz,
  type QuizDraft,
  type RoundDraft,
} from './quizDraft.ts';

const round = (id: string, over: Partial<RoundDraft> = {}): RoundDraft => ({
  id,
  question: `Pergunta ${id}?`,
  options: ['Sim', 'Não'],
  correct: 0,
  seconds: '20',
  points: '100',
  ...over,
});

const quiz = (rounds: RoundDraft[], over: Partial<QuizDraft> = {}): QuizDraft => ({
  enabled: false,
  podium: 3,
  rounds,
  ...over,
});

const ids = (draft: { rounds: readonly { id: string }[] }) => draft.rounds.map((each) => each.id);

/** What the server answers to a body made from this draft. */
async function accepted(draft: QuizDraft): Promise<boolean> {
  const result = await deckQuizSchema['~standard'].validate({ rev: 0, ...quizOf(draft) });
  return result.issues === undefined;
}

describe('quiz draft', () => {
  it('starts a new question empty, with the defaults and no right answer chosen', () => {
    const fresh = newRound();
    expect(fresh).toMatchObject({
      question: '',
      options: ['', ''],
      correct: -1,
      seconds: '20',
      points: '100',
    });
    expect(fresh.id).toMatch(/^[A-Za-z0-9_-]{1,32}$/);
    expect(newRound().id).not.toBe(fresh.id);
  });

  it('goes to the form and back without changing', () => {
    const stored: QuizDeck = {
      enabled: true,
      podium: 5,
      rounds: [
        { id: 'a', question: 'Q?', options: ['x', 'y'], correct: 1, seconds: 30, basePoints: 500 },
      ],
    };
    expect(quizOf(draftOfQuiz(stored))).toEqual(stored);
  });

  it('sends the text without spaces around it and the numbers as numbers', () => {
    const typed = round('a', {
      question: '  Qual? ',
      options: [' um', 'dois '],
      seconds: ' 045',
      points: '0200',
    });
    expect(quizOf(quiz([typed])).rounds[0]).toEqual({
      id: 'a',
      question: 'Qual?',
      options: ['um', 'dois'],
      correct: 0,
      seconds: 45,
      basePoints: 200,
    });
  });

  it('counts as changed only what the server would see', () => {
    const base = quiz([round('a')]);
    expect(sameQuiz(base, quiz([round('a', { question: 'Pergunta a? ', seconds: '020' })]))).toBe(
      true,
    );
    expect(sameQuiz(base, quiz([round('a', { seconds: '21' })]))).toBe(false);
    expect(sameQuiz(base, quiz([round('a')], { enabled: true }))).toBe(false);
    expect(sameQuiz(base, quiz([round('a')], { podium: 1 }))).toBe(false);
    expect(sameQuiz(base, quiz([]))).toBe(false);
    // What cannot be read as a number is a change to be pointed at, not to be ignored.
    expect(sameQuiz(base, quiz([round('a', { points: 'cem' })]))).toBe(false);
  });
});

describe('quiz validation', () => {
  it('accepts a quiz without questions and one at every limit', async () => {
    const full = round('a', {
      question: 'q'.repeat(QUIZ_LIMITS.question),
      options: ['a', 'b', 'c', 'd'].map((letter) => letter.repeat(QUIZ_LIMITS.option)),
      correct: 3,
      seconds: '120',
      points: '1000',
    });
    const many = Array.from({ length: QUIZ_LIMITS.rounds }, (_, i) =>
      round(`r${i}`, { seconds: '5' }),
    );
    for (const draft of [quiz([], { enabled: true }), quiz([full]), quiz(many)]) {
      expect(quizProblems(draft)).toBeNull();
      expect(await accepted(draft)).toBe(true);
    }
  });

  it.each<[string, Partial<RoundDraft>, object]>([
    ['an empty question', { question: '   ' }, { question: 'missing' }],
    ['a long question', { question: 'q'.repeat(201) }, { question: 'long' }],
    ['an empty option', { options: ['Sim', ' '] }, { options: [undefined, 'missing'] }],
    ['a long option', { options: ['o'.repeat(81), 'b'] }, { options: ['long', undefined] }],
    ['two equal options', { options: ['Sim', ' Sim '] }, { options: [undefined, 'repeated'] }],
    ['no right answer', { correct: -1 }, { correct: true }],
    ['a right answer past the end', { correct: 2 }, { correct: true }],
    ['too little time', { seconds: '4' }, { seconds: true }],
    ['too much time', { seconds: '121' }, { seconds: true }],
    ['time that is not a number', { seconds: '1e1' }, { seconds: true }],
    ['no time', { seconds: '' }, { seconds: true }],
    ['too few points', { points: '99' }, { points: true }],
    ['too many points', { points: '1001' }, { points: true }],
    ['half a point', { points: '100,5' }, { points: true }],
  ])('points at %s, as the server would', async (_name, change, problem) => {
    const draft = quiz([round('ok'), round('bad', change)]);
    const found = quizProblems(draft);
    expect(Object.keys(found?.rounds ?? {})).toEqual(['bad']);
    expect(found?.rounds['bad']).toMatchObject(problem);
    expect(await accepted(draft)).toBe(false);
  });

  it('does not take more than thirty questions', () => {
    const many = Array.from({ length: QUIZ_LIMITS.rounds + 1 }, (_, i) => round(`r${i}`));
    expect(quizProblems(quiz(many))).toEqual({ rounds: {}, tooMany: true });
  });
});

describe('quiz reordering and editing', () => {
  const rounds = [round('a'), round('b'), round('c')];

  it('moves a question one step, and stops at the ends', () => {
    expect(ids({ rounds: moveRound(rounds, 0, 1) })).toEqual(['b', 'a', 'c']);
    expect(ids({ rounds: moveRound(rounds, 2, -1) })).toEqual(['a', 'c', 'b']);
    expect(ids({ rounds: moveRound(rounds, 0, -1) })).toEqual(['a', 'b', 'c']);
    expect(ids({ rounds: moveRound(rounds, 2, 1) })).toEqual(['a', 'b', 'c']);
    expect(ids({ rounds })).toEqual(['a', 'b', 'c']);
  });

  it('copies a question under a new id, without sharing its options', () => {
    const original = round('a', { options: ['x', 'y'], correct: 1 });
    const copy = copyRound(original);
    expect(copy).toEqual({ ...original, id: copy.id });
    expect(copy.id).not.toBe('a');
    copy.options[0] = 'z';
    expect(original.options).toEqual(['x', 'y']);
  });

  it('keeps the right answer on the same option when another is removed', () => {
    const three = round('a', { options: ['x', 'y', 'z'], correct: 1 });
    expect(removeOption(three, 0)).toMatchObject({ options: ['y', 'z'], correct: 0 });
    expect(removeOption(three, 2)).toMatchObject({ options: ['x', 'y'], correct: 1 });
    // The right one was removed: the presenter has to say which is right now.
    expect(removeOption(three, 1)).toMatchObject({ options: ['x', 'z'], correct: -1 });
  });
});

describe('quiz conflict', () => {
  const base = quiz([round('a'), round('b'), round('c')]);

  it('follows the server where nothing was touched', () => {
    const theirs = quiz([round('b'), round('a', { question: 'Outra?' }), round('d')], {
      enabled: true,
      podium: 1,
    });
    expect(rebaseQuiz(base, base, theirs)).toEqual(theirs);
  });

  it('puts what was changed here on top, keeping additions of both sides in place', () => {
    const mine = quiz(
      [round('a'), round('n'), round('b', { question: 'Minha?' }), round('c', { seconds: '9' })],
      { enabled: true },
    );
    const theirs = quiz([round('a'), round('b'), round('t'), round('c')], { podium: 5 });
    const merged = rebaseQuiz(base, mine, theirs);
    expect(ids(merged)).toEqual(['a', 'n', 'b', 't', 'c']);
    expect(merged).toMatchObject({ enabled: true, podium: 5 });
    expect(merged.rounds[2]?.question).toBe('Minha?');
    expect(merged.rounds[4]?.seconds).toBe('9');
  });

  it('removes what either side removed, unless the other had changed it', () => {
    const mine = quiz([round('b'), round('c', { question: 'Mudada aqui?' })]);
    const theirs = quiz([round('a'), round('b', { question: 'Mudada lá?' })]);
    const merged = rebaseQuiz(base, mine, theirs);
    // `a` was removed here; `c` was removed there but changed here.
    expect(ids(merged)).toEqual(['b', 'c']);
    expect(merged.rounds.map((each) => each.question)).toEqual(['Mudada lá?', 'Mudada aqui?']);
  });

  it('keeps the order chosen here', () => {
    const mine = quiz([round('c'), round('a'), round('b')]);
    const theirs = quiz([round('a'), round('b'), round('d'), round('c')]);
    expect(ids(rebaseQuiz(base, mine, theirs))).toEqual(['c', 'a', 'b', 'd']);
  });
});
