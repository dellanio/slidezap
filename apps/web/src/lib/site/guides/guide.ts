/**
 * The shape of a guide. The page, its Markdown copy and its structured data are all drawn from
 * the same content, so that none of them says what the others do not.
 */
import type { Question } from '../content.ts';
import { GUIDES, type GuideName } from './addresses.ts';

export type { Question };

export interface Picture {
  /** File under `/images`. */
  file: string;
  width: number;
  height: number;
  alt: string;
  caption: string;
}

export interface Table {
  /** Above the first column there is no title. */
  columns: string[];
  /** The first cell of each row names it. */
  rows: string[][];
}

/** A paragraph is plain text; in it, as in lists and cells, `[words](address)` is a link. */
export type Block = string | { list: string[] } | { steps: string[] } | { table: Table } | Picture;

export interface Guide {
  name: GuideName;
  kind: 'guide' | 'post';
  /** Of the browser tab and of the search result, without the name of the site. */
  title: string;
  description: string;
  heading: string;
  lead: string;
  /** Day the text was last checked, `YYYY-MM-DD`. */
  updated: string;
  published: string;
  sections: { title: string; blocks: Block[] }[];
  questions: Question[];
  closing: string;
}

/** On the button that every guide leads to. */
export const CREATE = 'Criar uma apresentação';

export const headTitle = ({ title }: Guide): string => `${title} | SlideZap`;

export const pathOf = ({ name }: Guide): string => GUIDES[name];

export interface Piece {
  text: string;
  href?: string;
}

/** Cuts a text at its links. */
export function pieces(text: string): Piece[] {
  const found: Piece[] = [];
  let from = 0;
  for (const link of text.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)) {
    if (link.index > from) found.push({ text: text.slice(from, link.index) });
    found.push({ text: link[1] ?? '', href: link[2] ?? '' });
    from = link.index + link[0].length;
  }
  if (from < text.length) found.push({ text: text.slice(from) });
  return found;
}

/** The day in words. */
export const dayOf = (date: string): string =>
  new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date));

/** A heading that never ends a line with a word of one letter. */
export const glued = (heading: string) => heading.replace(/(?<=^|\s)(\S) /g, '$1\u00a0');
