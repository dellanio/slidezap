import { defineMessages } from '../locale.svelte.ts';
import ptBR from './pt-BR.ts';

export const errors = defineMessages(ptBR, () => import('./en.ts'));
