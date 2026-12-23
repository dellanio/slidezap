/** Tables and bar charts. Both are taken only when every value finds its place. */
import { PHONE_LIMITS, type PhoneContent } from '@slidezap/protocol';
import { area, around, holds, middle, right, type Box } from './geometry.js';
import { rowsOf } from './flow.js';
import type { PageParts, Shape, TextLine } from './page.js';

export interface Grid {
  content: PhoneContent;
  /** Where it was drawn: whatever is in here is already told by the content. */
  region: Box;
}

const AMOUNT =
  /^(?:R\$|US\$|\$|€|£|[+±-])?\s?[\d.,]*\d\s?(?:%|‰|x|k|m|mil|mi|bi|tri|pp|p\.p\.)?$/iu;
export const isAmount = (text: string) => AMOUNT.test(text);

/** The number in a label, with the point or comma of either language. */
export function amountOf(label: string): number {
  const digits = label.replace(/[^\d.,]/g, '');
  const decimal = Math.max(digits.lastIndexOf(','), digits.lastIndexOf('.'));
  if (decimal === -1) return Number(digits);
  const whole = digits.slice(0, decimal).replace(/[.,]/g, '');
  const rest = digits.slice(decimal + 1);
  const repeated =
    (digits.match(/[.,]/g) ?? []).length > 1 && new Set(digits.match(/[.,]/g)).size === 1;
  // One separator before exactly three digits marks thousands: 1.234 and 1,234.
  const thousands =
    repeated || (rest.length === 3 && !/[.,]/.test(digits.slice(0, decimal)) && whole !== '0');
  return Number(thousands ? whole + rest : `${whole || 0}.${rest || 0}`);
}

const spread = (values: number[]) => Math.max(...values) - Math.min(...values);

/** Whether rules or filled cells show that the rows are rows, and not columns of a text. */
function isRuled(rows: TextLine[][], shapes: Shape[], region: Box): boolean {
  const rules = shapes.filter(
    ({ kind, w, h, y }) =>
      kind === 'path' &&
      h <= region.h * 0.02 &&
      w >= region.w * 0.5 &&
      y >= region.y - region.h * 0.2 &&
      y <= region.y + region.h * 1.2,
  );
  if (new Set(rules.map(({ y }) => Math.round(y))).size >= 2) return true;
  const filled = rows.filter((row) =>
    row.some((cell) =>
      shapes.some(
        (shape) =>
          shape.kind === 'path' &&
          holds(shape, cell) &&
          rows.filter((other) => other.some((line) => holds(shape, line))).length === 1,
      ),
    ),
  );
  return filled.length >= rows.length / 2;
}

export function tableOf(title: string, lines: TextLine[], page: PageParts): Grid | null {
  const rows = rowsOf(lines);
  const [first, ...rest] = rows;
  const columns = rest[0]?.length ?? 0;
  if (!first || rest.length < 2 || columns < 2 || columns > PHONE_LIMITS.cells + 1) return null;
  if (rest.some((row) => row.length !== columns)) return null;

  const tolerance = page.width * 0.015;
  const spans = Array.from({ length: columns }, (_, i) => {
    const cells = rest.map((row) => row[i] as TextLine);
    const aligned = [
      cells.map((cell) => cell.x),
      cells.map((cell) => middle(cell).x),
      cells.map(right),
    ].some((edge) => spread(edge) <= tolerance);
    return aligned ? around(cells) : null;
  });
  if (!spans.every((span) => span !== null)) return null;
  if (spans.some((span, i) => i > 0 && span.x <= right(spans[i - 1] as Box))) return null;

  const numeric = (row: TextLine[]) => row.slice(1).filter((cell) => /\d/.test(cell.text)).length;
  const cells = rest.length * (columns - 1);
  const measured = rest.reduce((sum, row) => sum + numeric(row), 0) >= cells / 2;
  if (!measured && !isRuled(rows, page.shapes, around(lines))) return null;

  // A first row with values like the others is not the head.
  const headless = measured && first.length === columns && numeric(first) >= (columns - 1) / 2;
  const head = Array.from({ length: columns }, () => '');
  if (!headless) {
    for (const cell of first) {
      const distances = spans.map((span) => Math.abs(middle(span).x - middle(cell).x));
      const near = spans.findIndex((span) => cell.x < right(span) && right(cell) > span.x);
      const at = near === -1 ? distances.indexOf(Math.min(...distances)) : near;
      if (head[at] !== '') return null;
      head[at] = cell.text;
    }
  }
  const body = headless ? rows : rest;
  if (body.length > PHONE_LIMITS.rows) return null;
  return {
    content: {
      kind: 'table',
      title,
      head,
      rows: body.map(([name, ...others]) => ({
        name: name?.text ?? '',
        cells: others.map((cell) => cell.text),
      })),
    },
    region: around(lines),
  };
}

/** Pairs every name with one amount along an axis, or gives up. */
function pairs(names: TextLine[], amounts: TextLine[], axis: 'x' | 'y', tolerance: number) {
  const taken = new Set<TextLine>();
  const found = names.map((name) => {
    const amount = amounts.find(
      (candidate) =>
        !taken.has(candidate) &&
        Math.abs(middle(candidate)[axis] - middle(name)[axis]) <= tolerance,
    );
    if (amount) taken.add(amount);
    return amount ? { name, amount } : null;
  });
  return found.every((pair) => pair !== null) ? found : null;
}

/** The bars must be as long as the values say: that is what proves the reading right. */
export function chartOf(title: string, lines: TextLine[], page: PageParts): Grid | null {
  const amounts = lines.filter((line) => isAmount(line.text));
  const names = lines.filter((line) => !isAmount(line.text));
  if (amounts.length < 2 || amounts.length !== names.length) return null;
  if (amounts.length > PHONE_LIMITS.points) return null;
  const solid = page.shapes.filter((shape) => shape.kind === 'path' && shape.simple);

  for (const axis of ['x', 'y'] as const) {
    const size = axis === 'x' ? page.width : page.height;
    const found = pairs(names, amounts, axis, size * 0.03);
    if (!found) continue;
    const points = found
      .map(({ name, amount }) => ({ name, amount, value: amountOf(amount.text) }))
      .sort((a, b) => middle(a.name)[axis] - middle(b.name)[axis]);
    const length = (bar: Box) => (axis === 'x' ? bar.h : bar.w);
    const barsAt = (line: TextLine) =>
      solid.filter(
        (shape) =>
          Math.abs(middle(shape)[axis] - middle(line)[axis]) <= size * 0.03 &&
          (axis === 'x' ? shape.w : shape.h) < size * 0.3,
      );
    const largest = points.reduce((a, b) => (b.value > a.value ? b : a));
    if (!(largest.value > 0)) continue;
    for (const reference of barsAt(largest.name)) {
      const scale = length(reference) / largest.value;
      const slack = length(reference) * 0.05;
      const bars = points.map(({ name, value }) =>
        value * scale <= slack
          ? reference
          : barsAt(name).find((bar) => Math.abs(length(bar) - value * scale) <= slack),
      );
      if (length(reference) < size * 0.05 || !bars.every((bar) => bar !== undefined)) continue;
      return {
        content: {
          kind: 'chart',
          title,
          points: points.map(({ name, amount, value }) => ({
            name: name.text,
            value,
            label: amount.text,
          })),
        },
        region: around([...lines, ...bars]),
      };
    }
  }
  return null;
}

/** Boxes drawn behind pieces of text, when they hold all of it. From the top left on. */
export function cardsOf(lines: TextLine[], page: PageParts): TextLine[][] | null {
  const boxes = page.shapes.filter(
    (shape) =>
      shape.kind === 'path' &&
      shape.simple &&
      area(shape) < page.width * page.height * 0.7 &&
      lines.some((line) => holds(shape, line)) &&
      !lines.every((line) => holds(shape, line)),
  );
  const outer = boxes.filter(
    (box) =>
      !boxes.some((other) => other !== box && area(other) > area(box) * 1.02 && holds(other, box)),
  );
  const cards = new Map<string, { box: Box; lines: TextLine[] }>();
  for (const line of lines) {
    const box = outer.find((candidate) => holds(candidate, line));
    if (!box) return null;
    // A fill and its outline are two shapes in the same place.
    const key = [box.x, box.y, box.w, box.h].map((v) => Math.round(v / 4)).join();
    const card = cards.get(key) ?? { box, lines: [] };
    card.lines.push(line);
    cards.set(key, card);
  }
  if (cards.size < 2) return null;
  const sorted = [...cards.values()].sort((a, b) => a.box.y - b.box.y);
  const placed: { box: Box; lines: TextLine[] }[][] = [];
  for (const card of sorted) {
    const row = placed.at(-1);
    if (row?.[0] && card.box.y < middle(row[0].box).y) row.push(card);
    else placed.push([card]);
  }
  return placed.flatMap((row) => row.sort((a, b) => a.box.x - b.box.x).map((card) => card.lines));
}
