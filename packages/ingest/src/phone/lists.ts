/** Lists with bullets or numbers. */
import type { PhoneItem } from '@slidezap/protocol';
import { right } from './geometry.js';
import { byBaseline, columnsOf, textOf } from './flow.js';
import type { TextLine } from './page.js';

/** Always a bullet, even glued to the text. */
const BULLET = /^[•◦▪▫●○■□‣⁃∙➢➤►▶✓✔✗✘❖◆◇❑❒\uf000-\uf0ff]\s*/u;
/** A bullet when a space follows. */
const DASH = /^[-–—*·»>]\s+/u;
const LONE = /^(?:[•◦▪▫●○■□‣⁃∙➢➤►▶✓✔✗✘❖◆◇❑❒\uf000-\uf0ff·»>*–—-]|[§üØvqo])$/u;
const NUMBER = /^0?(\d{1,2})\s?[.)ºª°-]\s*/u;
const LONE_NUMBER = /^0?(\d{1,2})[.)ºª°-]?$/u;

interface Entry {
  line: TextLine;
  /** Left edge of the bullet, or null for a line without one. */
  mark: number | null;
  number: number | null;
}

export interface Group {
  head: TextLine[];
  items: { text: TextLine[]; detail: TextLine[][] }[];
}

export interface List {
  columns: Group[][];
  numbered: boolean;
  /** Bullets and numbers left out of the texts. */
  dropped: string[];
}

const cut = (line: TextLine, mark: string): TextLine => {
  const text = line.text.slice(mark.length);
  // The bullet takes some of the width; how much matters little.
  const width = (line.w * mark.length) / line.text.length;
  return { ...line, text, x: line.x + width, w: line.w - width };
};

/** Finds the bullet of every line, be it part of the line or standing alone to its left. */
function entriesOf(lines: TextLine[], pageWidth: number, dropped: string[]): Entry[] {
  const rest = new Set(lines);
  const entries: Entry[] = [];
  const beside = (mark: TextLine) =>
    [...rest]
      .filter(
        (line) =>
          line !== mark &&
          line.x >= right(mark) - 1 &&
          line.x - right(mark) < pageWidth * 0.08 &&
          Math.abs(line.baseline - mark.baseline) <= Math.max(line.size, mark.size) * 0.5 &&
          !LONE.test(line.text),
      )
      .sort((a, b) => a.x - b.x)[0];

  for (const mark of lines) {
    const number = LONE_NUMBER.exec(mark.text)?.[1];
    if (!LONE.test(mark.text) && !number) continue;
    const line = beside(mark);
    if (!line) continue;
    rest.delete(mark);
    rest.delete(line);
    dropped.push(mark.text);
    entries.push({ line, mark: mark.x, number: number ? Number(number) : null });
  }
  for (const line of rest) {
    const mark = (BULLET.exec(line.text) ?? DASH.exec(line.text))?.[0];
    const number = NUMBER.exec(line.text);
    const found = mark ?? number?.[0];
    if (!found || found.length === line.text.length) {
      entries.push({ line, mark: null, number: null });
      continue;
    }
    dropped.push(found.trim());
    entries.push({
      line: cut(line, found),
      mark: line.x,
      number: mark ? null : Number(number?.[1]),
    });
  }
  return entries.sort((a, b) => byBaseline(a.line, b.line));
}

/** One, two, three: anything else is a year, a measure or a page. */
const counts = (numbers: number[]) => numbers.length >= 2 && numbers.every((n, i) => n === i + 1);

function groupsOf(entries: Entry[]): Group[] | null {
  const base = Math.min(...entries.map(({ mark }) => mark ?? Infinity));
  const groups: Group[] = [];
  let last: TextLine | undefined;
  /** The text the next line may continue. */
  let open: TextLine[] | undefined;
  for (const { line, mark } of entries) {
    const group = groups.at(-1);
    const item = group?.items.at(-1);
    if (mark !== null) {
      if (item && mark > base + line.size * 0.5) {
        open = [line];
        item.detail.push(open);
      } else {
        open = [line];
        const next = { text: open, detail: [] };
        if (group) group.items.push(next);
        else groups.push({ head: [], items: [next] });
      }
    } else if (item && open && last && line.x > base + line.size * 0.4) {
      const apart = line.baseline - last.baseline > last.size * 1.9;
      const other = Math.abs(line.size - last.size) > last.size * 0.08;
      if (apart) return null;
      if (other) {
        open = [line];
        item.detail.push(open);
      } else {
        open.push(line);
      }
    } else if (group && !item) {
      group.head.push(line);
    } else {
      groups.push({ head: [line], items: [] });
      open = undefined;
    }
    last = line;
  }
  return groups.every((group) => group.items.length > 0) ? groups : null;
}

/** Null when the lines are not a list, or not one that can be told apart. */
export function listOf(lines: TextLine[], pageWidth: number): List | null {
  const dropped: string[] = [];
  const entries = entriesOf(lines, pageWidth, dropped);
  const marked = entries.filter(({ mark }) => mark !== null);
  const numbers = marked.flatMap(({ number }) => (number === null ? [] : [number]));
  if (marked.length === 0) return null;
  if (
    numbers.length > 0 &&
    (numbers.length !== marked.length || !counts([...numbers].sort((a, b) => a - b)))
  ) {
    return null;
  }

  const byLine = new Map(entries.map((entry) => [entry.line, entry]));
  // The strip between two columns is measured from the bullet, not from the text.
  const placed = entries.map(({ line, mark }) => {
    const x = mark ?? line.x;
    const box = { ...line, x, w: right(line) - x };
    byLine.set(box, byLine.get(line) as Entry);
    return box;
  });
  const columns = columnsOf(placed, pageWidth * 0.02).map((column) =>
    groupsOf(
      column.map((box) => byLine.get(box) as Entry).sort((a, b) => byBaseline(a.line, b.line)),
    ),
  );
  if (!columns.every((column) => column !== null)) return null;
  return { columns, numbered: numbers.length > 0, dropped };
}

export const itemOf = ({ text, detail }: Group['items'][number]): PhoneItem => ({
  text: textOf(text),
  ...(detail.length > 0 && { detail: detail.map(textOf) }),
});

/** Every item of a group, sub-items included, as plain lines. */
export const flat = (group: Group): string[] =>
  group.items.flatMap(({ text, detail }) => [textOf(text), ...detail.map(textOf)]);
