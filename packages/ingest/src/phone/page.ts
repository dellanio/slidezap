/** What a page is made of: its lines of text and the boxes of everything drawn on it. */
import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { cleanText, groupLines, type TextRun } from '../text.js';
import { area, intersect, type Box } from './geometry.js';

export interface TextLine extends Box {
  text: string;
  /** Font size. */
  size: number;
  /** Where the letters stand. */
  baseline: number;
}

export interface Shape extends Box {
  kind: 'image' | 'path';
  /** A rectangle, a rounded one or a circle, as opposed to a piece of a drawing. */
  simple: boolean;
  /** `#rrggbb` of the fill; null for lines, gradients and images. */
  color: string | null;
  /** In the same place on many slides: part of the template, not of what this one says. */
  repeated?: boolean;
}

export interface PageParts {
  n: number;
  width: number;
  height: number;
  lines: TextLine[];
  shapes: Shape[];
  /** Has text that is not horizontal. */
  tilted: boolean;
  /** Letters written in each colour. */
  letters: Record<string, number>;
}

/** Columns of a table can be this close, in font sizes. Words of a sentence never are so far. */
const COLUMN_GAP = 1.2;

type Matrix = number[];

const multiply = (m: Matrix, n: Matrix): Matrix => {
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = m;
  const [g = 1, h = 0, i = 0, j = 1, k = 0, l = 0] = n;
  return [
    a * g + c * h,
    b * g + d * h,
    a * i + c * j,
    b * i + d * j,
    a * k + c * l + e,
    b * k + d * l + f,
  ];
};

function boxOf(
  m: Matrix,
  [x0 = 0, y0 = 0, x1 = 0, y1 = 0]: ArrayLike<number> & Iterable<number>,
): Box {
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = m;
  const corners = [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
  ] as const;
  const xs = corners.map(([x, y]) => a * x + c * y + e);
  const ys = corners.map(([x, y]) => b * x + d * y + f);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Counts the segments of a path in the encoding of pdf.js: a code, then its coordinates. */
function segments(data: ArrayLike<number>): number {
  const coordinates = [2, 2, 6, 4, 0];
  let count = 0;
  for (let i = 0; i < data.length; i += 1 + (coordinates[data[i] ?? 4] ?? 0)) count++;
  return count;
}

const SIMPLE_SEGMENTS = 12;
const UNIT = [0, 0, 1, 1];
const STROKES = new Set<number>([OPS.stroke, OPS.closeStroke]);

interface State {
  matrix: Matrix;
  clip: Box;
  fill: string | null;
  alpha: number;
}

/** Follows the drawing instructions of a page without drawing anything. */
export function readShapes(
  { fnArray, argsArray }: { fnArray: number[]; argsArray: unknown[] },
  viewport: { width: number; height: number; transform: Matrix },
): Pick<PageParts, 'shapes' | 'letters'> {
  const page: Box = { x: 0, y: 0, w: viewport.width, h: viewport.height };
  const shapes: Shape[] = [];
  const letters: Record<string, number> = {};
  const stack: State[] = [];
  let state: State = { matrix: viewport.transform, clip: page, fill: '#000000', alpha: 1 };
  let clipping = false;

  const save = () => stack.push({ ...state });
  const restore = () => {
    state = stack.pop() ?? state;
  };
  const add = (box: Box, shape: Omit<Shape, keyof Box>) => {
    const seen = intersect(box, state.clip);
    if (seen && state.alpha > 0.05) shapes.push({ ...seen, ...shape });
  };
  const image = (matrix: Matrix) =>
    add(boxOf(matrix, UNIT), { kind: 'image', simple: false, color: null });

  fnArray.forEach((fn, i) => {
    const args = (argsArray[i] ?? []) as unknown[];
    switch (fn) {
      case OPS.save:
        save();
        break;
      case OPS.restore:
      case OPS.endGroup:
      case OPS.paintFormXObjectEnd:
        restore();
        break;
      case OPS.beginGroup:
        save();
        break;
      case OPS.paintFormXObjectBegin: {
        const [matrix, bbox] = args as [Float32Array | null, Float32Array | null];
        save();
        if (matrix) state.matrix = multiply(state.matrix, [...matrix]);
        if (bbox) state.clip = intersect(state.clip, boxOf(state.matrix, bbox)) ?? state.clip;
        break;
      }
      case OPS.transform:
        state.matrix = multiply(state.matrix, args as Matrix);
        break;
      case OPS.setGState:
        for (const [key, value] of (args[0] ?? []) as [string, unknown][]) {
          if (key === 'ca' && typeof value === 'number') state.alpha = value;
        }
        break;
      case OPS.setFillRGBColor:
        state.fill = typeof args[0] === 'string' ? args[0].toLowerCase() : null;
        break;
      case OPS.setFillColorN:
      case OPS.setFillTransparent:
        state.fill = null;
        break;
      case OPS.showText: {
        const count = ((args[0] ?? []) as unknown[]).filter((glyph) => typeof glyph === 'object');
        if (state.fill) letters[state.fill] = (letters[state.fill] ?? 0) + count.length;
        break;
      }
      case OPS.clip:
      case OPS.eoClip:
        clipping = true;
        break;
      case OPS.constructPath: {
        const [paint, data, bounds] = args as [number, [ArrayLike<number> | null], Float32Array];
        const box = bounds ? boxOf(state.matrix, bounds) : null;
        if (box && paint !== OPS.endPath) {
          const stroked = STROKES.has(paint);
          const simple = segments(data[0] ?? []) <= SIMPLE_SEGMENTS;
          add(box, { kind: 'path', simple, color: stroked ? null : state.fill });
        }
        if (clipping && box) state.clip = intersect(state.clip, box) ?? { ...box, w: 0, h: 0 };
        clipping = false;
        break;
      }
      case OPS.shadingFill:
        add(state.clip, { kind: 'path', simple: true, color: null });
        break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject:
        image(state.matrix);
        break;
      case OPS.paintImageXObjectRepeat:
      case OPS.paintImageMaskXObjectRepeat: {
        const repeated = fn === OPS.paintImageXObjectRepeat;
        const [, scaleX, ...rest] = args as [unknown, number, ...unknown[]];
        const scaleY = (repeated ? rest[0] : rest[2]) as number;
        const at = (repeated ? rest[1] : rest[3]) as ArrayLike<number>;
        for (let p = 0; p < at.length; p += 2) {
          image(multiply(state.matrix, [scaleX, 0, 0, scaleY, at[p] ?? 0, at[p + 1] ?? 0]));
        }
        break;
      }
      case OPS.paintImageMaskXObjectGroup:
        for (const { transform } of (args[0] ?? []) as { transform: Matrix }[]) {
          image(multiply(state.matrix, transform));
        }
        break;
      case OPS.paintInlineImageXObjectGroup:
        for (const { transform } of (args[1] ?? []) as { transform: Matrix }[]) {
          image(multiply(state.matrix, transform));
        }
        break;
    }
  });
  return { shapes: visible(shapes, page), letters };
}

/** Leaves out what nobody sees: shapes in the colour of the ground they were painted on. */
function visible(shapes: Shape[], page: Box): Shape[] {
  let ground: string | null = '#ffffff';
  return shapes.filter((shape) => {
    if (shape.kind === 'path' && shape.simple && area(shape) >= area(page) * 0.95) {
      ground = shape.color;
      return true;
    }
    return shape.kind === 'image' || shape.color === null || shape.color !== ground;
  });
}

export function readLines(
  runs: TextRun[],
  viewport: { width: number; height: number; transform: Matrix },
): Pick<PageParts, 'lines' | 'tilted'> {
  const page = { x: 0, y: 0, w: viewport.width, h: viewport.height };
  // `groupLines` expects y to grow upwards, and pages may be turned or not start at zero.
  const upright = multiply([1, 0, 0, -1, 0, viewport.height], viewport.transform);
  const placed = runs
    .filter((run) => run.str.trim() !== '')
    .map((run) => ({ ...run, transform: multiply(upright, run.transform) }));
  const tilted = placed.some(({ transform: [a = 0, b = 0] }) => Math.abs(b) > Math.abs(a) * 0.05);
  const lines = groupLines(placed, COLUMN_GAP)
    .map((line) => {
      const baseline = viewport.height - line.y;
      return {
        text: cleanText(line.text),
        size: line.size,
        baseline,
        x: line.x,
        y: baseline - line.size * 0.8,
        w: line.xEnd - line.x,
        h: line.size,
      };
    })
    // Text outside the page is not seen by anyone.
    .filter((line) => line.text !== '' && intersect(line, page) !== null);
  return { lines, tilted };
}

export async function readParts(
  n: number,
  page: PDFPageProxy,
  runs: TextRun[],
): Promise<PageParts> {
  const { width, height, transform } = page.getViewport({ scale: 1 });
  const viewport = { width, height, transform: transform as Matrix };
  const text = readLines(runs, viewport);
  const parts = { n, width, height, ...text };
  // Without words the slide is a picture anyway, and drawings are what takes long to read.
  if (text.lines.length === 0) return { ...parts, shapes: [], letters: {} };
  const operators = await page.getOperatorList({ annotationMode: 0 });
  return { ...parts, ...readShapes(operators, viewport) };
}
