<!--
  The canvas of the pointer, exactly over the slide picture: never over anything beside it, and
  never in the way of a click. What draws on it arrives with the first place pointed at.
-->
<script lang="ts">
  import type { WallPointer } from './pointerLazy.ts';

  interface Props {
    pointer: WallPointer;
    /** Width over height of the picture. */
    ratio: number;
  }

  let { pointer, ratio }: Props = $props();
</script>

<canvas
  class="ponteiro"
  aria-hidden="true"
  {@attach (canvas: HTMLCanvasElement) => pointer.mount(canvas, ratio)}
></canvas>

<style>
  .ponteiro {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
</style>
