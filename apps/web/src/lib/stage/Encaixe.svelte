<!-- A slide as large as its box allows, never stretched, cropped or covered. -->
<script lang="ts">
  import type { SlideImage } from '@slidezap/protocol';
  import type { Snippet } from 'svelte';
  import Slide from '#lib/ui/Slide.svelte';
  import { imageUrl } from './format.ts';

  interface Props {
    deckId: string;
    slide: SlideImage;
    /** `canto` sits it in the bottom left corner. */
    lugar?: 'centro' | 'canto';
    /** The 1920 image, for the wall. The phone is fine with the 1280 one. */
    grande?: boolean;
    /** A new value loads the image again. */
    attempt?: number;
    /** What is drawn over the picture, in a box of exactly its size. */
    sobre?: Snippet;
  }

  let { deckId, slide, lugar = 'centro', grande = true, attempt = 0, sobre }: Props = $props();

  // The image element stays from one slide to the next, so the wall keeps the old slide until the
  // new one is drawn. One that failed is replaced on the way out, to be asked for again.
  let failed: number | null = null;
  let renewals = $state(0);

  $effect.pre(() => {
    if (failed === null || failed === slide.n) return;
    failed = null;
    renewals += 1;
  });

  // Capture: `error` does not bubble.
  function watchFailures(box: HTMLElement) {
    const note = () => (failed = slide.n);
    box.addEventListener('error', note, true);
    return () => box.removeEventListener('error', note, true);
  }
</script>

<div class={['encaixe', lugar]} {@attach watchFailures}>
  <div class="medida" style:width="min(100cqw, calc(100cqh * {slide.w / slide.h}))">
    {#key `${attempt}:${renewals}`}
      <Slide
        numero={slide.n}
        titulo={slide.title}
        largura={slide.w}
        altura={slide.h}
        src={imageUrl(deckId, slide.h1280)}
        srcGrande={imageUrl(deckId, slide.h1920)}
        {grande}
      />
    {/key}
    {@render sobre?.()}
  </div>
</div>

<style>
  .encaixe {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    overflow: hidden;
    container-type: size;
  }

  .canto {
    align-items: flex-end;
    justify-content: flex-start;
  }

  .medida {
    position: relative;
    flex: none;
  }
</style>
