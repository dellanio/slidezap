<!-- What a public page tells search engines, link previews and assistants. -->
<script lang="ts">
  import { site } from '#lib/i18n/site/index.ts';
  import { embedded } from './structured.ts';

  interface Props {
    title: string;
    description: string;
    /** Address of the site, with no trailing slash. */
    origin: string;
    path: string;
    /** The same page as plain text. */
    markdown: string;
    /** Structured data, on the pages that have it. */
    data?: object;
  }

  let { title, description, origin, path, markdown, data }: Props = $props();
  const address = $derived(`${origin}${path}`);
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="description" content={description} />
  <link rel="canonical" href={address} />
  <link rel="alternate" type="text/markdown" href={markdown} />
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
  <meta property="og:image:alt" content={site().headline} />
  <meta name="twitter:card" content="summary_large_image" />
  {#if data}
    <!-- Our own text, with every `<` escaped. -->
    <!-- eslint-disable-next-line svelte/no-at-html-tags -->
    {@html `<script type="application/ld+json">${embedded(data)}</` + 'script>'}
  {/if}
</svelte:head>
