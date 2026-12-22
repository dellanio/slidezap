import { describe, expect, it } from 'vitest';
import {
  clampView,
  FITTED,
  isDoubleTap,
  MAX_SCALE,
  pan,
  pinch,
  TAP_SCALE,
  toggleZoom,
  zoomAt,
} from './zoom.ts';

const stage = { width: 400, height: 800 };
const picture = { width: 400, height: 225 };

describe('enlarged slide', () => {
  it('stays fitted at scale 1 and cannot be dragged away', () => {
    expect(pan(FITTED, 100, 100, stage, picture)).toEqual(FITTED);
    expect(clampView({ scale: 0.2, x: 50, y: -50 }, stage, picture)).toEqual(FITTED);
    expect(clampView({ scale: 99, x: 0, y: 0 }, stage, picture).scale).toBe(MAX_SCALE);
  });

  it('pans as far as the edges of the picture, not further', () => {
    const view = { scale: 2, x: 0, y: 0 };
    expect(pan(view, 1000, 1000, stage, picture)).toEqual({ scale: 2, x: 200, y: 0 });
    // Tall enough now to move up and down too: 225 * 4 = 900 on a stage of 800.
    expect(pan({ scale: 4, x: 0, y: 0 }, -2000, -2000, stage, picture)).toEqual({
      scale: 4,
      x: -600,
      y: -50,
    });
  });

  it('keeps the point under the finger where it is', () => {
    const view = zoomAt(FITTED, { x: 100, y: 0 }, 2, stage, picture);
    // The content at 100 px from the centre is still there: x + scale * 100 = 100.
    expect(view).toEqual({ scale: 2, x: -100, y: 0 });
  });

  it('scales with the spread of two fingers and follows them', () => {
    const before = [
      { x: -50, y: 0 },
      { x: 50, y: 0 },
    ] as const;
    const after = [
      { x: -80, y: 0 },
      { x: 120, y: 0 },
    ] as const;
    expect(pinch(FITTED, before, after, stage, picture)).toEqual({ scale: 2, x: 20, y: 0 });
    const same = [before[0], before[0]] as const;
    expect(pinch(FITTED, same, after, stage, picture).scale).toBe(1);
  });

  it('goes in and out with a double tap', () => {
    const inside = toggleZoom(FITTED, { x: 0, y: 0 }, stage, picture);
    expect(inside.scale).toBe(TAP_SCALE);
    expect(toggleZoom(inside, { x: 30, y: 30 }, stage, picture)).toEqual(FITTED);
  });

  it('knows a double tap by its time and place', () => {
    const first = { x: 10, y: 10, at: 1000 };
    expect(isDoubleTap(null, first)).toBe(false);
    expect(isDoubleTap(first, { x: 20, y: 15, at: 1200 })).toBe(true);
    expect(isDoubleTap(first, { x: 20, y: 15, at: 1400 })).toBe(false);
    expect(isDoubleTap(first, { x: 200, y: 10, at: 1100 })).toBe(false);
  });
});
