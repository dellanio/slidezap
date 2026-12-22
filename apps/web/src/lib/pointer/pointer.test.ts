import type { PointerMessage } from '@slidezap/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { containRect, fromImagePoint, toImagePoint } from './geometry.ts';
import { createPointerTrack, RING_MS, STALE_MS } from './receive.ts';
import { createPointerSender, KEEP_ALIVE_MS, SEND_EVERY_MS } from './send.ts';

describe('coordinates', () => {
  it('are of the picture, not of the box around it', () => {
    // A 16:9 picture in a wider box: bands on the sides.
    const wide = containRect({ width: 500, height: 180 }, 16 / 9);
    expect(wide).toEqual({ left: 90, top: 0, width: 320, height: 180 });
    expect(toImagePoint({ x: 90, y: 0 }, wide)).toEqual({ x: 0, y: 0 });
    expect(toImagePoint({ x: 250, y: 90 }, wide)).toEqual({ x: 0.5, y: 0.5 });
    expect(toImagePoint({ x: 410, y: 180 }, wide)).toEqual({ x: 1, y: 1 });
    // A taller box: bands above and below.
    const tall = containRect({ width: 320, height: 300 }, 16 / 9);
    expect(tall).toEqual({ left: 0, top: 60, width: 320, height: 180 });
    expect(toImagePoint({ x: 80, y: 105 }, tall)).toEqual({ x: 0.25, y: 0.25 });
  });

  it('ignore a touch on the bands, and keep a drag at the edge', () => {
    const image = containRect({ width: 500, height: 180 }, 16 / 9);
    expect(toImagePoint({ x: 10, y: 90 }, image)).toBeNull();
    expect(toImagePoint({ x: 10, y: 999 }, image, true)).toEqual({ x: 0, y: 1 });
    expect(toImagePoint({ x: 1, y: 1 }, containRect({ width: 0, height: 0 }, 1), true)).toBeNull();
  });

  it('go back to the box of whoever draws them', () => {
    const image = containRect({ width: 1920, height: 1200 }, 16 / 9);
    expect(fromImagePoint({ x: 0.5, y: 0 }, image)).toEqual({ x: 960, y: 60 });
  });
});

describe('sending', () => {
  let sent: (PointerMessage & { at: number })[];
  const sender = () => createPointerSender((message) => sent.push({ ...message, at: Date.now() }));

  beforeEach(() => {
    vi.useFakeTimers({ now: 1000 });
    sent = [];
  });
  afterEach(() => vi.useRealTimers());

  it('never passes the rate of the protocol, and ends on the latest place', () => {
    const pointer = sender();
    pointer.down({ x: 0, y: 0 }, 'laser');
    for (let i = 1; i <= 100; i += 1) {
      vi.advanceTimersByTime(10);
      pointer.move({ x: i / 100, y: 0.5 });
    }
    vi.advanceTimersByTime(SEND_EVERY_MS);
    const gaps = sent.slice(1).map((message, i) => message.at - (sent[i]?.at ?? 0));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(SEND_EVERY_MS);
    expect(sent.length).toBeLessThanOrEqual(22);
    expect(sent.at(-1)).toMatchObject({ x: 1, y: 0.5, mode: 'laser' });
    pointer.cancel();
  });

  it('repeats a still finger, and stops when it leaves', () => {
    const pointer = sender();
    pointer.down({ x: 0.2, y: 0.4 }, 'spotlight');
    vi.advanceTimersByTime(KEEP_ALIVE_MS * 2);
    expect(sent).toHaveLength(3);
    pointer.up();
    expect(sent.at(-1)).toMatchObject({ type: 'pointer', off: true });
    vi.advanceTimersByTime(60_000);
    expect(sent).toHaveLength(4);
  });

  it('marks a short still touch as a tap, and only that', () => {
    const pointer = sender();
    pointer.down({ x: 0.3, y: 0.3 }, 'laser');
    vi.advanceTimersByTime(80);
    pointer.up();
    expect(sent.map((m) => ('tap' in m ? 'tap' : 'off' in m ? 'off' : 'move'))).toEqual([
      'move',
      'tap',
      'off',
    ]);

    sent = [];
    vi.advanceTimersByTime(1000);
    pointer.down({ x: 0.3, y: 0.3 }, 'laser');
    pointer.move({ x: 0.6, y: 0.3 });
    pointer.up();
    pointer.down({ x: 0.3, y: 0.3 }, 'laser');
    pointer.cancel();
    expect(sent.some((m) => 'tap' in m)).toBe(false);
    // Nothing pending survives the end of the gesture.
    const count = sent.length;
    vi.advanceTimersByTime(60_000);
    expect(sent).toHaveLength(count);
  });

  it('says nothing for a finger that never touched the picture', () => {
    const pointer = sender();
    pointer.move({ x: 0.5, y: 0.5 });
    pointer.up();
    pointer.cancel();
    expect(sent).toEqual([]);
  });
});

describe('showing', () => {
  const at = (x: number, extra: { tap?: boolean } = {}): PointerMessage => ({
    type: 'pointer',
    x,
    y: 0.5,
    mode: 'laser',
    ...extra,
  });

  it('appears where it is, then moves smoothly to the next place', () => {
    const track = createPointerTrack();
    track.receive(at(0.2), 100);
    expect(track.frame(100).dot).toEqual({ x: 0.2, y: 0.5, mode: 'laser' });
    track.receive(at(0.8), 150);
    const first = track.frame(116).dot?.x ?? 0;
    const second = track.frame(132).dot?.x ?? 0;
    expect(first).toBeGreaterThan(0.2);
    expect(second).toBeGreaterThan(first);
    expect(second).toBeLessThan(0.8);
    expect(track.frame(1000).dot?.x).toBeCloseTo(0.8, 5);
  });

  it('goes out on off, or after five seconds of silence', () => {
    const track = createPointerTrack();
    track.receive(at(0.2), 0);
    expect(track.active(STALE_MS - 1)).toBe(true);
    expect(track.frame(STALE_MS).dot).toBeNull();
    expect(track.active(STALE_MS)).toBe(false);
    // Back later: no slide from the old place.
    track.receive(at(0.9), 20_000);
    expect(track.frame(20_000).dot?.x).toBe(0.9);
    track.receive({ type: 'pointer', off: true }, 20_010);
    expect(track.frame(20_010).dot).toBeNull();
    expect(track.active(20_010)).toBe(false);
  });

  it('draws the ring of a tap to its end, even after the finger left', () => {
    const track = createPointerTrack();
    track.receive(at(0.4, { tap: true }), 0);
    track.receive({ type: 'pointer', off: true }, 5);
    const frame = track.frame(RING_MS / 2);
    expect(frame.dot).toBeNull();
    expect(frame.ring).toEqual({ x: 0.4, y: 0.5, mode: 'laser', progress: 0.5 });
    expect(track.active(RING_MS / 2)).toBe(true);
    expect(track.frame(RING_MS).ring).toBeNull();
    track.receive(at(0.4, { tap: true }), 1000);
    track.clear();
    expect(track.frame(1001)).toEqual({ dot: null, ring: null });
  });
});
