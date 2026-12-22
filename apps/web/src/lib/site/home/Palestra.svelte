<!-- What the audience sees during the talk, in small. The poll slides over it while it is open. -->
<script lang="ts">
  import { audience } from '#lib/i18n/audience/index.ts';
  import { common } from '#lib/i18n/common/index.ts';
  import { site } from '#lib/i18n/site/index.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import DoisSlides from './DoisSlides.svelte';
  import { COUNTING } from './entrada.ts';

  interface Props {
    /** The talk is on the second slide. */
    segundo: boolean;
    /** The link of the slide got here. */
    chegou: boolean;
    /** Applause was just sent from this phone. */
    palma?: boolean;
    /** The poll is open. */
    votando?: boolean;
    /** Who agrees and who does not. */
    votos?: readonly [number, number];
  }

  const FIRST_SLIDE = 7;

  let { segundo, chegou, palma = false, votando = false, votos = COUNTING[0] }: Props = $props();
  const t = $derived(site());
  const c = $derived(common());
  const a = $derived(audience());
  const slide = $derived(
    segundo
      ? { number: FIRST_SLIDE + 1, title: t.example.next.title }
      : { number: FIRST_SLIDE, title: t.example.title },
  );
</script>

<div class="palestra">
  <div class="topo"><b>{t.example.deck}</b><span>{c.live}</span></div>
  <DoisSlides {segundo} />
  <div class="nome">
    {#key slide.number}
      <div>
        <span>{c.slide(slide.number)}</span>
        <b class="titulo">{slide.title}</b>
      </div>
    {/key}
  </div>
  <div class="corpo">
    <div class={['elo', chegou && 'chegou']}>
      <p class="titulo">{a.slideLinks}</p>
      <div>
        <b>{t.example.link}</b>
        <span>exemplo.org</span>
        <Icone nome="seta-externa" tamanho="1.6em" />
      </div>
    </div>
    <div class="reagir">
      <span class={[palma && 'enviada']}><Icone nome="palma" tamanho="100%" /></span>
      <span><Icone nome="coracao" tamanho="100%" /></span>
      <span><Icone nome="lampada" tamanho="100%" /></span>
      <span><Icone nome="duvida" tamanho="100%" /></span>
    </div>
  </div>
  <div class={['votar', votando && 'aberta']}>
    <p class="titulo">{a.question}</p>
    <div class="sim">
      <Icone nome="polegar-cima" tamanho="2.4em" />
      <b class="titulo">{c.agree}</b>
      {#key votos[0]}<b class="titulo numero">{votos[0]}</b>{/key}
    </div>
    <div class="nao">
      <Icone nome="polegar-baixo" tamanho="2.4em" />
      <b class="titulo">{c.disagree}</b>
      {#key votos[1]}<b class="titulo numero">{votos[1]}</b>{/key}
    </div>
  </div>
</div>

<style>
  .palestra {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    background: var(--tinta);
  }

  .topo {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    height: calc(52 * var(--u));
    padding: 0 calc(16 * var(--u));
  }

  .topo span {
    padding: calc(3 * var(--u)) calc(10 * var(--u));
    background: var(--azul);
    color: var(--tinta);
    font-weight: 700;
  }

  .nome {
    flex: none;
    height: calc(142 * var(--u));
    padding: calc(14 * var(--u)) calc(16 * var(--u));
    background: var(--violeta);
    font-weight: 700;
  }

  .nome .titulo {
    display: block;
    margin-top: calc(4 * var(--u));
    font-size: calc(46 * var(--u));
    line-height: 0.88;
  }

  .corpo {
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
    background: var(--papel);
    color: var(--tinta);
  }

  .elo {
    padding: calc(20 * var(--u)) calc(16 * var(--u)) 0;
    clip-path: inset(0 100% 0 0);
  }

  .elo.chegou {
    clip-path: inset(0);
    transition: clip-path 200ms linear 700ms;
  }

  .elo p {
    font-size: calc(32 * var(--u));
    line-height: 1;
  }

  .elo div {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    padding: calc(12 * var(--u)) 0;
    border-bottom: calc(4 * var(--u)) solid var(--tinta);
  }

  .elo b {
    font-size: calc(21 * var(--u));
  }

  .elo span {
    grid-row: 2;
  }

  .elo :global(svg) {
    grid-area: 1 / 2 / span 2;
    color: var(--violeta);
  }

  .reagir {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: calc(8 * var(--u));
    padding: calc(16 * var(--u)) calc(16 * var(--u)) calc(34 * var(--u));
  }

  .reagir span {
    height: calc(72 * var(--u));
    padding: calc(18 * var(--u));
    background: var(--lilas);
  }

  .reagir .enviada {
    background: var(--azul);
  }

  .votar {
    position: absolute;
    top: calc(271 * var(--u));
    right: 0;
    bottom: 0;
    left: 0;
    display: grid;
    grid-template-rows: auto 1fr 1fr;
    background: var(--violeta);
    translate: 0 100%;
    transition: translate 200ms linear;
  }

  .votar.aberta {
    translate: none;
    transition-delay: 180ms;
  }

  .votar p {
    padding: calc(16 * var(--u));
    font-size: calc(64 * var(--u));
    line-height: 0.86;
  }

  .votar div {
    display: flex;
    align-items: center;
    gap: calc(14 * var(--u));
    padding: 0 calc(18 * var(--u));
  }

  .votar div .titulo {
    font-size: calc(48 * var(--u));
    line-height: 1;
  }

  .sim {
    background: var(--azul);
    color: var(--tinta);
    box-shadow:
      inset 0 0 0 calc(8 * var(--u)) var(--papel),
      inset 0 0 0 calc(11 * var(--u)) var(--azul);
  }

  .votar div .numero {
    margin-left: auto;
    font-size: calc(104 * var(--u));
  }

  .nao {
    background: var(--indigo);
    color: var(--papel);
  }

  /* A new number or name comes from below, as on the real screen. */
  .numero,
  .nome > div {
    animation: chegar 160ms linear;
  }

  @keyframes chegar {
    from {
      opacity: 0;
      translate: 0 40%;
    }
  }
</style>
