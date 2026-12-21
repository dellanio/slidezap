import { LIMITS } from '@slidezap/protocol';

/** The first title of a presentation: the file name without extension, tidied up. */
export function titleFromFileName(name: string, fallback: string): string {
  const title = name
    .replace(/\.pdf$/i, '')
    .replace(/[_\s\p{Cc}\p{Cf}]+/gu, ' ')
    .trim()
    .slice(0, LIMITS.deckTitle)
    // Never leave half of a surrogate pair behind.
    .replace(/[\ud800-\udbff]$/, '')
    .trim();
  return title || fallback;
}
