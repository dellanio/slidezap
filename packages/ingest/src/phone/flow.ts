/** Lines into rows, columns and paragraphs. */
import { right } from './geometry.js';
import type { TextLine } from './page.js';

export const byBaseline = (a: TextLine, b: TextLine) => a.baseline - b.baseline || a.x - b.x;

const sameRow = (a: TextLine, b: TextLine) =>
  Math.abs(a.baseline - b.baseline) <= Math.min(a.size, b.size) * 0.4;

/** From the top down, each row from left to right. */
export function rowsOf(lines: TextLine[]): TextLine[][] {
  const rows: TextLine[][] = [];
  for (const line of [...lines].sort(byBaseline)) {
    const row = rows.find(([first]) => first && sameRow(first, line));
    if (row) row.push(line);
    else rows.push([line]);
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x));
}

/** Groups of lines with an empty strip between them, from left to right. */
export function columnsOf(lines: TextLine[], strip: number): TextLine[][] {
  const columns: { end: number; lines: TextLine[] }[] = [];
  for (const line of [...lines].sort((a, b) => a.x - b.x)) {
    const last = columns.at(-1);
    if (last && line.x < last.end + strip) {
      last.lines.push(line);
      last.end = Math.max(last.end, right(line));
    } else {
      columns.push({ end: right(line), lines: [line] });
    }
  }
  return columns.map((column) => column.lines.sort(byBaseline));
}

const spread = (values: number[]) => Math.max(...values) - Math.min(...values);

/** One line per row, all of them against the same edge or around the same axis. */
export function isColumn(lines: TextLine[], pageWidth: number): boolean {
  if (lines.length === 0) return true;
  return (
    rowsOf(lines).every((row) => row.length === 1) &&
    (spread(lines.map((line) => line.x)) <= pageWidth * 0.08 ||
      spread(lines.map((line) => line.x + line.w / 2)) <= pageWidth * 0.04 ||
      spread(lines.map(right)) <= pageWidth * 0.04)
  );
}

/** Rows and columns of plain cells: read column by column, a table would make no sense. */
export function isGrid(columns: TextLine[][]): boolean {
  const [first = [], ...others] = columns;
  if (first.length < 3 || others.some((column) => column.length !== first.length)) return false;
  const [head, next] = first;
  if (head && next && head.size > next.size * 1.08) return false;
  return rowsOf(columns.flat()).length === first.length;
}

export interface Paragraph {
  text: string;
  size: number;
  lines: TextLine[];
}

const joined = (a: string, b: string) =>
  /\p{L}-$/u.test(a) && /^\p{Ll}/u.test(b) ? a + b : `${a} ${b}`;

export const textOf = (lines: TextLine[]) =>
  lines
    .map((line) => line.text)
    .reduce(joined, '')
    .trim();

/** Whether `next` is the rest of the sentence that `line` could not hold. */
function continues(
  line: TextLine,
  next: TextLine,
  { widest, pitch, pageWidth }: { widest: number; pitch: number; pageWidth: number },
): boolean {
  if (Math.abs(line.size - next.size) > line.size * 0.08) return false;
  if (next.baseline - line.baseline > Math.min(pitch * 1.25, line.size * 2)) return false;
  if (/^[\p{Ll},;)]/u.test(next.text)) return true;
  const [word = ''] = next.text.split(' ');
  const wordWidth = (word.length / next.text.length) * next.w;
  // The next word would have fitted, so the line was broken on purpose.
  if (line.w + line.size * 0.3 + wordWidth < widest * 0.97) return false;
  // Names and dates under a title: few words each, all with a capital.
  if (widest < pageWidth * 0.35 && /^[\p{Lu}\p{N}]/u.test(next.text)) return false;
  return !/[.!?:]$/.test(line.text) || line.w > widest * 0.9;
}

/** The paragraphs of a single column. */
export function paragraphsOf(lines: TextLine[], pageWidth: number): Paragraph[] {
  const sorted = [...lines].sort(byBaseline);
  const widest = Math.max(...sorted.map((line) => line.w));
  const pitches = sorted
    .slice(1)
    .map((line, i) => line.baseline - (sorted[i]?.baseline ?? 0))
    .filter((pitch) => pitch > 0);
  const pitch = Math.min(...pitches, Infinity);
  // A list of a few words per line never ran out of room.
  const room = Math.max(widest, pageWidth * 0.22);

  const paragraphs: Paragraph[] = [];
  for (const line of sorted) {
    const current = paragraphs.at(-1);
    const last = current?.lines.at(-1);
    if (current && last && continues(last, line, { widest: room, pitch, pageWidth })) {
      current.lines.push(line);
      current.text = textOf(current.lines);
    } else {
      paragraphs.push({ text: line.text, size: line.size, lines: [line] });
    }
  }
  return paragraphs;
}
