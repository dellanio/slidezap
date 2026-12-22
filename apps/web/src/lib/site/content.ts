/**
 * What the public pages say, in the order they say it. The pages, the structured data and the
 * plain text files for search engines and assistants all read it from here.
 */
import { LIMITS } from '@slidezap/protocol/limits';
import type { Messages } from '../i18n/site/pt-BR.ts';

export const REPOSITORY = 'https://github.com/dellanio/slidezap';

const limits = [
  LIMITS.decksPerAccount,
  LIMITS.deckBytes / 2 ** 20,
  LIMITS.slidesPerDeck,
  LIMITS.audiencePerRoom,
] as const;

export const stepsOf = ({ steps }: Messages) => [steps.upload, steps.open, steps.control];

export const speakerLines = ({ speakers }: Messages): string[] => [
  speakers.pdf,
  speakers.notes,
  speakers.offline,
  speakers.summary,
  speakers.limits(...limits),
];

export interface Question {
  question: string;
  answer: string;
}

export const questionsOf = ({ questions: q }: Messages): Question[] => [
  q.what,
  q.account,
  q.remote,
  q.formats,
  q.quiz,
  q.offline,
  { question: q.price.question, answer: q.price.answer(...limits) },
];
