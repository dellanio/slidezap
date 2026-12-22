import type { PointerMessage } from '@slidezap/protocol';
import { describe, expect, it } from 'vitest';
import { RING_MS, STALE_MS } from '../pointer/receive.ts';
import { createStagePointer, type PointerEnv, type Surface } from './pointerLayer.ts';

interface Arc {
  x: number;
  y: number;
  radius: number;
}

/** A canvas that remembers what was drawn since it was last wiped. */
function canvas() {
  const drawn = { arcs: [] as Arc[], shades: [] as number[][], cuts: 0 };
  const context = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    clearRect() {
      drawn.arcs.length = 0;
      drawn.shades.length = 0;
      drawn.cuts = 0;
    },
    fillRect(...box: number[]) {
      drawn.shades.push(box);
    },
    beginPath() {},
    arc(x: number, y: number, radius: number) {
      drawn.arcs.push({ x, y, radius });
    },
    fill() {
      if (this.globalCompositeOperation === 'destination-out') drawn.cuts += 1;
    },
    stroke() {},
  };
  return { drawn, context: context as unknown as CanvasRenderingContext2D };
}

function setup({ reduced = false, width = 1000, height = 500, ratio = 2 } = {}) {
  let now = 0;
  let next = 0;
  const waiting = new Map<number, () => void>();
  const env: PointerEnv = {
    now: () => now,
    frame: (run) => {
      waiting.set(++next, run);
      return next;
    },
    cancel: (handle) => void waiting.delete(handle),
    reducedMotion: () => reduced,
  };
  const { drawn, context } = canvas();
  const surface: Surface = {
    context,
    width,
    height,
    ratio,
    colours: { dot: 'dot', light: 'light', dark: 'dark' },
  };
  const pointer = createStagePointer(env);
  const detach = pointer.attach(surface);
  /** Runs the frames asked for, one every 16 ms, and says how many are still wanted. */
  function frames(count = 1): number {
    for (let i = 0; i < count; i += 1) {
      const runs = [...waiting.values()];
      waiting.clear();
      now += 16;
      for (const run of runs) run();
    }
    return waiting.size;
  }
  return { pointer, detach, surface, drawn, frames, pass: (ms: number) => (now += ms), waiting };
}

const at = (x: number, y: number, mode: 'laser' | 'spotlight' = 'laser'): PointerMessage => ({
  type: 'pointer',
  x,
  y,
  mode,
});
const off: PointerMessage = { type: 'pointer', off: true };

describe('the pointer of the wall', () => {
  it('asks for no frame while nobody points', () => {
    expect(setup().waiting.size).toBe(0);
  });

  it('draws at the place of the picture, inside its bands', () => {
    const { pointer, drawn, frames } = setup({ width: 1000, height: 800 });
    pointer.receive(at(0.25, 0.5));
    frames();
    // A 2:1 picture in a 1000×800 canvas starts 150 pixels down and is 500 tall.
    expect(drawn.arcs[0]).toMatchObject({ x: 250, y: 400 });
  });

  it('keeps drawing while the finger is down and stops when it lifts', () => {
    const { pointer, drawn, frames } = setup();
    pointer.receive(at(0.5, 0.5));
    expect(frames(10)).toBe(1);
    pointer.receive(off);
    expect(frames()).toBe(0);
    expect(drawn.arcs).toEqual([]);
  });

  it('goes out on its own when nothing more is heard', () => {
    const { pointer, drawn, frames, pass } = setup();
    pointer.receive(at(0.5, 0.5));
    frames();
    pass(STALE_MS);
    expect(frames()).toBe(0);
    expect(drawn.arcs).toEqual([]);
  });

  it('shades the picture, not the canvas, and cuts a circle for the spotlight', () => {
    const { pointer, drawn, frames } = setup({ width: 1000, height: 800 });
    pointer.receive(at(0.5, 0.5, 'spotlight'));
    frames();
    expect(drawn.shades).toEqual([[0, 150, 1000, 500]]);
    expect(drawn.cuts).toBe(1);
  });

  it('answers a tap with a ring that grows and then leaves', () => {
    const { pointer, drawn, frames, pass } = setup();
    pointer.receive({ ...at(0.5, 0.5), tap: true });
    pointer.receive(off);
    expect(frames()).toBe(1);
    const first = drawn.arcs[0]?.radius ?? 0;
    frames(5);
    expect(drawn.arcs[0]?.radius).toBeGreaterThan(first);
    pass(RING_MS);
    expect(frames()).toBe(0);
    expect(drawn.arcs).toEqual([]);
  });

  it('glides to a new place, and jumps there with reduced motion', () => {
    for (const reduced of [false, true]) {
      const { pointer, drawn, frames } = setup({ reduced });
      pointer.receive(at(0.1, 0.5));
      frames();
      pointer.receive(at(0.9, 0.5));
      frames();
      const x = drawn.arcs[0]?.x ?? 0;
      if (reduced) expect(x).toBe(900);
      else {
        expect(x).toBeGreaterThan(100);
        expect(x).toBeLessThan(900);
      }
    }
  });

  it('holds the ring still with reduced motion', () => {
    const { pointer, drawn, frames } = setup({ reduced: true });
    pointer.receive({ ...at(0.5, 0.5), tap: true });
    pointer.receive(off);
    frames();
    const first = drawn.arcs[0]?.radius;
    frames(10);
    expect(drawn.arcs[0]?.radius).toBe(first);
  });

  it('is wiped at once by clear, with no frame left behind', () => {
    const { pointer, drawn, frames, waiting } = setup();
    pointer.receive(at(0.5, 0.5, 'spotlight'));
    frames();
    pointer.clear();
    expect(drawn.shades).toEqual([]);
    expect(waiting.size).toBe(0);
  });

  it('draws again on the canvas that takes the place of another', () => {
    const { pointer, detach, surface, drawn, frames, waiting } = setup();
    pointer.receive(at(0.5, 0.5));
    frames();
    detach();
    expect(waiting.size).toBe(0);
    pointer.receive(at(0.6, 0.5));
    expect(waiting.size).toBe(0);
    pointer.attach(surface);
    frames(40);
    expect(drawn.arcs[0]?.x).toBeCloseTo(600);
  });
});
