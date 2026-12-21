/*
 * The geometry of the enlarged slide. A view is a scale and a shift, in px, of a picture that
 * sits centred on the stage; points are measured from the centre of the stage.
 */
import type { Point, Size } from '#lib/pointer/geometry.ts';

export interface View {
  scale: number;
  x: number;
  y: number;
}

export const MAX_SCALE = 5;
/** Where a double tap takes it. */
export const TAP_SCALE = 2.5;
export const FITTED: View = { scale: 1, x: 0, y: 0 };

const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 40;

/** Keeps the scale within bounds and the picture from leaving the stage. */
export function clampView(view: View, stage: Size, picture: Size): View {
  const scale = Math.min(Math.max(view.scale, 1), MAX_SCALE);
  const limit = (size: number, room: number) => Math.max(0, (size * scale - room) / 2);
  const within = (value: number, max: number) => Math.min(Math.max(value, -max), max) || 0;
  return {
    scale,
    x: within(view.x, limit(picture.width, stage.width)),
    y: within(view.y, limit(picture.height, stage.height)),
  };
}

export function pan(view: View, dx: number, dy: number, stage: Size, picture: Size): View {
  return clampView({ scale: view.scale, x: view.x + dx, y: view.y + dy }, stage, picture);
}

/** Changes the scale keeping what is under `from` under `to` (the same point, unless fingers move). */
export function zoomAt(
  view: View,
  from: Point,
  scale: number,
  stage: Size,
  picture: Size,
  to: Point = from,
): View {
  const next = Math.min(Math.max(scale, 1), MAX_SCALE);
  const ratio = next / view.scale;
  return clampView(
    { scale: next, x: to.x - (from.x - view.x) * ratio, y: to.y - (from.y - view.y) * ratio },
    stage,
    picture,
  );
}

type Pair = readonly [Point, Point];

const distance = ([a, b]: Pair) => Math.hypot(a.x - b.x, a.y - b.y);
const middle = ([a, b]: Pair): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Two fingers that went from `before` to `after`: scales by their spread and follows them. */
export function pinch(view: View, before: Pair, after: Pair, stage: Size, picture: Size): View {
  const spread = distance(before);
  const scale = spread > 0 ? view.scale * (distance(after) / spread) : view.scale;
  return zoomAt(view, middle(before), scale, stage, picture, middle(after));
}

export function toggleZoom(view: View, at: Point, stage: Size, picture: Size): View {
  return view.scale > 1 ? FITTED : zoomAt(view, at, TAP_SCALE, stage, picture);
}

export interface Tap extends Point {
  at: number;
}

export function isDoubleTap(previous: Tap | null, tap: Tap): boolean {
  return (
    previous !== null &&
    tap.at - previous.at < DOUBLE_TAP_MS &&
    Math.hypot(tap.x - previous.x, tap.y - previous.y) < DOUBLE_TAP_PX
  );
}
