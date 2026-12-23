<script lang="ts">
  import '#lib/styles/fonts-500.css';
  import type { Snippet } from 'svelte';
  import Rodape from '#lib/ui/Rodape.svelte';

  let { children }: { children: Snippet } = $props();
</script>

{@render children()}
<Rodape />
