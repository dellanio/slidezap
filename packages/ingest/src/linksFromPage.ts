import { LIMITS, linkDomain, parseLinkUrl, type DeckLink } from '@slidezap/protocol';
import { cleanText, clip, groupLines, type Line, type Point, type TextRun } from './text.js';

/** The parts of a pdf.js annotation used here. */
export interface PageAnnotation {
  subtype?: string;
  url?: string;
  /** What the file says, kept by pdf.js even when it does not consider the address safe. */
  unsafeUrl?: string;
  rect?: number[];
}

export interface FoundLink {
  slide: number;
  label: string;
  url: string;
}

interface Box {
  left: number;
  bottom: number;
  right: number;
  top: number;
}

interface Placed extends FoundLink {
  at: Point;
}

const TEXT_URL = /(?<![\p{L}\p{N}@._/-])(?:https?:\/\/|www\.)[^\s<>"“”«»`]+/giu;
const WWW_HOST = /^www\.[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/iu;

function toBox(rect: number[] | undefined): Box | null {
  if (!rect || rect.length < 4) return null;
  const [x1, y1, x2, y2] = rect as [number, number, number, number];
  return {
    left: Math.min(x1, x2),
    bottom: Math.min(y1, y2),
    right: Math.max(x1, x2),
    top: Math.max(y1, y2),
  };
}

const inside = (point: Point, box: Box) =>
  point.x >= box.left - 1 &&
  point.x <= box.right + 1 &&
  point.y >= box.bottom - 1 &&
  point.y <= box.top + 1;

/** A link broken over two lines comes as two boxes, one right under the other. */
const adjacent = (a: Box, b: Box) =>
  Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top) <=
  Math.min(a.top - a.bottom, b.top - b.bottom) / 2;

/** The words of the page whose middle falls inside one of the boxes. */
function textUnder(lines: Line[], boxes: Box[]): string {
  const words: string[] = [];
  for (const line of lines) {
    for (const match of line.text.matchAll(/\S+/g)) {
      const first = line.at[match.index] as Point;
      const last = line.at[match.index + match[0].length - 1] as Point;
      const middle = { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
      if (boxes.some((box) => inside(middle, box))) words.push(match[0]);
    }
  }
  return cleanText(words.join(' '));
}

const bare = (address: string) =>
  address
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/+$/, '');

/** Whether the text is just the address written out, possibly cut or broken over lines. */
function isAddress(text: string, url: string): boolean {
  const compact = text.replace(/\s/g, '');
  if (bare(compact) === bare(url)) return true;
  if (!/^(?:https?:\/\/|www\.)/i.test(compact)) return false;
  return !text.includes(' ') || bare(url).startsWith(bare(compact).replace(/(?:\.{3}|…)$/, ''));
}

function labelFor(text: string, url: string): string {
  const useful = /[\p{L}\p{N}]/u.test(text) && !isAddress(text, url);
  return clip(useful ? text : linkDomain(url), LIMITS.linkLabel);
}

/** Drops the punctuation of the sentence around an address. */
function trimAddress(found: string): string {
  let address = found;
  for (;;) {
    const last = address.slice(-1);
    const pair = { ')': '(', ']': '[', '}': '{' }[last];
    const unbalanced =
      pair !== undefined && address.split(pair).length < address.split(last).length;
    if (!unbalanced && !/[.,;:!?'’…·•]/.test(last)) return address;
    address = address.slice(0, -1);
  }
}

function annotationLinks(slide: number, annotations: PageAnnotation[], lines: Line[]) {
  const boxesByUrl = new Map<string, Box[]>();
  for (const annotation of annotations) {
    if (annotation.subtype !== 'Link') continue;
    const url = parseLinkUrl(annotation.url ?? annotation.unsafeUrl ?? '');
    const box = toBox(annotation.rect);
    if (url === null || box === null) continue;
    boxesByUrl.set(url, [...(boxesByUrl.get(url) ?? []), box]);
  }

  const links: Placed[] = [];
  for (const [url, boxes] of boxesByUrl) {
    // The same address may be linked from several places: label it with the first that has text.
    const groups: Box[][] = [];
    for (const box of boxes) {
      const group = groups.find((members) => members.some((other) => adjacent(other, box)));
      if (group) group.push(box);
      else groups.push([box]);
    }
    const text = groups
      .map((group) => textUnder(lines, group))
      .find((t) => t && !isAddress(t, url));
    const [box] = boxes as [Box, ...Box[]];
    links.push({
      slide,
      url,
      label: labelFor(text ?? '', url),
      at: { x: box.left, y: box.top },
    });
  }
  return { links, boxes: [...boxesByUrl.values()].flat() };
}

/**
 * Links of one page, in reading order, without repetition. An address written under a link
 * annotation is not listed again: the annotation says where it really leads.
 */
export function linksFromPage(
  slide: number,
  annotations: PageAnnotation[],
  runs: TextRun[],
): FoundLink[] {
  const lines = groupLines(runs);
  const { links, boxes } = annotationLinks(slide, annotations, lines);
  const seen = new Set(links.map((link) => link.url));

  for (const line of lines) {
    for (const match of line.text.matchAll(TEXT_URL)) {
      const address = trimAddress(match[0]);
      const isWww = /^www\./i.test(address);
      if (isWww && !WWW_HOST.test(address)) continue;
      const url = parseLinkUrl(isWww ? `https://${address}` : address);
      const at = line.at[match.index + Math.floor(address.length / 2)] as Point;
      if (url === null || seen.has(url) || boxes.some((box) => inside(at, box))) continue;
      seen.add(url);
      links.push({
        slide,
        url,
        label: labelFor('', url),
        at: line.at[match.index] as Point,
      });
    }
  }

  return links
    .sort((a, b) => b.at.y - a.at.y || a.at.x - b.at.x)
    .map(({ at: _at, ...link }) => link);
}

/** Gives the links of the whole deck their ids, keeping as many as a deck may hold. */
export function numberLinks(found: FoundLink[]): DeckLink[] {
  return found
    .slice(0, LIMITS.linksPerDeck)
    .map((link, index) => ({ id: `l${index + 1}`, ...link, active: true }));
}
