<!-- A text of a guide, with its links. -->
<script lang="ts">
  import { pieces } from './guide.ts';

  let { text }: { text: string } = $props();
</script>

{#each pieces(text) as piece, i (i)}
  {#if piece.href}
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path here -->
    <a href={piece.href}>{piece.text}</a>
  {:else}{piece.text}{/if}
{/each}
