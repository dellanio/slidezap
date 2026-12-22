<!--
  What tells the options apart without colour: a letter and a shape, the same on the big screen,
  on the remote and on the phones.
-->
<script lang="ts">
  import { LETTERS } from './state.ts';

  let { index }: { index: number } = $props();

  /** Triangle, diamond, circle and square. */
  const SHAPES = [
    'M12 3 22.5 21H1.5Z',
    'M12 1.5 22.5 12 12 22.5 1.5 12Z',
    'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
    'M3 3h18v18H3Z',
  ];
</script>

<span class="marca">
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d={SHAPES[index]} fill="currentColor" />
  </svg>
  <b>{LETTERS[index]}</b>
</span>

<style>
  .marca {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 0.25em;
  }

  svg {
    width: 0.8em;
    height: 0.8em;
  }

  b {
    min-width: 0.6em;
    font-family: var(--fonte-titulo);
    font-weight: 900;
    line-height: 1;
  }
</style>
