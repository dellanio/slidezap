<!--
  The big screen while the talk is on. Sizes follow a unit `--u` that is 1px on a 1280×720
  window, so the screen keeps its proportions on any projector.
-->
<script lang="ts">
  import type { SlideImage, StageState } from '@slidezap/protocol';
  import type { Snippet } from 'svelte';
  import { common } from '#lib/i18n/common/index.ts';
  import { screen } from '#lib/i18n/screen/index.ts';
  import type Placar from '#lib/ui/Placar.svelte';
  import Qr from '#lib/ui/Qr.svelte';
  import Encaixe from './Encaixe.svelte';
  import type Flutuantes from './Flutuantes.svelte';
  import { fit } from './fit.ts';
  import { displayUrl } from './format.ts';
  import type { Flying } from './flying.ts';
  import type { WallPointer } from './pointerLazy.ts';
  import Ponteiro from './Ponteiro.svelte';

  interface Props {
    state: StageState;
    slide: SlideImage;
    reconnecting: boolean;
    reactions: readonly Flying[];
    /** Draws the reactions that fly; null until the first one came in. */
    lane: typeof Flutuantes | null;
    /** The score of the poll; null until a first poll opened. */
    score: typeof Placar | null;
    extra: number;
    /** With reduced motion nothing flies and this counts what came in. */
    onlyCounter: boolean;
    onlanded: (id: number) => void;
    /** Goes up on each reconnection, to ask again for a slide that failed to load without one. */
    attempt: number;
    /** The laser and the spotlight, over the slide only. */
    pointer: WallPointer;
    /** What the side column says about the slides stored on this computer. */
    stored?: Snippet<[onPaper: boolean]>;
    /** While a quiz runs it takes the place of the slide. */
    quiz?: Snippet | undefined;
  }

  let {
    state: room,
    slide,
    reconnecting,
    reactions,
    lane: Lane,
    score: Score,
    extra,
    onlyCounter,
    onlanded,
    attempt,
    pointer,
    stored,
    quiz,
  }: Props = $props();

  const t = $derived(screen());
  const openPoll = $derived(room.poll?.open ? room.poll : null);
  const isLast = $derived(slide.n === room.totalSlides && slide.n > 1);
  // The large QR gives way to the poll, which needs the band and the column.
  const invite = $derived((slide.n === 1 || isLast) && !openPoll && !quiz);
  const address = $derived(displayUrl(room.publicUrl));
  const counter = $derived(
    extra === 0 ? '' : onlyCounter ? t.reactionCount(extra) : t.extra(extra),
  );
</script>

{#snippet ponteiro()}
  <Ponteiro {pointer} ratio={slide.w / slide.h} />
{/snippet}

<div class="quadro">
  {#if invite}
    <div class={['abertura', { ultimo: isLast }]}>
      <div class="chamada" {@attach fit}>
        <p class="titulo">{isLast ? t.callLast : t.call}</p>
      </div>
      <div class="baixo">
        <div class="pequeno">
          <Encaixe deckId={room.deckId} {slide} {attempt} lugar="canto" sobre={ponteiro} />
        </div>
        <div class="raia">
          {#if Lane}<Lane itens={reactions} onchegou={onlanded} />{/if}
          {#if counter}<p class="contador">{counter}</p>{/if}
        </div>
      </div>
    </div>
    <div class="convite">
      <div class="qr-grande"><Qr texto={room.publicUrl} rotulo={t.scanLabel} /></div>
      <div class="endereco" {@attach fit}><p class="titulo">{address}</p></div>
      <p class="sem-conta">{t.noAccount}</p>
      {@render stored?.(true)}
      {#if reconnecting}<p class="aviso" role="status">{t.reconnecting}</p>{/if}
    </div>
  {:else}
    <div class="comum">
      <div class="area">
        {#if quiz}
          {@render quiz()}
        {:else}
          <Encaixe deckId={room.deckId} {slide} {attempt} sobre={ponteiro} />
        {/if}
      </div>
      {#if openPoll}
        <div class="faixa">
          <p class="rotulo">{t.pollOpen}</p>
          {#if Score}<Score concordo={openPoll.up} discordo={openPoll.down} />{/if}
        </div>
      {/if}
    </div>
    <div class="coluna">
      <div class="qr-pequeno"><Qr texto={room.publicUrl} rotulo={t.scanLabel} /></div>
      {@render stored?.(false)}
      <div class="raia">
        {#if Lane}<Lane itens={reactions} onchegou={onlanded} />{/if}
        {#if counter}<p class="contador">{counter}</p>{/if}
      </div>
      {#if reconnecting}<p class="aviso" role="status">{t.reconnecting}</p>{/if}
      {#if openPoll}
        <p class="total">{common().votes(openPoll.up + openPoll.down)}</p>
      {/if}
    </div>
  {/if}

  {#if room.qrExpanded}
    <div class="ampliado">
      <div class="qr-ampliado"><Qr texto={room.publicUrl} rotulo={t.scanLabel} /></div>
      <div class="endereco" {@attach fit}><p class="titulo">{address}</p></div>
    </div>
  {/if}
</div>

<style>
  /* Registered, so that it is computed here and the lanes below do not measure it again. */
  @property --u {
    syntax: '<length>';
    inherits: true;
    initial-value: 1px;
  }

  .quadro {
    --u: min(calc(100cqw / 1280), calc(100cqh / 720));
    position: absolute;
    inset: 0;
    display: flex;
    background: var(--tinta);
    color: var(--papel);
  }

  /* ------------------------------------------------------------ first and last slide */

  .abertura {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    background: var(--violeta);
    --lado: calc(560 * var(--u));
  }

  .ultimo {
    --lado: calc(640 * var(--u));
  }

  .chamada {
    flex: 1 1 0;
    min-height: 0;
    margin: calc(28 * var(--u)) calc(40 * var(--u)) 0;
    overflow: hidden;
  }

  .chamada p {
    max-width: calc(640 * var(--u));
    font-size: calc(92 * var(--u));
    line-height: 0.82;
    /* Room for the accents above the first line. */
    padding-top: 0.16em;
  }

  .baixo {
    display: flex;
    flex: none;
    height: calc(var(--lado) * 0.5625);
  }

  .pequeno {
    flex: none;
    width: var(--lado);
  }

  .raia {
    position: relative;
    flex: 1 1 0;
    min-height: 0;
  }

  .convite {
    display: flex;
    flex: none;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    width: calc(560 * var(--u));
    background: var(--leitura-fundo);
    color: var(--leitura-texto);
    text-align: center;
  }

  .qr-grande {
    width: calc(560 * var(--u));
  }

  .endereco {
    width: 100%;
    padding: 0 calc(16 * var(--u));
  }

  .endereco p {
    font-size: calc(50 * var(--u));
    line-height: 1.1;
    text-transform: none;
    white-space: nowrap;
  }

  .sem-conta {
    margin: calc(8 * var(--u)) 0 calc(24 * var(--u));
    font-size: calc(24 * var(--u));
    font-weight: 700;
  }

  /* The notices under the invitation take the room of its bottom margin. */
  .sem-conta:not(:last-child) {
    margin-bottom: 0;
  }

  /* ------------------------------------------------------------ any other slide */

  .comum {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
  }

  .area {
    flex: 1 1 0;
    min-height: 0;
  }

  .faixa {
    display: flex;
    flex: none;
    height: calc(100 * var(--u));
  }

  .rotulo {
    display: flex;
    flex: none;
    align-items: center;
    width: calc(230 * var(--u));
    padding: 0 calc(28 * var(--u));
    background: var(--violeta);
    font-size: calc(24 * var(--u));
    font-weight: 700;
    line-height: 1.1;
  }

  .faixa :global(.placar) {
    flex: 1 1 0;
    height: 100%;
  }

  .faixa :global(.placar p) {
    flex-wrap: nowrap;
    gap: calc(14 * var(--u));
    min-height: 0;
    padding: 0 calc(28 * var(--u));
    font-size: calc(24 * var(--u));
  }

  .faixa :global(.placar svg) {
    width: calc(52 * var(--u));
    height: calc(52 * var(--u));
  }

  .faixa :global(.placar .numero) {
    font-size: calc(104 * var(--u));
    line-height: 0.8;
  }

  .coluna {
    display: flex;
    flex: none;
    flex-direction: column;
    width: calc(178 * var(--u));
  }

  .qr-pequeno {
    flex: none;
    background: var(--papel);
  }

  .total {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    height: calc(100 * var(--u));
    font-size: calc(22 * var(--u));
    font-weight: 700;
  }

  /* ------------------------------------------------------------ dark room */

  /* On ink the white of the QR is a card: it needs air around it, which paper gave for free. */
  :global([data-theme='escura']) .qr-grande {
    width: calc(524 * var(--u));
    margin-bottom: calc(14 * var(--u));
  }

  :global([data-theme='escura']) .qr-ampliado {
    width: min(82cqh, 90cqw);
    margin-bottom: calc(14 * var(--u));
  }

  /* ------------------------------------------------------------ shared */

  .contador {
    position: absolute;
    bottom: calc(8 * var(--u));
    left: 0;
    width: 100%;
    text-align: center;
    font-size: calc(24 * var(--u));
    font-weight: 700;
  }

  .aviso {
    flex: none;
    padding: calc(4 * var(--u)) calc(8 * var(--u));
    background: var(--leitura-leve);
    color: var(--leitura-texto);
    text-align: center;
    font-size: calc(18 * var(--u));
    font-weight: 700;
  }

  .ampliado {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: var(--leitura-fundo);
    color: var(--leitura-texto);
  }

  .qr-ampliado {
    width: min(86cqh, 90cqw);
  }

  .ampliado .endereco p {
    font-size: calc(64 * var(--u));
    text-align: center;
  }
</style>
