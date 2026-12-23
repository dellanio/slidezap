import { LIMITS } from '@slidezap/protocol';

/** The parts of a pdf.js text item used here. Coordinates are PDF user space: y grows upwards. */
export interface TextRun {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Pieces of text sharing a baseline and a font size. */
export interface Line {
  text: string;
  size: number;
  x: number;
  xEnd: number;
  y: number;
  /** Estimated centre of each UTF-16 unit of `text`. */
  at: Point[];
}

interface Piece {
  str: string;
  size: number;
  x: number;
  y: number;
  width: number;
  /** Unit vector of the baseline. */
  dx: number;
  dy: number;
}

/** Soft hyphen, zero-width and text-direction characters: invisible, and able to disguise text. */
const INVISIBLE = /[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

export function cleanText(text: string): string {
  return text
    .replace(INVISIBLE, '')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim();
}

/** Cuts to at most `max` UTF-16 units, at a space when one is close enough to the end. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1);
  const space = cut.lastIndexOf(' ');
  if (space > max * 0.6) return cut.slice(0, space).trimEnd();
  // Never leave half of a surrogate pair behind.
  return text
    .slice(0, max)
    .replace(/[\ud800-\udbff]$/, '')
    .trimEnd();
}

function toPiece(run: TextRun): Piece | null {
  const [a = 0, b = 0, c = 0, d = 0, x = 0, y = 0] = run.transform;
  const size = Math.hypot(c, d) || run.height;
  if (run.str.trim() === '' || !(size > 0)) return null;
  const length = Math.hypot(a, b) || 1;
  return { str: run.str, size, x, y, width: run.width, dx: a / length, dy: b / length };
}

const isLevel = (piece: Piece) => Math.abs(piece.dy) < 0.01 && piece.dx > 0;

/** Where the unit at fraction `t` of the piece sits, a little above the baseline. */
function pointAt(piece: Piece, t: number): Point {
  const along = piece.width * t;
  const up = piece.size * 0.35;
  return {
    x: piece.x + piece.dx * along - piece.dy * up,
    y: piece.y + piece.dy * along + piece.dx * up,
  };
}

function toLine(pieces: Piece[]): Line {
  const first = pieces[0] as Piece;
  let text = '';
  let end = first.x;
  const at: Point[] = [];
  for (const piece of pieces) {
    if (text !== '' && piece.x - end > piece.size * 0.15 && !/\s$/.test(text)) {
      if (!/^\s/.test(piece.str)) {
        text += ' ';
        at.push(pointAt(piece, 0));
      }
    }
    for (let i = 0; i < piece.str.length; i++) {
      at.push(pointAt(piece, (i + 0.5) / piece.str.length));
    }
    text += piece.str;
    end = piece.x + piece.width;
  }
  return { text, size: first.size, x: first.x, xEnd: end, y: first.y, at };
}

/**
 * Rebuilds the lines of a page, from the top down. Pieces more than `gap` font sizes apart stay
 * separate lines.
 */
export function groupLines(runs: TextRun[], gap = 2): Line[] {
  const pieces = runs
    .map(toPiece)
    .filter((piece) => piece !== null)
    .sort((a, b) => b.y - a.y || a.x - b.x);

  const rows: Piece[][] = [];
  for (const piece of pieces) {
    const row = isLevel(piece)
      ? rows.find((candidate) => {
          const head = candidate[0] as Piece;
          return (
            isLevel(head) &&
            Math.abs(head.y - piece.y) <= head.size * 0.3 &&
            Math.abs(head.size - piece.size) <= head.size * 0.1
          );
        })
      : undefined;
    if (row) row.push(piece);
    else rows.push([piece]);
  }

  const lines: Line[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    let current: Piece[] = [];
    let previous: Piece | undefined;
    for (const piece of row) {
      if (previous) {
        // Some generators fake bold by drawing the same text twice.
        if (piece.str === previous.str && Math.abs(piece.x - previous.x) < piece.size * 0.15) {
          continue;
        }
        if (piece.x - (previous.x + previous.width) > piece.size * gap) {
          lines.push(toLine(current));
          current = [];
        }
      }
      current.push(piece);
      previous = piece;
    }
    lines.push(toLine(current));
  }
  return lines.sort((a, b) => b.y - a.y || a.x - b.x);
}

/** The largest text of the page, or null when the page has no words or numbers. */
export function titleFromRuns(runs: TextRun[]): string | null {
  const lines = groupLines(runs);
  const withLetters = lines.filter((line) => /\p{L}/u.test(line.text));
  const candidates = withLetters.length ? withLetters : lines.filter((l) => /\p{N}/u.test(l.text));
  if (candidates.length === 0) return null;

  const largest = Math.max(...candidates.map((line) => line.size));
  const [first, ...rest] = candidates.filter((line) => line.size >= largest * 0.95);
  const block = [first as Line];
  // A title broken over several lines continues right below, in the same column.
  for (const line of rest) {
    const last = block[block.length - 1] as Line;
    if (last.y - line.y <= largest * 1.8 && line.x < last.xEnd && line.xEnd > last.x) {
      block.push(line);
    }
  }
  const title = clip(cleanText(block.map((line) => line.text).join(' ')), LIMITS.slideTitle);
  return title || null;
}
