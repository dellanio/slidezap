<script lang="ts">
  import { page } from '$app/state';
  import { common } from '#lib/i18n/common/index.ts';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import { PAGES } from '#lib/site/addresses.ts';
  import Botao from '#lib/ui/Botao.svelte';
  import Rodape from '#lib/ui/Rodape.svelte';
  import Topo from '#lib/ui/Topo.svelte';

  const t = $derived(common().page);
  const missing = $derived(page.status === 404);
  const title = $derived(missing ? t.notFoundTitle : t.errorTitle);
</script>

<svelte:head>
  <title>{title} · SlideZap</title>
</svelte:head>

<Topo />

<main>
  <p class="estado titulo" aria-hidden="true">{page.status}</p>
  <h1>{title}</h1>
  <p>{missing ? t.notFoundBody : t.errorBody}</p>
  <div class="acoes">
    {#if !missing}
      <Botao onclick={() => location.reload()}>{t.reload}</Botao>
    {/if}
    <!-- A full load: whatever failed is left behind. -->
    <Botao
      variante={missing ? 'principal' : 'claro'}
      href={PAGES.home[locale.current]}
      data-sveltekit-reload
    >
      {t.home}
    </Botao>
  </div>
</main>

<Rodape />

<style>
  main {
    display: grid;
    align-content: center;
    justify-items: start;
    gap: 16px;
    min-height: 70vh;
    padding: 40px var(--margem);
    background: var(--violeta);
    color: var(--papel);
    --botao-fundo: var(--azul);
    --botao-texto: var(--tinta);
  }

  .estado {
    color: var(--azul);
    font-size: clamp(96px, 22vw, 220px);
    line-height: 0.8;
  }

  h1 {
    font-size: clamp(44px, 9vw, 112px);
  }

  p:not(.estado) {
    max-width: 34em;
    font-size: 21px;
  }

  .acoes {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
</style>
