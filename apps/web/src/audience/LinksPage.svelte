<script lang="ts">
  import type { PublicLink, PublicState } from '@slidezap/protocol';
  import { audience } from '#lib/i18n/audience/index.ts';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import type { PushedImages } from '#lib/rt/types.ts';
  import Slide from '#lib/ui/Slide.svelte';
  import LinkList from './LinkList.svelte';
  import { dayAndMonth, linksAsText, safeLinks, slideImage } from './view.ts';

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
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  let copy = $state<'done' | 'failed' | null>(null);

  async function copyAll(): Promise<void> {
    try {
      await navigator.clipboard.writeText(linksAsText(links));
      copy = 'done';
    } catch {
      copy = 'failed';
    }
  }

  async function share(): Promise<void> {
    try {
      await navigator.share({ title: room.title, url: location.href });
    } catch {
      // Closing the share sheet rejects too; there is nothing to report.
    }
  }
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

  {#if links.length > 0}
    <div class="lista">
      <LinkList {links} {onopen} />
    </div>
    <p class="copia" role="status">
      {#if copy}
        {copy === 'done' ? t.copied : t.copyFailed}
      {/if}
    </p>
    <div class="levar">
      {#if canShare}
        <button type="button" class="compartilhar" onclick={share}>{t.share}</button>
      {/if}
      <button type="button" class="copiar" onclick={copyAll}>{t.copyAll}</button>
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
    padding: 8px 16px 0;
  }

  .copia {
    padding: 8px 16px;
    font-weight: 700;
  }

  .levar {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    margin-top: auto;
  }

  button {
    min-height: 72px;
    padding: 0 6px;
    border: 0;
    font-weight: 700;
  }

  button:focus-visible {
    outline-offset: -7px;
  }

  .compartilhar {
    background: var(--azul);
    color: var(--tinta);
  }

  .copiar {
    background: var(--tinta);
    color: var(--papel);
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
