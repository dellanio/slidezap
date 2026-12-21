<!-- A slide as large as its box allows, never stretched, cropped or covered. -->
<script lang="ts">
  import type { SlideImage } from '@slidezap/protocol';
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
  }

  let { deckId, slide, lugar = 'centro', grande = true, attempt = 0 }: Props = $props();
</script>

<div class={['encaixe', lugar]}>
  <div class="medida" style:width="min(100cqw, calc(100cqh * {slide.w / slide.h}))">
    {#key `${slide.n}:${attempt}`}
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
    flex: none;
  }
</style>
