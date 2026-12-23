<script lang="ts">
  import { untrack } from 'svelte';
  import type { PublicLink, PublicSlide, PublicState, ReactionKind } from '@slidezap/protocol';
  import type PhoneSlide from '#lib/phone/PhoneSlide.svelte';
  import { audience } from '#lib/i18n/audience/index.ts';
  import { common } from '#lib/i18n/common/index.ts';
  import type { PushedImages } from '#lib/rt/types.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import Slide from '#lib/ui/Slide.svelte';
  import ReactionBar from './ReactionBar.svelte';
  import SlideLinks from './SlideLinks.svelte';
  import TakeLinks from './TakeLinks.svelte';
  import { safeLinks, slideImage } from './view.ts';

  interface Props {
    room: PublicState;
    /** The slide on this phone, which may be behind the presenter. */
    slide: PublicSlide;
    pushed?: PushedImages | null | undefined;
    connected: boolean;
    /** Draws the slide for a phone; null where the picture itself is shown. */
    Drawing?: typeof PhoneSlide | null;
    onprevious: () => void;
    onnext: () => void;
    onlive: () => void;
    onreact: (kind: ReactionKind) => void;
    onopen: (link: PublicLink) => void;
    onzoom: () => void;
  }

  let {
    room,
    slide,
    pushed,
    connected,
    Drawing = null,
    onprevious,
    onnext,
    onlive,
    onreact,
    onopen,
    onzoom,
  }: Props = $props();

  const t = $derived(audience());
  const c = $derived(common());
  const links = $derived(safeLinks(room.links));
  const src = $derived(slideImage(room, slide, pushed));
  const behind = $derived(slide.n !== room.slide);
  /** Positive when the person is behind the presenter. */
  const delay = $derived(room.slide - slide.n);
  let zoomButton = $state<HTMLButtonElement>();

  /** A touch on the picture is the same as the button: focus returns there on closing. */
  function touched(): void {
    zoomButton?.focus({ preventScroll: true });
    onzoom();
  }
  const hasPrevious = $derived(slide.n > 1);
  const hasNext = $derived(slide.n < room.maxSlideReached);

  let drawn = $state<HTMLElement>();
  // A drawn slide can be longer than the screen: the next one starts from its top, unless the
  // person has already gone past it, to the links.
  $effect.pre(() => {
    void slide.n;
    const box = untrack(() => drawn)?.getBoundingClientRect();
    if (box && box.top < 0 && box.bottom > innerHeight / 3) window.scrollTo(0, 0);
  });
</script>

<div class="ao-vivo">
  <div class="palco">
    {#if Drawing && room.phone && slide.phone}
      <div class="desenho" bind:this={drawn}>
        <Drawing
          layout={room.phone.layout}
          colors={room.phone.colors}
          content={slide.phone}
          number={slide.n}
          name={slide.title}
          {src}
          width={slide.w}
          height={slide.h}
        />
      </div>
      <div class="barra">
        {#if hasPrevious}
          <button type="button" aria-label={t.previous} onclick={onprevious}>
            <Icone nome="seta-esquerda" />
          </button>
        {/if}
        <button type="button" class="original" bind:this={zoomButton} onclick={onzoom}>
          <Icone nome="lupa" />
          {t.seeOriginal}
        </button>
        {#if hasNext}
          <button type="button" aria-label={t.next} onclick={onnext}>
            <Icone nome="seta-direita" />
          </button>
        {/if}
      </div>
    {:else}
      <div class="imagem">
        <Slide
          numero={slide.n}
          titulo={slide.title}
          largura={slide.w}
          altura={slide.h}
          {src}
          preto={room.blackout ? t.blackout : null}
        />
        {#if src}
          <!-- A second way in, for the finger; the button by the title is the accessible one. -->
          <button type="button" class="toque" tabindex="-1" aria-hidden="true" onclick={touched}
          ></button>
        {/if}
      </div>
      <div class="cabeca">
        <h1><span>{c.slide(slide.n)}</span> {slide.title}</h1>
        {#if src}
          <button type="button" class="ampliar" bind:this={zoomButton} onclick={onzoom}>
            <Icone nome="lupa" />
            {t.tapToZoom}
          </button>
        {/if}
      </div>
    {/if}
    {#if !room.shareOn && !room.blackout && slide.n === room.slide}
      <p class="pausado">{t.paused}</p>
    {/if}
    {#if behind}
      <button type="button" class="voltar" onclick={onlive}>
        <Icone nome="ao-vivo" />
        {t.backToLive}
        <span class="atraso">{delay > 0 ? t.behindBy(delay) : t.aheadBy(-delay)}</span>
      </button>
    {/if}
    {#if (hasPrevious || hasNext) && !(Drawing && slide.phone)}
      <nav aria-label={t.navigation}>
        {#if hasPrevious}
          <button type="button" onclick={onprevious}>
            <Icone nome="seta-esquerda" />
            {t.previous}
          </button>
        {/if}
        {#if hasNext}
          <button type="button" onclick={onnext}>
            {t.next}
            <Icone nome="seta-direita" />
          </button>
        {/if}
      </nav>
    {/if}
  </div>

  <div class="lado">
    <SlideLinks {room} current={slide.n} {onopen} />
    {#if links.length > 0}
      <div class="levar">
        <TakeLinks {links} title={room.title} />
      </div>
    {/if}
    {#if room.reactions.length > 0}
      <div class="reagir">
        <ReactionBar kinds={room.reactions} disabled={!connected} {onreact} />
      </div>
    {/if}
  </div>
</div>

<style>
  .ao-vivo {
    display: flex;
    flex: 1;
    flex-direction: column;
  }

  /* One column on a phone: the wrappers vanish so that the reactions can stick to the foot. */
  .palco,
  .lado {
    display: contents;
  }

  .imagem {
    position: relative;
  }

  .desenho {
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
  }

  .barra {
    display: flex;
    background: var(--botao-secundario-fundo);
    color: var(--papel);
  }

  .barra button {
    flex: none;
    width: 60px;
    background: none;
  }

  .barra .original {
    flex: 1;
  }

  .toque {
    position: absolute;
    inset: 0;
    width: 100%;
    background: none;
  }

  /*
   * The button sits beside the title while the longest word of the title fits next to it; a word
   * that would be cut in two sends the button to a line of its own instead.
   */
  .cabeca {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: flex-end;
    background: var(--violeta);
    color: var(--papel);
  }

  h1 {
    flex: 1 1 auto;
    width: min-content;
    max-width: 100%;
    padding: 12px 10px 10px 16px;
    font-size: clamp(36px, 10.8vw, 42px);
    line-height: 0.86;
  }

  h1 span {
    display: block;
    margin-bottom: 4px;
    font: 700 17px/1.2 var(--fonte-texto);
    text-transform: none;
    letter-spacing: 0;
  }

  .ampliar {
    flex: none;
    gap: 6px;
    width: 96px;
    padding: 8px 12px 8px 0;
    background: none;
    font-size: 15px;
    font-weight: 500;
    line-height: 1.1;
    text-align: left;
  }

  .ampliar:focus-visible {
    outline-color: var(--papel);
    box-shadow: none;
  }

  .pausado {
    padding: 10px 16px;
    background: var(--leitura-leve);
    font-weight: 700;
  }

  nav {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
  }

  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-height: var(--toque);
    padding: 6px 12px;
    border: 0;
    font-weight: 700;
    line-height: 1.2;
  }

  button:focus-visible {
    outline-offset: -7px;
  }

  nav button {
    background: var(--botao-secundario-fundo);
    color: var(--papel);
  }

  .voltar {
    flex-wrap: wrap;
    background: var(--azul);
    color: var(--tinta);
  }

  .atraso {
    font-weight: 400;
  }

  .levar {
    margin-bottom: 16px;
    padding: 0 16px;
  }

  .reagir {
    /* Lines the heading up with the link lists, which keep 16 px at every width. */
    --margem: 16px;
    position: sticky;
    bottom: 0;
    margin-top: auto;
    padding-top: 12px;
    background: var(--leitura-fundo);
  }

  /* A focused link must not end up behind the reactions. */
  :global(html) {
    scroll-padding-bottom: 180px;
  }

  /* On a short phone the heading costs more than it says; screen readers keep it. */
  @media (max-height: 700px) {
    .reagir {
      padding-top: 0;
    }

    .reagir :global(h2) {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }

  @media (min-width: 760px) {
    .ao-vivo {
      width: 100%;
      max-width: 720px;
      margin: 0 auto;
    }
  }

  @media (min-width: 1000px) {
    .ao-vivo {
      display: grid;
      grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
      align-items: stretch;
      max-width: 1200px;
    }

    .palco,
    .lado {
      display: flex;
      flex-direction: column;
    }
  }
</style>
