<!-- The privacy policy and the terms: the same layout for two texts. -->
<script lang="ts">
  import type { Locale } from '#lib/i18n/detect.ts';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import { legal } from '#lib/i18n/site/legal/index.ts';
  import Topo from '#lib/ui/Topo.svelte';
  import Seo from './Seo.svelte';

  interface Props {
    document: 'privacy' | 'terms';
    /** Set when the site is built; empty when whoever published it gave none. */
    contact: string;
    /** Address of the site, with no trailing slash. */
    origin: string;
    /** Where the server is, by language; empty when the site runs at Cloudflare. */
    server: Record<Locale, string>;
    /** Where the bucket of the slide images is, by language; empty when there is none. */
    images: Record<Locale, string>;
  }

  let { document: which, contact, origin, server, images }: Props = $props();
  const t = $derived(legal());
  const page = $derived(
    which === 'privacy'
      ? t.privacy({ server: server[locale.current], images: images[locale.current] })
      : t.terms,
  );
  const path = $derived(which === 'privacy' ? '/privacidade' : '/termos');
</script>

<Seo
  title="{page.title} · SlideZap"
  description={page.description}
  {origin}
  {path}
  markdown="{path}.md"
/>

<Topo />

<main>
  <div class="abertura">
    <h1>{page.title}</h1>
    <p>{page.intro}</p>
  </div>

  <div class="texto">
    <section>
      <h2>{t.contactTitle}</h2>
      {#if contact}
        <p>{t.contact} <a href="mailto:{contact}">{contact}</a>.</p>
      {:else}
        <p>{t.contactMissing}</p>
      {/if}
    </section>

    {#each page.sections as section (section.title)}
      <section>
        <h2>{section.title}</h2>
        {#if section.list}
          <ul>
            {#each section.list as item (item)}
              <li>{item}</li>
            {/each}
          </ul>
        {/if}
        {#each section.text ?? [] as paragraph (paragraph)}
          <p>{paragraph}</p>
        {/each}
      </section>
    {/each}

    <!-- A plain address, so that the component can be drawn without the router. -->
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
    <p><a class="denuncia" href="/denunciar">{t.report}</a></p>
  </div>
</main>

<style>
  .abertura {
    display: grid;
    gap: 16px;
    padding: 28px var(--margem);
    background: var(--violeta);
    color: var(--papel);
  }

  h1 {
    font-size: clamp(44px, 8vw, 104px);
  }

  .abertura p {
    max-width: 36em;
    font-size: 21px;
  }

  .texto {
    display: grid;
    gap: 32px;
    padding: 32px var(--margem) 48px;
    overflow-wrap: break-word;
  }

  section,
  .texto > p {
    display: grid;
    gap: 12px;
    max-width: 44em;
  }

  h2 {
    color: var(--destaque);
  }

  ul {
    padding-left: 1.2em;
    list-style: square;
  }

  li + li {
    margin-top: 6px;
  }

  a {
    overflow-wrap: anywhere;
  }

  .denuncia {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    font-weight: 700;
  }
</style>
