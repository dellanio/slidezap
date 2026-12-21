import type { ReactionKind } from '@slidezap/protocol';
import type { IconName } from './icons.ts';

export const REACTION_ICONS: Record<ReactionKind, IconName> = {
  clap: 'palma',
  heart: 'coracao',
  idea: 'lampada',
  laugh: 'riso',
  wow: 'surpresa',
  doubt: 'duvida',
};
