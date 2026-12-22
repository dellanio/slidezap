<!--
  The canvas of the pointer, exactly over the slide picture: never over anything beside it, and
  never in the way of a click.
-->
<script lang="ts">
  import type { StagePointer } from './pointerLayer.ts';

  /** A sharper canvas would cost frames on a modest computer and show nothing more. */
  const MAX_DENSITY = 2;

  interface Props {
    pointer: StagePointer;
    /** Width over height of the picture. */
    ratio: number;
  }

  let { pointer, ratio }: Props = $props();

  function surface(canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) return;
    const tokens = getComputedStyle(canvas);
    const token = (name: string) => tokens.getPropertyValue(name).trim();
    const colours = { dot: token('--azul'), light: token('--papel'), dark: token('--tinta') };
    const shape = ratio;
    let detach = () => {};
    const resize = new ResizeObserver(() => {
      const density = Math.min(window.devicePixelRatio || 1, MAX_DENSITY);
      canvas.width = Math.round(canvas.clientWidth * density);
      canvas.height = Math.round(canvas.clientHeight * density);
      const { width, height } = canvas;
      detach = pointer.attach({ context, width, height, ratio: shape, colours });
    });
    resize.observe(canvas);
    return () => {
      resize.disconnect();
      detach();
    };
  }
</script>

<canvas class="ponteiro" aria-hidden="true" {@attach surface}></canvas>

<style>
  .ponteiro {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
</style>
