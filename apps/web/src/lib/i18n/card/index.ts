import { defineMessages } from '../locale.svelte.ts';
import ptBR from './pt-BR.ts';

export const card = defineMessages(ptBR, () => import('./en.ts'));
