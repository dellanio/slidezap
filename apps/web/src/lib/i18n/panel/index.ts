import { defineMessages } from '../locale.svelte.ts';
import ptBR from './pt-BR.ts';

export const panel = defineMessages(ptBR, () => import('./en.ts'));
