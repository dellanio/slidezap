<!-- A route that only has its title so far. -->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let { titulo, children }: { titulo: string; children?: Snippet } = $props();
</script>

<svelte:head>
  <title>{titulo} · SlideZap</title>
</svelte:head>

<main class="margem">
  <h1>{titulo}</h1>
  {@render children?.()}
</main>
