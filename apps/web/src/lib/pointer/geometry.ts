/*
 * Pointer positions travel as fractions of the slide image, from 0 to 1, never of the box that
 * frames it: the phone and the wall letterbox the same picture differently.
 */
export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Size {
  left: number;
  top: number;
}

/** Where a picture of proportion `ratio` (width / height) sits inside a box, as `contain` does. */
export function containRect(box: Size, ratio: number): Rect {
  const width = Math.min(box.width, box.height * ratio);
  const height = width / ratio;
  return { left: (box.width - width) / 2, top: (box.height - height) / 2, width, height };
}

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);
/** Four decimals are a fifth of a pixel on a 1920 wide wall, and keep the messages short. */
const rounded = (value: number) => Math.round(value * 10_000) / 10_000;

/**
 * A point in the coordinates of the box, as a fraction of the picture. Outside the picture it is
 * null, or brought back to the nearest edge when `clamp` is set, which is what a drag wants.
 */
export function toImagePoint(point: Point, image: Rect, clamp = false): Point | null {
  if (!(image.width > 0 && image.height > 0)) return null;
  const x = (point.x - image.left) / image.width;
  const y = (point.y - image.top) / image.height;
  if (!clamp && (x < 0 || x > 1 || y < 0 || y > 1)) return null;
  return { x: rounded(clamp01(x)), y: rounded(clamp01(y)) };
}

/** The way back: where a fraction of the picture falls in the coordinates of the box. */
export function fromImagePoint(point: Point, image: Rect): Point {
  return { x: image.left + point.x * image.width, y: image.top + point.y * image.height };
}
