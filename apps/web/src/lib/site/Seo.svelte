<!-- What a public page tells search engines, link previews and assistants. -->
<script lang="ts">
  import { LOCALES } from '#lib/i18n/detect.ts';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import { site } from '#lib/i18n/site/index.ts';
  import { markdownOf, PAGES, type PageName } from './addresses.ts';
  import { GUIDES, type GuideName } from './guides/addresses.ts';
  import { embedded } from './structured.ts';

  interface Props {
    page: PageName | GuideName;
    title: string;
    description: string;
    /** Address of the site, with no trailing slash. */
    origin: string;
    /** Structured data, on the pages that have it. */
    data?: object;
    /** What link previews call the page. */
    type?: 'website' | 'article';
  }

  let { page, title, description, origin, data, type = 'website' }: Props = $props();
  /** Null for a guide, written in one language only. */
  const translations = $derived(page in PAGES ? PAGES[page as PageName] : null);
  const path = $derived(translations?.[locale.current] ?? GUIDES[page as GuideName]);
  const address = $derived(`${origin}${path}`);
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="description" content={description} />
  <link rel="canonical" href={address} />
  {#if translations}
    {#each LOCALES as language (language)}
      <link rel="alternate" hreflang={language} href="{origin}{translations[language]}" />
    {/each}
    <!-- For readers of any other language. -->
    <link rel="alternate" hreflang="x-default" href="{origin}{translations['pt-BR']}" />
  {/if}
  <!-- The same page as plain text. -->
  <link rel="alternate" type="text/markdown" href={markdownOf(path)} />
  <link rel="describedby" type="text/plain" href="/llms.txt" />
  <meta property="og:type" content={type} />
  <meta property="og:site_name" content="SlideZap" />
  <meta property="og:url" content={address} />
  <meta property="og:title" content={title} />
  <meta property="og:description" content={description} />
  <meta property="og:locale" content={site().ogLocale} />
  <meta property="og:image" content="{origin}/og.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content={site().pitch} />
  <meta name="twitter:card" content="summary_large_image" />
  {#if data}
    <svelte:element this={'script'} type="application/ld+json">{embedded(data)}</svelte:element>
  {/if}
</svelte:head>
