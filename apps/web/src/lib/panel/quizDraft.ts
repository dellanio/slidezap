/** What the editor holds while the quiz of a presentation is being changed. */
import {
  QUIZ_DEFAULTS,
  QUIZ_LIMITS,
  type PodiumSize,
  type QuizDeck,
  type QuizRound,
} from '@slidezap/protocol';
import { newId } from './links.ts';

export interface RoundDraft {
  id: string;
  question: string;
  options: string[];
  /** Index of `options`; -1 while none is chosen. */
  correct: number;
  /** As typed. */
  seconds: string;
  points: string;
}

export interface QuizDraft {
  enabled: boolean;
  podium: PodiumSize;
  rounds: RoundDraft[];
}

const roundDraft = ({ basePoints, seconds, options, ...round }: QuizRound): RoundDraft => ({
  id: round.id,
  question: round.question,
  options: [...options],
  correct: round.correct,
  seconds: String(seconds),
  points: String(basePoints),
});

export const draftOfQuiz = ({ enabled, podium, rounds }: QuizDeck): QuizDraft => ({
  enabled,
  podium,
  rounds: rounds.map(roundDraft),
});

const whole = (typed: string): number => (/^\d{1,6}$/.test(typed.trim()) ? Number(typed) : NaN);

/** The quiz as it is sent. Only for a draft with no problems. */
export const quizOf = ({ enabled, podium, rounds }: QuizDraft): QuizDeck => ({
  enabled,
  podium,
  rounds: rounds.map(({ id, question, options, correct, seconds, points }) => ({
    id,
    question: question.trim(),
    options: options.map((option) => option.trim()),
    correct,
    seconds: whole(seconds),
    basePoints: whole(points),
  })),
});

/** One round as the server would read it; what is not a number stays as it was typed. */
function canonical({ id, question, options, correct, seconds, points }: RoundDraft): string {
  const number = (typed: string) => (Number.isNaN(whole(typed)) ? typed : whole(typed));
  return JSON.stringify([
    id,
    question.trim(),
    options.map((option) => option.trim()),
    correct,
    number(seconds),
    number(points),
  ]);
}

export const sameQuiz = (a: QuizDraft, b: QuizDraft): boolean =>
  a.enabled === b.enabled &&
  a.podium === b.podium &&
  a.rounds.length === b.rounds.length &&
  a.rounds.every((round, i) => canonical(round) === canonical(b.rounds[i] as RoundDraft));

export const newRound = (): RoundDraft => ({
  id: newId('q'),
  question: '',
  options: Array.from({ length: QUIZ_LIMITS.minOptions }, () => ''),
  correct: -1,
  seconds: String(QUIZ_DEFAULTS.seconds),
  points: String(QUIZ_DEFAULTS.basePoints),
});

export const copyRound = (round: RoundDraft): RoundDraft => ({
  ...round,
  id: newId('q'),
  options: [...round.options],
});

/** A new list with the question at `index` one place up (-1) or down (1). */
export function moveRound(rounds: readonly RoundDraft[], index: number, by: -1 | 1): RoundDraft[] {
  const next = [...rounds];
  const target = index + by;
  const [moved, other] = [next[index], next[target]];
  if (!moved || !other) return next;
  next[target] = moved;
  next[index] = other;
  return next;
}

export function removeOption(round: RoundDraft, index: number): RoundDraft {
  const { correct } = round;
  return {
    ...round,
    options: round.options.filter((_, i) => i !== index),
    correct: correct === index ? -1 : correct > index ? correct - 1 : correct,
  };
}

export type TextProblem = 'missing' | 'long';
export type OptionProblem = TextProblem | 'repeated';

export interface RoundProblems {
  question?: TextProblem;
  /** By position of the option; a hole is an option with nothing wrong. */
  options: (OptionProblem | undefined)[];
  correct: boolean;
  seconds: boolean;
  points: boolean;
}

export interface QuizProblems {
  /** By id, only the questions with something wrong. */
  rounds: Record<string, RoundProblems>;
  tooMany: boolean;
}

const textProblem = (typed: string, max: number): TextProblem | undefined => {
  const length = typed.trim().length;
  if (length === 0) return 'missing';
  return length > max ? 'long' : undefined;
};

const outside = (typed: string, min: number, max: number) => {
  const value = whole(typed);
  return !(value >= min && value <= max);
};

function roundProblems(round: RoundDraft): RoundProblems | null {
  const seen = new Set<string>();
  const options = round.options.map((option): OptionProblem | undefined => {
    const problem = textProblem(option, QUIZ_LIMITS.option);
    if (problem) return problem;
    const text = option.trim();
    if (seen.has(text)) return 'repeated';
    seen.add(text);
    return undefined;
  });
  const found: RoundProblems = {
    question: textProblem(round.question, QUIZ_LIMITS.question),
    options,
    correct: round.correct < 0 || round.correct >= round.options.length,
    seconds: outside(round.seconds, QUIZ_LIMITS.minSeconds, QUIZ_LIMITS.maxSeconds),
    points: outside(round.points, QUIZ_LIMITS.minPoints, QUIZ_LIMITS.maxPoints),
  };
  const wrong =
    found.question || found.options.some(Boolean) || found.correct || found.seconds || found.points;
  return wrong ? found : null;
}

/** What the server would refuse, field by field; null when the quiz can be saved. */
export function quizProblems(draft: QuizDraft): QuizProblems | null {
  const rounds: Record<string, RoundProblems> = {};
  for (const round of draft.rounds) {
    const problems = roundProblems(round);
    if (problems) rounds[round.id] = problems;
  }
  const tooMany = draft.rounds.length > QUIZ_LIMITS.rounds;
  return tooMany || Object.keys(rounds).length > 0 ? { rounds, tooMany } : null;
}

/**
 * Puts what the presenter changed since `base` on top of the newer version `theirs`, question by
 * question: nothing typed is lost, and what was not touched follows the server.
 */
export function rebaseQuiz(base: QuizDraft, mine: QuizDraft, theirs: QuizDraft): QuizDraft {
  const byId = (draft: QuizDraft) => new Map(draft.rounds.map((round) => [round.id, round]));
  const [before, local, remote] = [byId(base), byId(mine), byId(theirs)];
  const changed = (round: RoundDraft) => {
    const old = before.get(round.id);
    return !old || canonical(old) !== canonical(round);
  };

  const kept = new Map<string, RoundDraft>();
  for (const id of new Set([...local.keys(), ...remote.keys()])) {
    const [here, there] = [local.get(id), remote.get(id)];
    if (here && there) kept.set(id, changed(here) ? here : there);
    // Removed there, unless it was added or changed here.
    else if (here && changed(here)) kept.set(id, here);
    // Added there; what was removed here stays removed.
    else if (there && !before.has(id)) kept.set(id, there);
  }

  const order = (draft: QuizDraft, only: Map<string, RoundDraft>) =>
    draft.rounds.map((round) => round.id).filter((id) => only.has(id));
  const reordered = order(base, local).join() !== order(mine, before).join();
  const [first, second] = reordered ? [mine, theirs] : [theirs, mine];
  const ids = order(first, kept);
  // What only the other side has goes right after the question it followed there.
  let previous: string | undefined;
  for (const id of order(second, kept)) {
    if (!ids.includes(id)) ids.splice(previous ? ids.indexOf(previous) + 1 : 0, 0, id);
    previous = id;
  }

  return {
    enabled: mine.enabled === base.enabled ? theirs.enabled : mine.enabled,
    podium: mine.podium === base.podium ? theirs.podium : mine.podium,
    rounds: ids.map((id) => kept.get(id) as RoundDraft),
  };
}
