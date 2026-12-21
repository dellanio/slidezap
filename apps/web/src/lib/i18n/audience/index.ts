import { defineMessages } from '../locale.svelte.ts';
import ptBR from './pt-BR.ts';

export const audience = defineMessages(ptBR, () => import('./en.ts'));
