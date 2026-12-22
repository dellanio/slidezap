/* What a quiz leaves behind: counts per question and the podium. No participant id. */
import type { QuizDeck, QuizPlace, QuizReport } from '@slidezap/protocol';
import type { QuizPlayer, QuizStore, QuizTiming } from './quizStore.js';

/** A tie can put many people on one step: past this the list is cut. */
const PODIUM_LINES = 10;

export const place = ({ place, nick, score }: QuizPlayer): QuizPlace => ({ place, nick, score });

/** The places on the podium. Whoever never scored is not on it. */
export function podiumOf(ranking: readonly QuizPlayer[], size: number): QuizPlace[] {
  return ranking
    .filter((player) => player.score > 0 && player.place <= size)
    .slice(0, PODIUM_LINES)
    .map(place);
}

export function countsOf(options: number, choices: Iterable<{ choice: number }>): number[] {
  const counts = Array.from({ length: options }, () => 0);
  for (const { choice } of choices) counts[choice] = (counts[choice] ?? 0) + 1;
  return counts;
}

function medianSeconds(answers: readonly QuizTiming[]): number | null {
  if (answers.length === 0) return null;
  const times = answers.map((answer) => answer.ms).sort((a, b) => a - b);
  const middle = (times.length - 1) / 2;
  const median = ((times[Math.floor(middle)] ?? 0) + (times[Math.ceil(middle)] ?? 0)) / 2;
  return Math.round(median / 100) / 10;
}

/** Undefined when nobody joined and no round counted. */
export function buildQuizReport(
  store: QuizStore,
  quiz: QuizDeck,
  done: readonly string[],
): QuizReport | undefined {
  const players = store.playerCount();
  if (players === 0 && done.length === 0) return undefined;
  const timings = store.timings();
  return {
    players,
    podium: podiumOf(store.ranking(), quiz.podium),
    rounds: quiz.rounds
      .filter((round) => done.includes(round.id))
      .map(({ id, question, options, correct }) => {
        const answers = timings.filter((answer) => answer.round === id);
        return {
          question,
          options: [...options],
          correct,
          counts: countsOf(options.length, answers),
          medianSeconds: medianSeconds(answers),
        };
      }),
  };
}
