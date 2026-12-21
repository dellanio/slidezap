<script lang="ts">
  import '#lib/styles/tokens.css';
  import '#lib/styles/fonts.css';
  import '#lib/styles/base.css';
  import { onMount, type Snippet } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { initLocale } from '#lib/i18n/locale.svelte.ts';
  import Rodape from '#lib/ui/Rodape.svelte';
  import { zoneOf } from '#lib/zones.ts';

  let { children }: { children: Snippet } = $props();

  // Full-screen controls have no room for a footer.
  const fullScreen = $derived(
    page.route.id === '/remote/[code]' || page.route.id === '/screen/[code]',
  );

  onMount(initLocale);

  beforeNavigate((navigation) => {
    const from = navigation.from?.url;
    const to = navigation.to?.url;
    if (navigation.willUnload || !from || !to) return;
    if (zoneOf(from.pathname) === zoneOf(to.pathname)) return;
    navigation.cancel();
    location.assign(to.href);
  });
</script>

{@render children()}
{#if !fullScreen}
  <Rodape />
{/if}
