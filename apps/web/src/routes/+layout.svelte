<script lang="ts">
  import '#lib/styles/tokens.css';
  import '#lib/styles/fonts.css';
  import '#lib/styles/base.css';
  import { untrack, type Snippet } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { initLocale } from '#lib/i18n/locale.svelte.ts';
  import { languageOf } from '#lib/site/addresses.ts';
  import { zoneOf } from '#lib/zones.ts';

  let { children }: { children: Snippet } = $props();

  const address = $derived(languageOf(page.url.pathname));
  // While the site is built no effect runs, and the page has to come out in its language.
  untrack(() => address && initLocale(address));
  $effect.pre(() => initLocale(address));

  beforeNavigate((navigation) => {
    const from = navigation.from?.url;
    const to = navigation.to?.url;
    if (navigation.willUnload || !from || !to) return;
    if (zoneOf(from.pathname) === zoneOf(to.pathname)) return;
    navigation.cancel();
    location.assign(to.href);
  });
</script>

<!-- Each page that has room for a footer draws its own: the live screens never load it. -->
{@render children()}
