<script lang="ts">
  import '#lib/styles/fonts-500.css';
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

{@render children()}
