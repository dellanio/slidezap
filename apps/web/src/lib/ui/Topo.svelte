<script lang="ts">
  import type { Snippet } from 'svelte';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import { PAGES } from '#lib/site/addresses.ts';
  import Logo from './Logo.svelte';

  interface Props {
    /** Where the name leads, if not to the home page; `null` shows it as plain text. */
    href?: string | null;
    children?: Snippet;
  }

  let { href = PAGES.home[locale.current], children }: Props = $props();
</script>

<header class="topo">
  <svelte:element this={href === null ? 'span' : 'a'} class="marca" {href}>
    <Logo />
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
    font-size: 38px;
    line-height: 1;
    text-decoration: none;
  }
</style>
