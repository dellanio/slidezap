<!--
  A layer over the preview of the current slide: the finger on it is the pointer on the wall. It
  takes the whole gesture, so nothing scrolls and no button under or beside it is pressed.
-->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { PointerMessage, PointerMode } from '@slidezap/protocol';
  import { containRect, fromImagePoint, toImagePoint, type Point } from '#lib/pointer/geometry.ts';
  import { createPointerSender } from '#lib/pointer/send.ts';

  interface Props {
    /** Width over height of the slide under the pad. */
    ratio: number;
    mode: PointerMode;
    label: string;
    send: (message: PointerMessage) => void;
  }

  let { ratio, mode, label, send }: Props = $props();

  const pointer = createPointerSender((message) => send(message));
  let finger: number | null = null;
  /** Where the finger is, drawn at once, without waiting for the wall. */
  let dot = $state.raw<Point | null>(null);

  function locate(event: PointerEvent & { currentTarget: HTMLElement }, clamp: boolean) {
    const box = event.currentTarget.getBoundingClientRect();
    const image = containRect(box, ratio);
    const point = toImagePoint(
      { x: event.clientX - box.left, y: event.clientY - box.top },
      image,
      clamp,
    );
    if (point) dot = fromImagePoint(point, image);
    return point;
  }

  function down(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (finger !== null || event.button !== 0) return;
    const point = locate(event, false);
    if (!point) return;
    event.preventDefault();
    finger = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.down(point, mode);
  }

  function move(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (event.pointerId !== finger) return;
    const point = locate(event, true);
    if (point) pointer.move(point);
  }

  function release(event: PointerEvent, lifted: boolean) {
    if (event.pointerId !== finger) return;
    finger = null;
    dot = null;
    if (lifted) pointer.up();
    else pointer.cancel();
  }

  // Changing between laser and spotlight ends the gesture that was made with the other one.
  $effect(() => {
    void mode;
    return () => {
      finger = null;
      dot = null;
      pointer.cancel();
    };
  });
  onDestroy(() => pointer.cancel());
</script>

<div
  class="pad"
  role="application"
  tabindex="-1"
  aria-label={label}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={(event) => release(event, true)}
  onpointercancel={(event) => release(event, false)}
  onlostpointercapture={(event) => release(event, false)}
  oncontextmenu={(event) => event.preventDefault()}
>
  {#if dot}
    <span class={['ponto', mode]} style:left="{dot.x}px" style:top="{dot.y}px"></span>
  {/if}
</div>

<style>
  .pad {
    position: absolute;
    inset: 0;
    z-index: 1;
    overflow: hidden;
    box-shadow: inset 0 0 0 3px var(--azul);
    cursor: crosshair;
    touch-action: none;
    -webkit-touch-callout: none;
  }

  .ponto {
    position: absolute;
    width: 22px;
    height: 22px;
    margin: -11px 0 0 -11px;
    border: 3px solid var(--tinta);
    border-radius: 50%;
    background: var(--azul);
    pointer-events: none;
  }

  .ponto.spotlight {
    width: 64px;
    height: 64px;
    margin: -32px 0 0 -32px;
    border-color: var(--azul);
    background: transparent;
  }
</style>
