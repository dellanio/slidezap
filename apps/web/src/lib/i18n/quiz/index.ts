/*
 * Kept apart from the areas of the pages: these words travel with the quiz module, which is only
 * downloaded in a room that has a quiz.
 */
import { defineMessages } from '../locale.svelte.ts';
import ptBR from './quiz.pt-BR.ts';

export const quizText = defineMessages(ptBR, () => import('./quiz.en.ts'));
