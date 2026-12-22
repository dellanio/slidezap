/* The rules of a nickname. It is the one thing a person in the audience writes that others see. */
import { QUIZ_LIMITS } from '@slidezap/protocol';
import { FRAGMENTS, WHOLE_WORDS } from './quizWords.js';

/**
 * Latin letters, digits, space and `_ . -`. Other scripts have letters that look like Latin
 * ones, which would get around both the filter and the uniqueness, and some are invisible.
 */
const ALLOWED = /^(?:(?=\p{L})\p{Script=Latin}|[0-9 _.-])+$/u;
/** What is left of a nickname once folded. Anything else is a look-alike, as in small capitals. */
const PLAIN = /^[a-z0-9 _.-]+$/;
const VISIBLE = /[\p{L}0-9]/u;
const SEPARATORS = /[ _.-]+/;
const SWAPS: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '@': 'a',
  $: 's',
};

export type NickCheck =
  /** `key` is what must be unique in the room: the nickname without case and accents. */
  { ok: true; nick: string; key: string } | { ok: false; reason: 'invalid' | 'blocked' };

/** Letters with a stroke or joined, which do not come apart into a letter and an accent. */
const STROKES: Record<string, string> = {
  ø: 'o',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  ħ: 'h',
  ŧ: 't',
  ı: 'i',
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  þ: 'th',
};

const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[øłđðħŧıßæœþ]/g, (char) => STROKES[char] as string);

const unswap = (word: string) => word.replace(/[01345@$]/g, (char) => SWAPS[char] as string);

function badWord(word: string): boolean {
  // A number is a number: `Player 455` spells nothing.
  if (/^\d+$/.test(word)) return false;
  // Also without the digits around it, as in `word2000`.
  return [unswap(word), unswap(word.replace(/^\d+|\d+$/g, ''))].some(
    (form) =>
      WHOLE_WORDS.has(form) ||
      (form.endsWith('s') && WHOLE_WORDS.has(form.slice(0, -1))) ||
      FRAGMENTS.some((fragment) => form.includes(fragment)),
  );
}

/** Word by word, and all of it joined, which catches letters spelled apart. */
export function isOffensive(text: string): boolean {
  const words = fold(text).split(SEPARATORS).filter(Boolean);
  return [...words, words.join('')].some(badWord);
}

export function checkNick(raw: string): NickCheck {
  const nick = raw.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  const length = [...nick].length;
  const fits = length >= QUIZ_LIMITS.minNick && length <= QUIZ_LIMITS.maxNick;
  if (!fits || !ALLOWED.test(nick) || !VISIBLE.test(nick)) return { ok: false, reason: 'invalid' };
  const key = fold(nick);
  if (!PLAIN.test(key)) return { ok: false, reason: 'invalid' };
  if (isOffensive(nick)) return { ok: false, reason: 'blocked' };
  return { ok: true, nick, key };
}
