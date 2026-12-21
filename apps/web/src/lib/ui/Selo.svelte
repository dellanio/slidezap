<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

<span class="selo">{@render children()}</span>

<style>
  .selo {
    display: inline-block;
    padding: 3px 10px;
    background: var(--azul);
    color: var(--tinta);
    font-weight: 700;
    line-height: 1.3;
  }
</style>
