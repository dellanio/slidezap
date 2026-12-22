<!--
  One measure as columns, one per moment or per slide. The line above the drawing tells the
  largest, or the column under the pointer. Screen readers get the same numbers from the table
  beside the drawing.
-->
<script lang="ts">
  import { panel } from '#lib/i18n/panel/index.ts';

  interface Props {
    title: string;
    values: readonly number[];
    /** A column in words, such as "Slide 3: 40 s". */
    describe: (index: number) => string;
    first: string;
    last: string;
  }

  let { title, values, describe, first, last }: Props = $props();

  /** Fewer columns than this are not stretched across the whole width. */
  const SLOTS_MIN = 12;
  const HEIGHT = 100;

  const most = $derived(Math.max(0, ...values));
  /** How much of the width the columns take. The line and the ends of the axis go with them. */
  const share = $derived(Math.min(1, values.length / SLOTS_MIN));
  const top = $derived(panel().report.full.largest(describe(values.indexOf(most))));

  let pointed = $state<number | null>(null);

  function point(event: PointerEvent) {
    const box = (event.currentTarget as SVGElement).getBoundingClientRect();
    const index = Math.floor(((event.clientX - box.left) / box.width) * values.length);
    pointed = index >= 0 && index < values.length ? index : null;
  }

  /** A count that is not zero is never too thin to see. */
  const height = (value: number) => (value ? Math.max(2, (value / most) * HEIGHT) : 0);
</script>

<figure>
  <figcaption>
    <h3>{title}</h3>
    <p aria-hidden="true">{pointed === null ? top : describe(pointed)}</p>
  </figcaption>
  <div class="desenho" style:width="max(8em, {share * 100}%)">
    <svg
      viewBox="0 0 {values.length} {HEIGHT}"
      preserveAspectRatio="none"
      role="img"
      aria-label="{title}. {top}"
      onpointermove={point}
      onpointerdown={point}
      onpointerleave={(event) => {
        // A finger leaves as soon as it lifts: its column stays written.
        if (event.pointerType === 'mouse') pointed = null;
      }}
    >
      {#each values as value, index (index)}
        <rect
          class={{ apontada: pointed === index }}
          x={index + 0.1}
          y={HEIGHT - height(value)}
          width="0.8"
          height={height(value)}
        />
      {/each}
    </svg>
    <div class="eixo" aria-hidden="true">
      <span>{first}</span>
      {#if values.length > 1}<span>{last}</span>{/if}
    </div>
  </div>
</figure>

<style>
  figure {
    display: grid;
    gap: 6px;
  }

  figcaption p {
    font-size: 16px;
  }

  .desenho {
    display: grid;
    gap: 6px;
  }

  svg {
    width: 100%;
    height: 112px;
    border-bottom: 2px solid var(--leitura-texto);
    touch-action: pan-y;
  }

  rect {
    fill: var(--destaque);
  }

  rect.apontada {
    fill: var(--leitura-texto);
  }

  .eixo {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    font-size: 15px;
    font-weight: 500;
  }
</style>
