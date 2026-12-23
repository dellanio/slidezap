<script lang="ts">
  import '#lib/styles/fonts-500.css';
  import type { Snippet } from 'svelte';
  import { PUBLIC_ANALYTICS_ID } from '$app/env/public';
  import { page } from '$app/state';
  import { languageLinksOf } from '#lib/site/guides/addresses.ts';
  import Rodape from '#lib/ui/Rodape.svelte';
  import Visitas from '#lib/visits/Visitas.svelte';

  let { children }: { children: Snippet } = $props();

  // An abuse report is never counted.
  const counted = $derived(PUBLIC_ANALYTICS_ID !== '' && page.route.id !== '/(site)/denunciar');
</script>

{@render children()}
<Rodape translations={languageLinksOf(page.url.pathname)} />
{#if counted}<Visitas />{/if}
