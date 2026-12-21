<script lang="ts">
  import type { Snippet } from 'svelte';
  import { common } from '#lib/i18n/common/index.ts';

  interface Props {
    /** Where the name leads; `null` shows it as plain text. */
    href?: string | null;
    children?: Snippet;
  }

  let { href = '/', children }: Props = $props();
  const t = $derived(common());
</script>

<header class="topo">
  <svelte:element this={href === null ? 'span' : 'a'} class="marca titulo" {href}>
    {t.brand}
  </svelte:element>
  {@render children?.()}
</header>

<style>
  .topo {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 24px;
    padding: 8px var(--margem);
    background: var(--tinta);
    color: var(--papel);
    --botao-fundo: var(--azul);
    --botao-texto: var(--tinta);
  }

  .marca {
    display: inline-flex;
    align-items: center;
    min-height: var(--toque);
    color: var(--azul);
    font-size: 38px;
    line-height: 1;
    text-decoration: none;
  }
</style>
