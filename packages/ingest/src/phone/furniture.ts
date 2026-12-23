/** What a template repeats on every slide: logos, footers and page numbers. */
import type { PageParts, Shape, TextLine } from './page.js';
import { bottom } from './geometry.js';

const MARGIN = 0.12;

const place = (page: PageParts, box: { x: number; y: number }) =>
  `${Math.round((box.x / page.width) * 200)}:${Math.round((box.y / page.height) * 200)}`;

const shapeKey = (page: PageParts, shape: Shape) =>
  `${shape.kind}:${place(page, shape)}:${place(page, { x: shape.w, y: shape.h })}`;
const lineKey = (page: PageParts, line: TextLine) =>
  `${place(page, line)}:${line.text.replace(/\d+/g, '#')}`;

const inMargin = (page: PageParts, line: TextLine) =>
  bottom(line) < page.height * MARGIN || line.y > page.height * (1 - MARGIN);

/** "7", "7/12", "Slide 7" or "7 | Company" on the seventh slide. */
const isPageNumber = (n: number, line: TextLine) =>
  new RegExp(`^(?:\\p{L}+\\.? )?0*${n}(?: ?(?:/|\\||-|de|of) ?\\d{1,3})?$`, 'iu').test(line.text);

function count(keys: string[][]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const page of keys) {
    for (const key of new Set(page)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/** Takes out the repeated text, and marks the repeated drawings. */
export function withoutFurniture(pages: PageParts[]): PageParts[] {
  const often = Math.max(3, Math.ceil(pages.length * 0.25));
  const shapes = count(pages.map((page) => page.shapes.map((shape) => shapeKey(page, shape))));
  const lines = count(pages.map((page) => page.lines.map((line) => lineKey(page, line))));

  return pages.map((page) => {
    const largest = Math.max(...page.lines.map((line) => line.size), 0);
    const kept = page.lines.filter((line) => {
      if (!inMargin(page, line) || line.size >= largest * 0.95) return true;
      return !isPageNumber(page.n, line) && (lines.get(lineKey(page, line)) ?? 0) < often;
    });
    const shapesHere = page.shapes.map((shape) =>
      (shapes.get(shapeKey(page, shape)) ?? 0) < often ? shape : { ...shape, repeated: true },
    );
    return { ...page, lines: kept, shapes: shapesHere };
  });
}
