<!-- One screen, one giant sentence: loading, errors and the full room. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import { PAGES } from '#lib/site/addresses.ts';
  import Logo from '#lib/ui/Logo.svelte';

  let { title, text, children }: { title: string; text: string; children?: Snippet } = $props();
</script>

<header>
  <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- no router here -->
  <a href={PAGES.home[locale.current]}><Logo /></a>
</header>
<div class="aviso-cheio">
  <h1>{title}</h1>
  <p>{text}</p>
  {@render children?.()}
</div>

<style>
  header {
    padding: 4px 16px;
    background: var(--tinta);
  }

  a {
    display: inline-flex;
    align-items: center;
    min-height: var(--toque);
    font-size: 38px;
    line-height: 1;
    text-decoration: none;
  }

  .aviso-cheio {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 16px;
    padding: 24px 16px;
    background: var(--violeta);
    color: var(--papel);
    --divisor: var(--papel);
    --seta: var(--papel);
  }

  h1 {
    font-size: clamp(56px, 19vw, 104px);
  }

  p {
    font-size: 21px;
  }

  @media (min-width: 760px) {
    .aviso-cheio {
      padding: 40px max(40px, calc(50% - 360px));
    }
  }
</style>
