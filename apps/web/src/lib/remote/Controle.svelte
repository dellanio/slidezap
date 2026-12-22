<!--
  The phone of the presenter while the talk is on: one hand, in the dark. The notes are the part
  that shrinks; the controls and the forward button never leave the screen.
-->
<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import type {
    PresenterState,
    RemoteMessage,
    Metrics,
    PointerMode,
    SlideImage,
  } from '@slidezap/protocol';
  import { common } from '#lib/i18n/common/index.ts';
  import { remote } from '#lib/i18n/remote/index.ts';
  import Encaixe from '#lib/stage/Encaixe.svelte';
  import { fit } from '#lib/stage/fit.ts';
  import { clampSlide, holdAt, settleHold, type Hold } from '#lib/stage/hold.ts';
  import Botao from '#lib/ui/Botao.svelte';
  import Cronometro from '#lib/ui/Cronometro.svelte';
  import Icone from '#lib/ui/Icone.svelte';
  import Selo from '#lib/ui/Selo.svelte';
  import type { IconName } from '#lib/ui/icons.ts';
  import { loadNoteSize, saveNoteSize, type NoteSize } from './noteSize.ts';
  import OptionsDialog from './OptionsDialog.svelte';
  import PointerPad from './PointerPad.svelte';
  import { tapFilter } from './tap.ts';
  import type { WakeProblem } from './wakeLock.ts';

  interface Props {
    state: PresenterState;
    metrics: Metrics | null;
    live: boolean;
    /** Server clock minus device clock. */
    clockOffset: number;
    send: (message: RemoteMessage) => boolean;
    /** Why the screen may go dark, while the presenter has not dismissed it. */
    wakeWarning: WakeProblem | null;
    ondismisswake: () => void;
    /** The way into the quiz, in a room that has one. */
    quiz?: Snippet | undefined;
  }

  let {
    state: room,
    metrics,
    live,
    clockOffset,
    send,
    wakeWarning,
    ondismisswake,
    quiz,
  }: Props = $props();

  /** How long the server has to agree before the preview goes back. */
  const REVERT_MS = 3000;

  const t = $derived(remote());
  const accept = tapFilter();

  let hold = $state.raw<Hold | null>(null);
  let menu = $state(false);
  /** Null while the preview does not point. */
  let pointer = $state<PointerMode | null>(null);
  let noteSize = $state(loadNoteSize());

  const total = $derived(room.totalSlides);
  const shown = $derived(hold?.target ?? room.slide);
  const slide = $derived(image(shown));
  const after = $derived(image(shown + 1));
  const note = $derived(room.notesBySlide[String(shown)]?.trim() ?? '');
  const openPoll = $derived(room.poll?.open ? room.poll : null);

  function image(number: number): SlideImage | undefined {
    return room.deckImages.find((each) => each.n === number);
  }

  $effect(() => {
    const at = room.slide;
    untrack(() => (hold = settleHold(hold, at)));
  });

  $effect(() => {
    if (!hold) return;
    const timer = setTimeout(() => (hold = null), REVERT_MS);
    return () => clearTimeout(timer);
  });

  function resizeNotes(size: NoteSize) {
    noteSize = size;
    saveNoteSize(size);
  }

  function tapped(control: string, message: RemoteMessage): boolean {
    return accept(control, performance.now()) && send(message);
  }

  function go(dir: 'next' | 'prev') {
    const target = clampSlide(shown + (dir === 'next' ? 1 : -1), total);
    if (target === shown || !tapped(dir, { type: 'nav', dir })) return;
    hold = holdAt(hold, room.slide, target);
    navigator.vibrate?.(15);
  }

  interface Control {
    id: string;
    icon: IconName;
    label: string;
    /** The second line, which says that the control is on. */
    word: string | null;
    on: boolean;
    message: RemoteMessage;
  }

  const controls: Control[] = $derived([
    {
      id: 'blackout',
      icon: 'tela',
      label: t.blackout,
      word: room.blackout ? t.blackoutOn : null,
      on: room.blackout,
      message: { type: 'blackout', on: !room.blackout },
    },
    {
      id: 'poll',
      icon: 'barras',
      label: t.poll,
      word: openPoll ? t.score(openPoll.up, openPoll.down) : null,
      on: openPoll !== null,
      message: { type: 'poll', open: openPoll === null },
    },
    {
      id: 'qr',
      icon: 'qr',
      label: t.qr,
      word: room.qrExpanded ? t.qrOn : null,
      on: room.qrExpanded,
      message: { type: 'qrExpand', on: !room.qrExpanded },
    },
    {
      id: 'share',
      icon: room.shareOn ? 'pausa' : 'play',
      label: room.shareOn ? t.pause : t.paused,
      word: null,
      on: !room.shareOn,
      message: { type: 'share', on: !room.shareOn },
    },
  ]);
</script>

<div class="remoto">
  <div class="ver">
    <header class="ar">
      <p class="situacao">
        {#if live}
          <Selo>{t.onAir}</Selo>
        {:else}
          <span class="fora" role="status">{t.reconnecting}</span>
        {/if}
        {#if metrics}<span>{t.inRoom(metrics.connected)}</span>{/if}
      </p>
      <Cronometro
        inicio={room.timerStartedAt}
        desvio={clockOffset}
        planejado={room.plannedMinutes}
        slide={shown}
        {total}
      />
      <button type="button" class="opcoes" onclick={() => (menu = true)}>{t.options}</button>
    </header>

    <section class="agora">
      {#if slide}
        <Encaixe deckId={room.deckId} {slide} grande={false} />
        {#if pointer && live}
          <PointerPad
            ratio={slide.w / slide.h}
            mode={pointer}
            label={t.pointerArea}
            send={(message) => send(message)}
          />
        {/if}
      {/if}
      <p><b class="titulo">{shown}</b> {t.of(total)}</p>
    </section>

    <section class={['prox', { apontando: pointer }]}>
      {#if pointer}
        <div class="modos" role="group" aria-label={t.pointer}>
          <button
            type="button"
            aria-pressed={pointer === 'laser'}
            onclick={() => (pointer = 'laser')}
          >
            <Icone nome="laser" />
            <span>{t.laser}</span>
          </button>
          <button
            type="button"
            aria-pressed={pointer === 'spotlight'}
            onclick={() => (pointer = 'spotlight')}
          >
            <Icone nome="holofote" />
            <span>{t.spotlight}</span>
          </button>
          <button type="button" onclick={() => (pointer = null)}>
            <Icone nome="x" />
            <span>{t.pointerOff}</span>
          </button>
        </div>
      {:else}
        {#if after}
          <div class="miniatura">
            <Encaixe deckId={room.deckId} slide={after} grande={false} />
          </div>
          <p>{t.next}<b>{after.title}</b></p>
        {:else}
          <p class="ultimo">{t.lastSlide}</p>
        {/if}
        <button type="button" class="apontar" disabled={!live} onclick={() => (pointer = 'laser')}>
          <Icone nome="laser" />
          <span>{t.pointer}</span>
        </button>
      {/if}
    </section>
  </div>

  <div class={['agir', { 'com-quiz': quiz }]}>
    {#if metrics && !metrics.screenPaired}
      <p class="so-celular" role="status">{t.noScreen}</p>
    {:else if metrics && !metrics.screenOnline}
      <p class="sem-telao" role="alert"><Icone nome="alerta" />{t.screenOffline}</p>
    {/if}

    <!-- svelte-ignore a11y_no_noninteractive_tabindex (a scrolling area has to take focus) -->
    <section class="notas" aria-label={t.notes} tabindex="0">
      {#if wakeWarning}
        <div class="tela-acesa" role="status">
          <p>{wakeWarning === 'denied' ? t.wakeDenied : t.wakeUnsupported}</p>
          <Botao variante="claro" onclick={ondismisswake}>{t.understood}</Botao>
        </div>
      {/if}
      <p class={['texto', { vazio: !note }]} style:font-size="{noteSize}px">
        {note || t.noNotes}
      </p>
      {#if metrics}
        <p class="reacoes">
          {metrics.connected === 0 ? t.emptyRoom : t.reactions(metrics.reactions10s)}
        </p>
      {/if}
    </section>

    {@render quiz?.()}

    <div class="extras" role="group" aria-label={t.controls}>
      {#each controls as control (control.id)}
        <button
          type="button"
          class={{ ligado: control.on }}
          aria-pressed={control.on}
          disabled={!live}
          onclick={() => tapped(control.id, control.message)}
        >
          <Icone nome={control.icon} tamanho="26px" />
          <span>{control.label}</span>
          {#if control.word}<span>{control.word}</span>{/if}
        </button>
      {/each}
    </div>

    <div class="pares">
      <button type="button" class="volta" disabled={!live || shown <= 1} onclick={() => go('prev')}>
        <Icone nome="seta-esquerda" tamanho="clamp(30px, 6dvh, 52px)" />
        <span class="palavra" {@attach fit}><span class="titulo">{t.back}</span></span>
      </button>
      <button
        type="button"
        class="avanca"
        disabled={!live || shown >= total}
        onclick={() => go('next')}
      >
        <span class="palavra" {@attach fit}><span class="titulo">{t.forward}</span></span>
        <Icone nome="seta-direita" tamanho="clamp(30px, 6dvh, 52px)" />
      </button>
    </div>
  </div>

  <p class="visualmente-oculto" aria-live="polite">
    {common().slide(shown)}
    {t.of(total)}: {slide?.title ?? ''}
  </p>
</div>

<OptionsDialog
  bind:open={menu}
  {live}
  pollOpen={openPoll !== null}
  {noteSize}
  sample={note || t.noteSample}
  onnotesize={resizeNotes}
  {tapped}
/>

<style>
  .remoto {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    height: 100dvh;
    overflow: hidden;
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
      env(safe-area-inset-left);
    background: var(--tinta);
    color: var(--papel);
    --destaque: var(--azul);
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
  }

  /* In portrait the two halves are one column; lying down they sit side by side. */
  .ver,
  .agir {
    display: contents;
  }

  .ar {
    display: grid;
    flex: none;
    grid-template-columns: minmax(0, 1fr) auto auto;
    grid-template-rows: auto auto;
    column-gap: 10px;
    padding: 10px 16px 6px;
    font-size: 16px;
  }

  .situacao {
    display: flex;
    flex-wrap: wrap;
    grid-area: 1 / 1;
    align-self: start;
    align-items: center;
    gap: 4px 10px;
    z-index: 1;
  }

  .fora {
    padding: 3px 10px;
    background: var(--lilas);
    color: var(--tinta);
    font-weight: 700;
  }

  /* A subgrid, so that the words on the left wrap before they reach the time. */
  .ar :global(.cronometro) {
    display: grid;
    grid-area: 1 / 1 / 3 / 3;
    grid-template-columns: subgrid;
    grid-template-rows: subgrid;
    align-items: end;
  }

  .ar :global(.cronometro > span) {
    grid-area: 2 / 2;
    justify-self: end;
  }

  .ar :global(.cronometro > .tempo) {
    grid-area: 1 / 2;
    min-height: 46px;
    font-size: clamp(38px, 7dvh, 54px);
  }

  .ar :global(.cronometro > .ritmo) {
    grid-area: 2 / 1;
    justify-self: start;
  }

  .opcoes {
    grid-area: 1 / 3 / 3 / 4;
    align-self: center;
    min-width: var(--toque);
    min-height: var(--toque);
    padding: 0 10px;
    border: 0;
    background: var(--tinta-2);
    font-size: 15px;
    font-weight: 700;
  }

  .agora {
    position: relative;
    flex: 0 1 auto;
    height: min(56.25vw, 30dvh);
    min-height: 56px;
  }

  .agora > p {
    position: absolute;
    pointer-events: none;
    z-index: 2;
    right: 0;
    bottom: 0;
    padding: 4px 12px 2px;
    background: var(--tinta);
    font-size: 16px;
    line-height: 1;
  }

  .agora b {
    font-size: 38px;
  }

  .prox {
    display: flex;
    flex: none;
    align-items: center;
    gap: 14px;
    height: clamp(48px, 7.5dvh, 63px);
    background: var(--tinta-2);
  }

  .miniatura {
    flex: none;
    width: 112px;
    height: 100%;
  }

  .prox p {
    flex: 1;
    overflow: hidden;
    font-size: 15px;
    line-height: 1.15;
  }

  .prox b {
    display: block;
    overflow: hidden;
    font-size: 19px;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .ultimo {
    padding: 0 16px;
  }

  /* A tall phone has room for a second line of the next title. */
  @media (min-height: 760px) {
    .prox b {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      font-size: 17px;
      white-space: normal;
    }
  }

  .prox button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    align-self: stretch;
    min-width: 0;
    min-height: 48px;
    overflow: hidden;
    padding: 2px 4px;
    border: 0;
    background: var(--tinta-3);
    font-size: 15px;
    font-weight: 700;
    line-height: 1.1;
  }

  .apontar {
    flex: none;
    width: 84px;
  }

  .modos {
    display: grid;
    flex: 1;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    align-self: stretch;
    gap: 2px;
  }

  .prox button[aria-pressed='true'] {
    background: var(--violeta);
  }

  .prox button:disabled {
    color: var(--lilas-texto);
  }

  .so-celular {
    flex: none;
    padding: 6px 16px;
    background: var(--tinta-2);
    font-size: 16px;
    line-height: 1.2;
  }

  .sem-telao {
    display: flex;
    flex: none;
    align-items: center;
    gap: 10px;
    padding: 6px 16px;
    background: var(--papel);
    color: var(--tinta);
    font-size: 16px;
    font-weight: 700;
    line-height: 1.2;
  }

  .notas {
    flex: 1 1 0;
    /* Two lines stay readable: below that the preview gives way. */
    min-height: 56px;
    overflow-y: auto;
    overscroll-behavior: contain;
    user-select: text;
    -webkit-user-select: text;
  }

  .notas:focus-visible {
    outline-offset: -4px;
  }

  .texto {
    padding: 10px 16px 4px;
    line-height: 1.35;
    white-space: pre-line;
    overflow-wrap: break-word;
  }

  .vazio,
  .reacoes {
    color: var(--lilas-texto);
  }

  .reacoes {
    padding: 0 16px 8px;
    font-size: 15px;
  }

  /* The button beside the words: on a short phone it is in sight without scrolling. */
  .tela-acesa {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: 8px 12px;
    padding: 8px 16px;
    background: var(--indigo);
    font-size: 15px;
    line-height: 1.3;
  }

  .tela-acesa :global(.botao) {
    padding: 6px 12px;
  }

  .extras {
    display: grid;
    flex: none;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    height: clamp(60px, 10dvh, 84px);
  }

  .extras button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-height: 0;
    overflow: hidden;
    padding: 2px;
    border: 0;
    background: var(--tinta-2);
    font-size: 15px;
    font-weight: 700;
    line-height: 1.1;
    text-align: center;
  }

  .extras button:nth-child(odd) {
    background: var(--tinta-3);
  }

  .extras button.ligado {
    background: var(--violeta);
  }

  .prox button:active:not(:disabled),
  .extras button:active:not(:disabled),
  .pares button:active:not(:disabled) {
    filter: brightness(0.8);
  }

  .extras button:disabled {
    color: var(--lilas-texto);
  }

  /* The inner ring shows where the blocks touch. */
  .prox button:focus-visible,
  .extras button:focus-visible,
  .pares button:focus-visible {
    outline-offset: -7px;
    box-shadow: inset 0 0 0 10px var(--papel);
  }

  .pares {
    display: grid;
    flex: none;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    height: clamp(112px, 27dvh, 226px);
  }

  .pares button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-height: 0;
    overflow: hidden;
    padding: 0 6px;
    border: 0;
  }

  .palavra {
    width: 100%;
    text-align: center;
  }

  .palavra > span {
    display: block;
    line-height: 1;
    white-space: nowrap;
  }

  .volta {
    background: var(--papel);
    color: var(--tinta);
  }

  .volta .palavra > span {
    font-size: min(40px, 10vw);
  }

  .avanca {
    background: var(--azul);
    color: var(--tinta);
  }

  .avanca .palavra > span {
    font-size: min(68px, 17.4vw);
  }

  .pares button:disabled {
    background: var(--tinta-3);
    color: var(--lilas-texto);
  }

  /* Narrow columns: the time takes a line of its own, whatever the width of the font. */
  @media (max-width: 360px), (orientation: landscape) and (max-width: 700px) {
    .ar {
      grid-template-columns: minmax(0, 1fr) auto;
      padding: 6px 10px 4px;
    }

    .situacao {
      align-self: center;
    }

    .opcoes {
      grid-area: 1 / 2;
    }

    .ar :global(.cronometro) {
      display: flex;
      flex-flow: row wrap;
      grid-area: 2 / 1 / 3 / 3;
      justify-content: space-between;
      align-items: baseline;
      column-gap: 8px;
    }

    .ar :global(.cronometro > .tempo) {
      min-height: 0;
      font-size: 34px;
    }
  }

  /* Short screens: the preview gives way, and a control that is on keeps its word, not its icon. */
  @media (max-height: 760px) {
    .extras button {
      gap: 0;
    }

    .extras button.ligado :global(svg) {
      display: none;
    }
  }

  @media (max-height: 640px) {
    .agora {
      height: min(56.25vw, 26dvh);
    }
  }

  /* A very short screen gives up the next slide before any control. */
  @media (max-height: 480px) and (orientation: portrait) {
    .miniatura,
    .prox p {
      display: none;
    }

    .prox {
      justify-content: flex-end;
    }
  }

  /* Narrow columns: the picture of the next slide gives room to its title. */
  @media (max-width: 360px), (orientation: landscape) and (max-width: 700px) {
    .miniatura {
      width: 76px;
    }

    .prox {
      gap: 8px;
    }

    .apontar {
      width: 76px;
    }
  }

  @media (orientation: landscape) and (max-height: 540px) {
    .remoto {
      flex-direction: row;
    }

    .ver,
    .agir {
      display: flex;
      flex: 1 1 0;
      flex-direction: column;
      min-height: 0;
    }

    .ver .agora {
      flex: 1 1 0;
      height: auto;
    }

    .pares {
      height: clamp(112px, 36dvh, 190px);
    }

    /* The way into the quiz takes a line: on the shortest phones the notes give it up. */
    .com-quiz .notas {
      min-height: 32px;
    }

    /* The controls need more width than the preview on the smallest phones. */
    .agir {
      flex-grow: 1.25;
    }

    .volta .palavra > span {
      font-size: min(40px, 5vw);
    }

    .avanca .palavra > span {
      font-size: min(68px, 8.5vw);
    }
  }
</style>
