<script lang="ts">
  import type { PublicLink, PublicSlide, PublicState, ReactionKind } from '@slidezap/protocol';
  import { audience } from '#lib/i18n/audience/index.ts';
  import { common } from '#lib/i18n/common/index.ts';
  import type { PushedImages } from '#lib/rt/types.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import Reacoes from '#lib/ui/Reacoes.svelte';
  import Slide from '#lib/ui/Slide.svelte';
  import LinkList from './LinkList.svelte';
  import { safeLinks, slideImage } from './view.ts';

  interface Props {
    room: PublicState;
    /** The slide on this phone, which may be behind the presenter. */
    slide: PublicSlide;
    pushed?: PushedImages | null | undefined;
    connected: boolean;
    onprevious: () => void;
    onnext: () => void;
    onlive: () => void;
    onreact: (kind: ReactionKind) => void;
    onopen: (link: PublicLink) => void;
  }

  let { room, slide, pushed, connected, onprevious, onnext, onlive, onreact, onopen }: Props =
    $props();

  const t = $derived(audience());
  const c = $derived(common());
  const links = $derived(safeLinks(room.links));
  const here = $derived(links.filter((link) => link.slide === slide.n));
  const behind = $derived(slide.n !== room.slide);
  const hasPrevious = $derived(slide.n > 1);
  const hasNext = $derived(slide.n < room.maxSlideReached);
</script>

<div class="ao-vivo">
  <div class="palco">
    <div class="imagem">
      <Slide
        numero={slide.n}
        titulo={slide.title}
        largura={slide.w}
        altura={slide.h}
        src={slideImage(room, slide, pushed)}
      />
    </div>
    <h1><span>{c.slide(slide.n)}</span> {slide.title}</h1>
    {#if !room.shareOn && slide.n === room.slide}
      <p class="pausado">{t.paused}</p>
    {/if}
    {#if behind}
      <button type="button" class="voltar" onclick={onlive}>
        <Icone nome="ao-vivo" />
        {t.backToLive}
      </button>
    {/if}
    {#if hasPrevious || hasNext}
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
    {#if here.length > 0}
      <section>
        <h2>{t.slideLinks}</h2>
        <LinkList links={here} {onopen} />
      </section>
    {/if}
    {#if links.length > here.length}
      <section>
        <h2>{t.allLinks}</h2>
        <LinkList {links} {onopen} />
      </section>
    {/if}
    {#if room.reactions.length > 0}
      <div class="reagir">
        <Reacoes tipos={room.reactions} disabled={!connected} onreagir={onreact} />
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

  h1 {
    padding: 12px 16px 10px;
    background: var(--violeta);
    color: var(--papel);
    font-size: clamp(42px, 11.8vw, 52px);
    line-height: 0.86;
  }

  h1 span {
    display: block;
    margin-bottom: 4px;
    font: 700 17px/1.2 var(--fonte-texto);
    text-transform: none;
    letter-spacing: 0;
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
    background: var(--tinta);
    color: var(--papel);
  }

  .voltar {
    background: var(--azul);
    color: var(--tinta);
  }

  section {
    padding: 16px 16px 6px;
  }

  h2 {
    font-size: 30px;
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
