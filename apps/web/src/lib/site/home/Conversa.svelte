<!--
  The link of the room, on WhatsApp. The phone that tells its way is far down the page and heavy to
  draw: it is fetched when the reader is about a window away, and its place is kept until then.
-->
<script lang="ts">
  import { site } from '#lib/i18n/site/index.ts';
  import { aproxima } from './entrada.ts';

  const t = $derived(site().zap);
  let near = $state(false);
</script>

<section aria-labelledby="zap">
  <div class="texto">
    <h2 id="zap">{t.title}</h2>
    <p>{t.text}</p>
  </div>
  <div class="lugar" {@attach aproxima(() => (near = true))}>
    {#if near}
      {#await import('./CaminhoDoLink.svelte') then { default: CaminhoDoLink }}
        <CaminhoDoLink />
      {:catch}
        <!-- Without a connection the words still say it all. -->
      {/await}
    {/if}
  </div>
</section>

<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    background: var(--azul);
    color: var(--tinta);
  }

  .texto {
    align-self: center;
    padding: 48px 32px 48px var(--margem);
  }

  h2 {
    font-size: clamp(76px, 13vw, 210px);
    line-height: 0.8;
  }

  .texto p {
    max-width: 30em;
    margin-top: 24px;
    font-size: 21px;
    line-height: 1.4;
  }

  /* As tall as the phone with its label and buttons, so that nothing jumps when it comes. */
  .lugar {
    display: grid;
    min-height: 760px;
    background: var(--indigo);
  }

  @media (max-width: 760px) {
    section {
      grid-template-columns: minmax(0, 1fr);
    }

    .texto {
      padding: 32px var(--margem);
    }

    h2 {
      font-size: clamp(76px, 25vw, 150px);
    }

    .lugar {
      min-height: calc(min(76vw, 300px) * 2.04 + 162px);
    }
  }
</style>
