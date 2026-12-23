/** What the drawings need to know about a slide, worked out before any of them is on the screen. */
import { ink, type PhoneColors, type PhoneContent, type PhoneItem } from '@slidezap/protocol';

const letters = (text: string): number => [...text].length;

/** Letters in the longest word: a title shrinks before a word is cut in two. */
export const longestWord = (text: string): number => Math.max(1, ...text.split(/\s+/).map(letters));

/** Width of an amount, counted in digits: `R$` and `%` take more room than a comma does. */
export const amountWidth = (text: string): number =>
  [...text].reduce((sum, letter) => {
    if (/[\s.,:;'’/|]/.test(letter)) return sum + 0.55;
    return sum + (/[%‰$€£@&mwMW]/.test(letter) ? 1.65 : 1);
  }, 0);

/** From 1, for the few words the layouts were drawn with, down to a half. */
export function titleScale(text: string): number {
  const size = letters(text);
  if (size <= 30) return 1;
  if (size <= 50) return 0.86;
  if (size <= 80) return 0.72;
  return size <= 120 ? 0.6 : 0.5;
}

const itemLetters = ({ text, detail = [] }: PhoneItem): number =>
  letters(text) + detail.reduce((sum, line) => sum + letters(line), 0);

/** The same for what comes under the title: above 1 when there is next to nothing to read. */
export function bodyScale(content: PhoneContent): number {
  let size = 0;
  let parts = 1;
  if (content.kind === 'topics') {
    size = content.items.reduce((sum, item) => sum + itemLetters(item), 0);
    parts = content.items.length;
  } else if (content.kind === 'text') {
    size = content.paragraphs.reduce((sum, paragraph) => sum + letters(paragraph), 0);
  } else if (content.kind === 'sides') {
    const items = content.sides.flatMap((side) => side.items);
    size = items.reduce((sum, item) => sum + letters(item), 0);
    parts = items.length;
  } else if (content.kind === 'quote') {
    size = letters(content.text) * 1.6;
  }
  if (size <= 70 && parts <= 4) return 1.2;
  if (size <= 180 && parts <= 5) return 1;
  if (size <= 340 && parts <= 7) return 0.88;
  return size <= 560 ? 0.78 : 0.7;
}

/** Items that fill the whole width; the short ones go side by side, two by two. */
export function wideItems(items: readonly PhoneItem[]): boolean[] {
  const wide = items.map((item) => itemLetters(item) > 34 || longestWord(item.text) > 12);
  let open: number | null = null;
  for (let at = 0; at <= wide.length; at += 1) {
    if (at < wide.length && !wide[at]) {
      open = open === null ? at : null;
    } else if (open !== null) {
      // Nobody to share the line with.
      wide[open] = true;
      open = null;
    }
  }
  return wide;
}

/** Which columns hold amounts, drawn big; the others hold words. */
export function amountColumns(rows: readonly { cells: string[] }[]): boolean[] {
  const width = Math.max(0, ...rows.map((row) => row.cells.length));
  return Array.from({ length: width }, (_, column) => {
    const cells = rows.map((row) => row.cells[column] ?? '').filter(Boolean);
    return cells.length > 0 && cells.every((cell) => /\d/.test(cell) && letters(cell) <= 8);
  });
}

export interface Bar {
  name: string;
  label: string;
  /** From 0 to 100. */
  size: number;
  top: boolean;
}

export function barsOf(points: readonly { name: string; value: number; label: string }[]): {
  bars: Bar[];
  /** Few and short enough to stand side by side. */
  upright: boolean;
} {
  const max = Math.max(0, ...points.map((point) => point.value));
  return {
    bars: points.map(({ name, value, label }) => ({
      name,
      label,
      size: max > 0 ? Math.round((Math.max(0, value) / max) * 100) : 0,
      top: max > 0 && value === max,
    })),
    upright:
      points.length >= 3 &&
      points.length <= 6 &&
      points.every(({ name, label }) => letters(name) <= 5 && letters(label) <= 4),
  };
}

// ---------------------------------------------------------------- colours

/** `share` of `over` on top of `ground`. */
export function mix(over: string, ground: string, share: number): string {
  const part = (hex: string, at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5]
    .map((at) => Math.round(part(over, at) * share + part(ground, at) * (1 - share)))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')}`;
}

/** The colours as CSS variables, each ground with the text that reads best on it. */
export function colorStyle(colors: PhoneColors): string {
  const { strong, second, glow, soft, dark, night } = colors;
  return Object.entries({
    strong,
    second,
    glow,
    soft,
    dark,
    night,
    'on-strong': ink(strong, colors),
    'on-second': ink(second, colors),
    'on-soft': ink(soft, colors),
    'on-glow': ink(glow, colors),
    /** Supporting text: on white, and on `night`. */
    quiet: mix(dark, '#ffffff', 0.76),
    'quiet-on-night': mix('#ffffff', night, 0.8),
    'line-on-night': mix('#ffffff', night, 0.28),
    /** Behind the pieces of `tiles`. */
    tray: mix(dark, '#ffffff', 0.15),
  })
    .map(([name, value]) => `--${name}:${value}`)
    .join(';');
}
