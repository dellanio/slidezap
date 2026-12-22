/*
 * The side that shows the pointer. Positions arrive about 20 times a second and are drawn at the
 * rate of the display, so each frame moves part of the way to the latest one. Pure: the caller
 * hands in the clock (`performance.now()` in a `requestAnimationFrame` loop).
 */
import type { PointerMessage, PointerMode } from '@slidezap/protocol';
import type { Point } from './geometry.ts';

/** Time in which the drawn point covers about two thirds of the distance left. */
export const SMOOTHING_MS = 40;
/** Without a signal for this long the pointer goes out, even if `off` never arrives. */
export const STALE_MS = 5000;
/** Length of the ring that answers a tap. It outlives the `off` that follows the tap. */
export const RING_MS = 600;

export interface PointerFrame {
  /** The laser dot or the centre of the spotlight, as fractions of the slide image. */
  dot: (Point & { mode: PointerMode }) | null;
  /** `progress` goes from 0 to 1. */
  ring: (Point & { mode: PointerMode; progress: number }) | null;
}

export interface PointerTrack {
  receive(message: PointerMessage, now: number): void;
  frame(now: number): PointerFrame;
  /** Whether there is still something to draw: keep asking for frames while true. */
  active(now: number): boolean;
  /** As when the slide changes: the old position means nothing on the new picture. */
  clear(): void;
}

export function createPointerTrack(): PointerTrack {
  let target: (Point & { mode: PointerMode }) | null = null;
  let shown: Point | null = null;
  let heard = 0;
  let drawn = 0;
  let ring: (Point & { mode: PointerMode; since: number }) | null = null;

  const fresh = (now: number) => target !== null && now - heard < STALE_MS;
  const ringing = (now: number) => ring !== null && now - ring.since < RING_MS;

  function clear(): void {
    target = null;
    shown = null;
    ring = null;
  }

  return {
    receive(message, now) {
      if ('off' in message) {
        target = null;
        shown = null;
        return;
      }
      const { x, y, mode } = message;
      // Back after a silence: appear at the new place instead of sliding from the old one.
      if (!fresh(now)) shown = null;
      target = { x, y, mode };
      heard = now;
      if (message.tap) ring = { x, y, mode, since: now };
    },
    frame(now) {
      let dot: PointerFrame['dot'] = null;
      if (target && fresh(now)) {
        const elapsed = Math.max(0, now - drawn);
        const share = shown ? 1 - Math.exp(-elapsed / SMOOTHING_MS) : 1;
        const from = shown ?? target;
        shown = {
          x: from.x + (target.x - from.x) * share,
          y: from.y + (target.y - from.y) * share,
        };
        dot = { ...shown, mode: target.mode };
      }
      drawn = now;
      return {
        dot,
        ring:
          ring && ringing(now)
            ? { x: ring.x, y: ring.y, mode: ring.mode, progress: (now - ring.since) / RING_MS }
            : null,
      };
    },
    active: (now) => fresh(now) || ringing(now),
    clear,
  };
}
