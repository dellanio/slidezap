/* The sentences a screen reader hears about the quiz, one for each cue. */
import type { Messages } from '#lib/i18n/quiz/quiz.pt-BR.ts';
import { LETTERS, type Cue, type QuizView } from './state.ts';

export function sayCue(t: Messages, view: QuizView, cue: Cue | null): string {
  const { question, result, rounds, round } = view;
  switch (cue) {
    case null:
      return '';
    case 'lobby':
      return t.sayLobby(rounds);
    case 'start':
      return question ? t.sayStart(round, rounds, question.seconds, question.question) : '';
    case 'warning':
      return t.sayWarning;
    case 'end':
      return t.timeUp;
    case 'paused':
      return t.sayPaused;
    case 'revealed':
      return result
        ? t.sayRight(LETTERS[result.correct] ?? '', result.options[result.correct]!)
        : '';
    case 'podium':
      return [
        t.podium,
        ...(view.podium ?? []).map(
          (line) => `${t.place(line.place)} ${line.nick}, ${t.points(line.score)}`,
        ),
      ].join('. ');
  }
}
