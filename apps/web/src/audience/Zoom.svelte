<!--
  The slide as large as the phone allows, on the 1920 image: pinch, drag and double tap, without
  a library. A modal dialog, so focus stays inside and Escape closes it. Loaded on demand.
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { audience } from '#lib/i18n/audience/index.ts';
  import { common } from '#lib/i18n/common/index.ts';
  import { containRect, type Point } from '#lib/pointer/geometry.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import {
    FITTED,
    isDoubleTap,
    pan,
    pinch,
    toggleZoom,
    zoomAt,
    type Tap,
    type View,
  } from './zoom.ts';

  interface Props {
    /** The number and title of the picture, which also name the dialog. */
    number: number;
    title: string;
    width: number;
    height: number;
    /** The image already on the page, shown until the large one arrives. */
    small: string;
    large: string;
    news: 'poll' | 'slide' | null;
    /** The slide the presenter is on, for the offer to go there. */
    live: number;
    onclose: () => void;
    /** To the live slide, or to the vote. */
    ongo: () => void;
  }

  let { number, title, width, height, small, large, news, live, onclose, ongo }: Props = $props();

  const t = $derived(audience());
  const c = $derived(common());

  /** How far a finger may wander and still be tapping. */
  const TAP_SLOP = 10;
  const TAP_MS = 300;
  const KEY_PAN = 60;

  let dialog = $state<HTMLDialogElement>();
  let stageWidth = $state(0);
  let stageHeight = $state(0);
  let view = $state.raw<View>(FITTED);
  let ready = $state<string | null>(null);

  const stage = $derived({ width: stageWidth, height: stageHeight });
  const picture = $derived(containRect(stage, width / height));
  const source = $derived(ready === large ? large : small);

  // A new picture starts whole. The large image replaces the small one once it has arrived.
  $effect(() => {
    const url = large;
    view = FITTED;
    const image = new Image();
    image.onload = () => (ready = url);
    image.src = url;
    return () => (image.onload = null);
  });

  // Turning the phone changes the stage: the picture must not be left outside of it.
  $effect(() => {
    const [at, size] = [stage, picture];
    untrack(() => (view = pan(view, 0, 0, at, size)));
  });

  onMount(() => {
    const before = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  });

  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping, nothing draws it
  const fingers = new Map<number, Point>();
  let down: Tap | null = null;
  let lastTap: Tap | null = null;

  function at(event: MouseEvent & { currentTarget: HTMLElement }): Point {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: event.clientX - box.left - box.width / 2,
      y: event.clientY - box.top - box.height / 2,
    };
  }

  function pointerdown(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = at(event);
    fingers.set(event.pointerId, point);
    down = fingers.size === 1 ? { ...point, at: event.timeStamp } : null;
  }

  function pointermove(event: PointerEvent & { currentTarget: HTMLElement }) {
    const previous = fingers.get(event.pointerId);
    if (!previous) return;
    const point = at(event);
    const other = [...fingers].find(([id]) => id !== event.pointerId)?.[1];
    fingers.set(event.pointerId, point);
    if (other) view = pinch(view, [previous, other], [point, other], stage, picture);
    else view = pan(view, point.x - previous.x, point.y - previous.y, stage, picture);
    if (down && Math.hypot(point.x - down.x, point.y - down.y) > TAP_SLOP) down = null;
  }

  function pointerup(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (!fingers.delete(event.pointerId)) return;
    if (event.type === 'pointerup' && down && event.timeStamp - down.at < TAP_MS) {
      const tap = { ...at(event), at: event.timeStamp };
      if (isDoubleTap(lastTap, tap)) {
        view = toggleZoom(view, tap, stage, picture);
        lastTap = null;
      } else {
        lastTap = tap;
      }
    }
    down = null;
  }

  function wheel(event: WheelEvent & { currentTarget: HTMLElement }) {
    event.preventDefault();
    const scale = view.scale * Math.exp(-event.deltaY / 500);
    view = zoomAt(view, at(event), scale, stage, picture);
  }

  const zoomBy = (factor: number) =>
    zoomAt(view, { x: 0, y: 0 }, view.scale * factor, stage, picture);
  const moveBy = (dx: number, dy: number) => pan(view, dx, dy, stage, picture);

  const KEYS: Record<string, () => View> = {
    '+': () => zoomBy(1.5),
    '=': () => zoomBy(1.5),
    '-': () => zoomBy(1 / 1.5),
    '0': () => FITTED,
    ArrowLeft: () => moveBy(KEY_PAN, 0),
    ArrowRight: () => moveBy(-KEY_PAN, 0),
    ArrowUp: () => moveBy(0, KEY_PAN),
    ArrowDown: () => moveBy(0, -KEY_PAN),
  };

  function keydown(event: KeyboardEvent) {
    const action = KEYS[event.key];
    if (action) {
      event.preventDefault();
      view = action();
      return;
    }
    if (event.key !== 'Tab' || !dialog) return;
    // Modal dialogs still let Tab go to the bar of the browser: go round inside instead.
    const stops = [...dialog.querySelectorAll('button')];
    const next =
      stops.indexOf(document.activeElement as HTMLButtonElement) + (event.shiftKey ? -1 : 1);
    event.preventDefault();
    stops[(next + stops.length) % stops.length]?.focus();
  }
</script>

<dialog
  bind:this={dialog}
  aria-label={t.zoomed(t.slideTitle(number, title))}
  onkeydown={keydown}
  oncancel={(event) => {
    event.preventDefault();
    onclose();
  }}
  onclose={(event) => {
    // The browser may deliver this a frame late: the one of a dialog already taken off the page
    // must not close the picture opened after it.
    if (event.currentTarget.isConnected) onclose();
  }}
>
  <header>
    <p>{t.slideTitle(number, title)}</p>
    <button type="button" onclick={onclose}>
      <Icone nome="x" />
      {c.close}
    </button>
  </header>

  <div
    class="palco"
    role="presentation"
    bind:clientWidth={stageWidth}
    bind:clientHeight={stageHeight}
    onpointerdown={pointerdown}
    onpointermove={pointermove}
    onpointerup={pointerup}
    onpointercancel={pointerup}
    onwheel={wheel}
  >
    <img
      src={source}
      alt={t.slideTitle(number, title)}
      draggable="false"
      style:left="{picture.left}px"
      style:top="{picture.top}px"
      style:width="{picture.width}px"
      style:height="{picture.height}px"
      style:transform="translate({view.x}px, {view.y}px) scale({view.scale})"
      data-scale={view.scale.toFixed(2)}
    />
  </div>

  <div role="status">
    {#if news}
      <p class="novidade">
        <span>{news === 'poll' ? t.pollOpen : t.newSlide}</span>
        <button type="button" onclick={ongo}>
          {news === 'poll' ? t.seePoll : t.goToSlide(live)}
        </button>
      </p>
    {:else}
      <p class="dica">{t.zoomHint}</p>
    {/if}
  </div>
</dialog>

<style>
  dialog {
    position: fixed;
    inset: 0;
    width: 100%;
    max-width: none;
    height: 100%;
    max-height: none;
    margin: 0;
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
      env(safe-area-inset-left);
    border: 0;
    overflow: hidden;
    background: var(--tinta);
    color: var(--papel);
  }

  dialog[open] {
    display: flex;
    flex-direction: column;
  }

  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }

  header p {
    overflow: hidden;
    padding: 0 16px;
    font-weight: 700;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  button {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-width: var(--toque);
    min-height: var(--toque);
    padding: 6px 16px;
    border: 0;
    background: var(--papel);
    color: var(--tinta);
    font-weight: 700;
  }

  button:focus-visible {
    outline-offset: -7px;
  }

  .palco {
    position: relative;
    flex: 1;
    overflow: hidden;
    cursor: grab;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }

  img {
    position: absolute;
    max-width: none;
  }

  .novidade {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 8px 8px 8px 16px;
    background: var(--violeta);
    font-weight: 700;
  }

  .novidade button {
    background: var(--azul);
  }

  .dica {
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 68px;
    padding: 8px 16px;
    color: var(--lilas-texto);
    font-size: 16px;
    text-align: center;
  }
</style>
