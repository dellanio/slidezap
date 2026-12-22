/** The side that points: turns a finger on the preview into the messages of the protocol. */
import { LIMITS, type PointerMessage, type PointerMode } from '@slidezap/protocol';
import type { Point } from './geometry.ts';

export const SEND_EVERY_MS = 1000 / LIMITS.pointersPerSecond;
/** A finger held still sends its place again, so that the wall does not take it for gone. */
export const KEEP_ALIVE_MS = 1500;
/** A touch shorter than this that stays put is a tap, which the wall marks with a ring. */
const TAP_MS = 250;
const TAP_SLOP = 0.02;

export interface PointerSender {
  down(point: Point, mode: PointerMode): void;
  move(point: Point): void;
  /** The finger left the glass. */
  up(): void;
  /** The gesture was taken away (scroll, call, mode change): off, and never a tap. */
  cancel(): void;
}

interface Press {
  mode: PointerMode;
  from: Point;
  at: Point;
  since: number;
  moved: boolean;
}

export function createPointerSender(
  send: (message: PointerMessage) => void,
  now: () => number = () => Date.now(),
): PointerSender {
  let press: Press | null = null;
  let sentAt = Number.NEGATIVE_INFINITY;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  let alive: ReturnType<typeof setTimeout> | undefined;

  function stop(): void {
    clearTimeout(waiting);
    clearTimeout(alive);
    waiting = undefined;
    press = null;
  }

  function emit(): void {
    waiting = undefined;
    if (!press) return;
    sentAt = now();
    send({ type: 'pointer', x: press.at.x, y: press.at.y, mode: press.mode });
    clearTimeout(alive);
    alive = setTimeout(emit, KEEP_ALIVE_MS);
  }

  /** At once when the rate allows it; otherwise the latest place goes when it does. */
  function schedule(): void {
    if (waiting !== undefined) return;
    const wait = sentAt + SEND_EVERY_MS - now();
    if (wait <= 0) emit();
    else waiting = setTimeout(emit, wait);
  }

  function release(tapAllowed: boolean): void {
    if (!press) return;
    const { at, mode, since, moved } = press;
    const tap = tapAllowed && !moved && now() - since < TAP_MS;
    stop();
    if (tap) send({ type: 'pointer', x: at.x, y: at.y, mode, tap: true });
    send({ type: 'pointer', off: true });
  }

  return {
    down(point, mode) {
      stop();
      press = { mode, from: point, at: point, since: now(), moved: false };
      schedule();
    },
    move(point) {
      if (!press || (point.x === press.at.x && point.y === press.at.y)) return;
      press.at = point;
      press.moved ||= Math.hypot(point.x - press.from.x, point.y - press.from.y) > TAP_SLOP;
      schedule();
    },
    up: () => release(true),
    cancel: () => release(false),
  };
}
