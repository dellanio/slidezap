<!-- A slide in small, from the deck's smaller image, loaded only when it comes into view. -->
<script lang="ts">
  import type { Deck } from '@slidezap/protocol';
  import { common } from '#lib/i18n/common/index.ts';
  import Slide from '#lib/ui/Slide.svelte';

  let { deck, slide }: { deck: Deck; slide: number } = $props();
  const image = $derived(deck.slides.find(({ n }) => n === slide));
</script>

{#if image}
  <img
    src="/img/{deck.id}/{image.h1280}"
    alt="{common().slide(slide)}: {image.title}"
    width={image.w}
    height={image.h}
    loading="lazy"
    decoding="async"
  />
{:else}
  <Slide numero={slide} titulo={deck.title} />
{/if}

<style>
  /* Never cropped: the slide belongs to the presenter. */
  img {
    width: 100%;
    height: auto;
    aspect-ratio: 16 / 9;
    object-fit: contain;
    background: var(--lilas);
  }
</style>
