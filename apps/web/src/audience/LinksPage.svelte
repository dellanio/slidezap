<script lang="ts">
  import type { PublicLink, PublicState } from '@slidezap/protocol';
  import { audience } from '#lib/i18n/audience/index.ts';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import type { PushedImages } from '#lib/rt/types.ts';
  import Slide from '#lib/ui/Slide.svelte';
  import SlideLinks from './SlideLinks.svelte';
  import TakeLinks from './TakeLinks.svelte';
  import TakeSlides from './TakeSlides.svelte';
  import { dayAndMonth, safeLinks, slideImage, slidesToTake } from './view.ts';

  interface Props {
    room: PublicState;
    pushed?: PushedImages | null | undefined;
    onopen: (link: PublicLink) => void;
  }

  let { room, pushed, onopen }: Props = $props();

  const t = $derived(audience());
  const links = $derived(safeLinks(room.links));
  const cover = $derived(room.slides[0]);
  const until = $derived.by(() => {
    if (room.linksUntil === null) return null;
    const { day, month } = dayAndMonth(room.linksUntil, locale.current);
    return t.onlineUntil(t.shortDate(day, month));
  });
</script>

<div class="final">
  {#if cover && cover.h1280 !== null}
    <Slide
      numero={cover.n}
      titulo={cover.title}
      largura={cover.w}
      altura={cover.h}
      src={slideImage(room, cover, pushed)}
    />
  {/if}
  <h1>{t.linksTitle}</h1>
  <p class="quem">{room.author ? t.byline(room.title, room.author) : room.title}</p>
  {#if until}
    <p class="ate">{until}</p>
  {/if}
  {#if slidesToTake(room).length > 0}
    <TakeSlides {room} />
  {/if}

  {#if links.length > 0}
    <div class="lista">
      <SlideLinks {room} {onopen} />
    </div>
    <div class="levar">
      <TakeLinks {links} title={room.title} big />
    </div>
  {:else}
    <p class="vazio">{t.noLinks}</p>
  {/if}
  <p class="feito">{t.madeWith}</p>
</div>

<style>
  .final {
    display: flex;
    flex: 1;
    flex-direction: column;
    background: var(--violeta);
    color: var(--papel);
    --divisor: var(--papel);
    --seta: var(--papel);
    --destaque: var(--azul);
  }

  h1 {
    padding: 16px 16px 8px;
    font-size: clamp(56px, 21.5vw, 84px);
    line-height: 0.86;
  }

  .quem,
  .ate,
  .vazio {
    padding: 0 16px;
  }

  .ate {
    font-weight: 700;
  }

  .vazio {
    margin: 24px 0;
    font-size: 21px;
  }

  .lista {
    padding-bottom: 16px;
  }

  .levar {
    margin-top: auto;
  }

  .feito {
    padding: 8px 16px 12px;
    background: var(--tinta);
    font-size: 16px;
    text-align: center;
  }

  .vazio + .feito {
    margin-top: auto;
  }

  @media (min-width: 760px) {
    .final {
      width: 100%;
      max-width: 720px;
      margin: 0 auto;
    }
  }
</style>
