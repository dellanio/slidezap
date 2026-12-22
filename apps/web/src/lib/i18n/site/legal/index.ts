import { defineMessages } from '../../locale.svelte.ts';
import ptBR from './pt-BR.ts';

/** Privacy policy and terms, apart from the rest of the site so only their pages load them. */
export const legal = defineMessages(ptBR, () => import('./en.ts'));
