/*
 * The pointer of the wall, whose drawing code is only downloaded when the presenter first points.
 * Until then this holds on to the canvas and to what was heard, and hands both over, so that the
 * first place is not lost.
 */
import type { PointerMessage } from '@slidezap/protocol';
import type { StagePointer } from './pointerLayer.ts';

/** Two seconds of a finger moving: more than that would only be drawn over. */
const WAITING_MAX = 40;

/** What the big screen asks of the pointer. */
export type WallPointer = Pick<StagePointer, 'receive' | 'clear' | 'mount'>;

type Load = () => Promise<{ createStagePointer: () => WallPointer }>;

export function lazyStagePointer(load: Load = () => import('./pointerLayer.ts')): WallPointer {
  let layer: WallPointer | null = null;
  let loading = false;
  let waiting: PointerMessage[] = [];
  /** The canvas on the page now, and how to let go of it. */
  let shown: { canvas: HTMLCanvasElement; ratio: number; leave: () => void } | null = null;

  async function fetchLayer(): Promise<void> {
    if (loading) return;
    loading = true;
    try {
      const { createStagePointer } = await load();
      layer = createStagePointer();
      if (shown) shown.leave = layer.mount(shown.canvas, shown.ratio);
      for (const message of waiting) layer.receive(message);
      waiting = [];
    } catch {
      // Without network: the next place asks again.
      loading = false;
    }
  }

  return {
    receive(message) {
      if (layer) return layer.receive(message);
      waiting.push(message);
      if (waiting.length > WAITING_MAX) waiting.shift();
      void fetchLayer();
    },
    clear() {
      waiting = [];
      layer?.clear();
    },
    mount(canvas, ratio) {
      const mounted = { canvas, ratio, leave: layer?.mount(canvas, ratio) ?? (() => {}) };
      shown = mounted;
      return () => {
        if (shown === mounted) shown = null;
        mounted.leave();
      };
    },
  };
}
