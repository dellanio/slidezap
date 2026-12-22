import type { PointerMessage } from '@slidezap/protocol';
import { describe, expect, it, vi } from 'vitest';
import { lazyStagePointer, type WallPointer } from './pointerLazy.ts';

const at = (x: number): PointerMessage => ({ type: 'pointer', x, y: 0.5, mode: 'laser' });
const canvas = {} as HTMLCanvasElement;

function layer() {
  const heard: PointerMessage[] = [];
  const leave = vi.fn();
  const real: WallPointer = {
    receive: (message) => void heard.push(message),
    clear: vi.fn(),
    mount: vi.fn(() => leave),
  };
  return { real, heard, leave, load: vi.fn(async () => ({ createStagePointer: () => real })) };
}

describe('the pointer that arrives when first used', () => {
  it('loads nothing for a canvas alone, nor for a clear', () => {
    const { load } = layer();
    const pointer = lazyStagePointer(load);
    pointer.mount(canvas, 1);
    pointer.clear();
    expect(load).not.toHaveBeenCalled();
  });

  it('hands over the canvas and every place heard while loading, the first one included', async () => {
    const { real, heard, load, leave } = layer();
    const pointer = lazyStagePointer(load);
    const off = pointer.mount(canvas, 16 / 9);
    pointer.receive(at(0.1));
    pointer.receive(at(0.2));
    expect(load).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(heard).toHaveLength(2));
    expect(heard).toEqual([at(0.1), at(0.2)]);
    expect(real.mount).toHaveBeenCalledWith(canvas, 16 / 9);

    // Loaded: everything goes straight through, and letting go of the canvas does too.
    pointer.receive({ type: 'pointer', off: true });
    expect(heard).toHaveLength(3);
    off();
    expect(leave).toHaveBeenCalled();
  });

  it('forgets what was heard before a clear', async () => {
    const { heard, load } = layer();
    const pointer = lazyStagePointer(load);
    pointer.receive(at(0.1));
    pointer.clear();
    await Promise.resolve();
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
    pointer.receive(at(0.3));
    await vi.waitFor(() => expect(heard).toContainEqual(at(0.3)));
    expect(heard).not.toContainEqual(at(0.1));
  });

  it('asks again with the next place when the code did not arrive', async () => {
    const { heard, real } = layer();
    const load = vi
      .fn(async () => ({ createStagePointer: () => real }))
      .mockRejectedValueOnce(new Error('offline'));
    const pointer = lazyStagePointer(load);
    pointer.receive(at(0.1));
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    pointer.receive(at(0.2));
    await vi.waitFor(() => expect(heard).toEqual([at(0.1), at(0.2)]));
  });
});
