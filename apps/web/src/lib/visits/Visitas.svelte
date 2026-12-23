<!-- Asks before a visit is counted. `visits.ts`, added to the page after the build, shows it. -->
<script lang="ts">
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import { site } from '#lib/i18n/site/index.ts';
  import { PAGES } from '#lib/site/addresses.ts';
  import Botao from '#lib/ui/Botao.svelte';

  const t = $derived(site().visits);
</script>

<p class="mudar">
  <button type="button" data-visitas="abrir">{t.change}</button>
</p>

<section id="visitas" class="pergunta" aria-label={t.change} tabindex="-1" hidden>
  <div>
    <h2>{t.title}</h2>
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- one address per language -->
    <p>{t.text} <a href={PAGES.privacy[locale.current]}>{t.more}</a></p>
  </div>
  <div class="respostas">
    <Botao variante="claro" data-visitas="nao">{t.no}</Botao>
    <Botao variante="claro" data-visitas="sim">{t.yes}</Botao>
  </div>
</section>

<style>
  .mudar {
    padding: 0 var(--margem) 12px;
    background: var(--leitura-fundo);
    color: var(--leitura-texto);
    font-size: 16px;
  }

  .mudar button {
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    text-decoration: underline;
  }

  /* At the end of the page, so that it never covers the footer. */
  .pergunta {
    position: sticky;
    bottom: 0;
    z-index: 10;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 12px 32px;
    padding: 16px var(--margem);
    background: var(--tinta);
    color: var(--papel);
  }

  .pergunta[hidden] {
    display: none;
  }

  h2 {
    font-size: 28px;
  }

  .pergunta p {
    max-width: 40em;
    margin-top: 4px;
    font-size: 17px;
  }

  a {
    color: var(--azul);
  }

  .respostas {
    display: flex;
    gap: 12px;
  }

  @media (max-width: 480px) {
    .respostas {
      width: 100%;
    }

    .respostas :global(.botao) {
      flex: 1;
    }
  }
</style>
