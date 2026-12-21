<!-- Labelled bars with their numbers written: the largest stands out. -->
<script lang="ts">
  import { panel } from '#lib/i18n/panel/index.ts';
  import type { Bar } from './report.ts';

  let { bars }: { bars: readonly Bar[] } = $props();
</script>

<ol>
  {#each bars as bar, index (index)}
    <li>
      <span>{bar.label}</span>
      <b>{bar.value.toLocaleString(panel().localeTag)}</b>
      <i aria-hidden="true" style:width="{bar.share * 100}%"></i>
    </li>
  {/each}
</ol>

<style>
  ol {
    display: grid;
    gap: 7px;
  }

  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 2px 12px;
    font-weight: 700;
  }

  span {
    overflow-wrap: anywhere;
  }

  b {
    font-size: 22px;
  }

  i {
    grid-column: 1 / -1;
    height: 28px;
    background: var(--leitura-texto);
  }

  li:first-child i {
    background: var(--destaque);
  }
</style>
