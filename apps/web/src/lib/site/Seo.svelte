<!-- What a public page tells search engines, link previews and assistants. -->
<script lang="ts">
  import { LOCALES } from '#lib/i18n/detect.ts';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import { site } from '#lib/i18n/site/index.ts';
  import { markdownOf, PAGES, type PageName } from './addresses.ts';
  import { embedded } from './structured.ts';

  interface Props {
    page: PageName;
    title: string;
    description: string;
    /** Address of the site, with no trailing slash. */
    origin: string;
    /** Structured data, on the pages that have it. */
    data?: object;
  }

  let { page, title, description, origin, data }: Props = $props();
  const path = $derived(PAGES[page][locale.current]);
  const address = $derived(`${origin}${path}`);
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="description" content={description} />
  <link rel="canonical" href={address} />
  {#each LOCALES as language (language)}
    <link rel="alternate" hreflang={language} href="{origin}{PAGES[page][language]}" />
  {/each}
  <!-- For readers of any other language. -->
  <link rel="alternate" hreflang="x-default" href="{origin}{PAGES[page]['pt-BR']}" />
  <!-- The same page as plain text. -->
  <link rel="alternate" type="text/markdown" href={markdownOf(path)} />
  <link rel="describedby" type="text/plain" href="/llms.txt" />
  <meta property="og:type" content="website" />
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
