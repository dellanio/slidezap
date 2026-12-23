/** Boxes in points, from the top left corner of the page. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const right = (box: Box) => box.x + box.w;
export const bottom = (box: Box) => box.y + box.h;
export const area = (box: Box) => box.w * box.h;
export const middle = (box: Box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

export function intersect(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(right(a), right(b)) - x;
  const h = Math.min(bottom(a), bottom(b)) - y;
  return w >= 0 && h >= 0 ? { x, y, w, h } : null;
}

/** The smallest box around all of them, which must not be empty. */
export function around(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    w: Math.max(...boxes.map(right)) - x,
    h: Math.max(...boxes.map(bottom)) - y,
  };
}

/** Whether the centre of `inner` is inside `outer`. */
export function holds(outer: Box, inner: Box): boolean {
  const { x, y } = middle(inner);
  return x >= outer.x && x <= right(outer) && y >= outer.y && y <= bottom(outer);
}

const CELLS = 40;

/**
 * Joins the boxes that touch or nearly do. Drawings have thousands of pieces, so the page is a
 * grid: neighbouring cells with something in them belong together.
 */
export function clusters(boxes: Box[], page: { width: number; height: number }): Box[] {
  const cell = (value: number, size: number) =>
    Math.min(CELLS - 1, Math.max(0, Math.floor((value / size) * CELLS)));
  const spans = boxes.map((box) => ({
    x0: cell(box.x, page.width),
    x1: cell(right(box), page.width),
    y0: cell(box.y, page.height),
    y1: cell(bottom(box), page.height),
  }));
  const group = new Array<number>(CELLS * CELLS).fill(-1);
  const filled = new Set<number>();
  for (const { x0, x1, y0, y1 } of spans) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) filled.add(y * CELLS + x);
  }
  let groups = 0;
  for (const start of filled) {
    if (group[start] !== -1) continue;
    const queue = [start];
    group[start] = groups;
    for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
      const x = at % CELLS;
      const y = (at - x) / CELLS;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const next = (y + dy) * CELLS + x + dx;
          if (x + dx < 0 || x + dx >= CELLS || !filled.has(next) || group[next] !== -1) continue;
          group[next] = groups;
          queue.push(next);
        }
      }
    }
    groups++;
  }
  return Array.from({ length: groups }, (_, id) =>
    around(
      boxes.filter((_box, i) => group[(spans[i]?.y0 ?? 0) * CELLS + (spans[i]?.x0 ?? 0)] === id),
    ),
  );
}
