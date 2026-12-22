<!--
  The opening picture: the big screen on a laptop and, a moment later, the same thing on a phone of
  the audience. It walks through three scenes by itself; the buttons below choose one and stop it.
  The progress line of the current button is the clock: when it fills up, the next scene comes.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { APP_ORIGIN } from '$app/env/public';
  import { audience } from '#lib/i18n/audience/index.ts';
  import { common } from '#lib/i18n/common/index.ts';
  import { site } from '#lib/i18n/site/index.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import Qr from '#lib/ui/Qr.svelte';
  import type { IconName } from '#lib/ui/icons.ts';
  import Illustration from '../Illustration.svelte';
  import { COUNTING, countVotes } from './entrada.ts';
  import Notebook from './Notebook.svelte';
  import SlideCalor from './SlideCalor.svelte';
  import Telefone from './Telefone.svelte';

  const SCENES = ['slide', 'link', 'poll'] as const;
  const FIRST_SLIDE = 7;
  /** Icon, place across the lane and delay of each reaction of the loop. */
  const FLYING: readonly [IconName, number, number][] = [
    ['palma', 0.1, 0],
    ['coracao', 0.75, 0.5],
    ['lampada', 0.35, 1.1],
    ['palma', 0.9, 1.6],
    ['coracao', 0.2, 2.2],
    ['palma', 0.6, 2.8],
  ];

  const t = $derived(site());
  const c = $derived(common());
  const a = $derived(audience());

  let scene = $state(0);
  let playing = $state(true);
  let visible = $state(true);
  let animated = $state(false);
  let count = $state(COUNTING.length - 1);
  let root: HTMLElement;

  const name = $derived(SCENES[scene] ?? 'slide');
  const second = $derived(scene > 0);
  const running = $derived(playing && visible);
  const votes = $derived(COUNTING[count] ?? COUNTING[0]);
  const slide = $derived(
    second
      ? { number: FIRST_SLIDE + 1, title: t.example.next.title }
      : { number: FIRST_SLIDE, title: t.example.title },
  );

  onMount(() => {
    animated = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
    });
    observer.observe(root);
    return () => observer.disconnect();
  });

  $effect(() => {
    if (name === 'poll' && animated) return countVotes((index) => (count = index));
  });

  function choose(index: number) {
    scene = index;
    playing = false;
  }
</script>

{#snippet slides()}
  <div class={['slides', second && 'segundo']}>
    <Illustration lines={t.example.lines} caption={t.example.caption} label={t.example.title} />
    <div class="proximo">
      <SlideCalor {...t.example.next} label={t.example.next.title} />
    </div>
  </div>
{/snippet}

<div class={['aparelhos', name, !running && 'parado']} bind:this={root}>
  <div class="cena" role="img" aria-label={t.demo.picture(t.demo[name])}>
    <div class="notebook" aria-hidden="true">
      <Notebook>
        <div class="telao">
          <div class="palco">{@render slides()}</div>
          <div class="coluna">
            <Qr texto={APP_ORIGIN} />
            <div class="raia">
              {#each FLYING as [icon, x, delay], index (delay)}
                <span class={icon} style:--x={x} style:--ordem={index} style:--quando="{delay}s">
                  <Icone nome={icon} tamanho="100%" />
                </span>
              {/each}
            </div>
            <p class="votos">{c.votes(votes[0] + votes[1])}</p>
          </div>
          <div class="placar">
            <p class="aberta">{a.pollOpen}</p>
            <p class="sim" style:flex-grow={votes[0]}>
              <Icone nome="polegar-cima" tamanho="1em" />
              {#key votes[0]}<b class="titulo">{votes[0]}</b>{/key}
            </p>
            <p class="nao" style:flex-grow={votes[1]}>
              <Icone nome="polegar-baixo" tamanho="1em" />
              {#key votes[1]}<b class="titulo">{votes[1]}</b>{/key}
            </p>
          </div>
        </div>
      </Notebook>
      <p class="dono apresentador titulo">
        {t.demo.speaker}
        <svg viewBox="0 0 64 48">
          <path pathLength="1" d="M4 13C28 6 48 14 49 42" /><path d="M39 33 49 44 58 32" />
        </svg>
      </p>
      <p class="dono plateia titulo">
        <svg viewBox="0 0 64 48">
          <path pathLength="1" d="M60 36C36 44 16 34 7 14" /><path d="M4 27 6 12 19 19" />
        </svg>
        {t.demo.audience}
      </p>
    </div>
    <div class="telefone" aria-hidden="true">
      <Telefone>
        <div class="topo"><b>{t.example.deck}</b><span>{c.live}</span></div>
        {@render slides()}
        <div class="nome">
          {#key slide.number}
            <div>
              <span>{c.slide(slide.number)}</span>
              <b class="titulo">{slide.title}</b>
            </div>
          {/key}
        </div>
        <div class="corpo">
          <div class="elo">
            <p class="titulo">{a.slideLinks}</p>
            <div>
              <b>{t.example.link}</b>
              <span>exemplo.org</span>
              <Icone nome="seta-externa" tamanho="1.6em" />
            </div>
          </div>
          <div class="reagir">
            <Icone nome="palma" tamanho="100%" />
            <Icone nome="coracao" tamanho="100%" />
            <Icone nome="lampada" tamanho="100%" />
            <Icone nome="duvida" tamanho="100%" />
          </div>
        </div>
        <div class="votar">
          <p class="titulo">{a.question}</p>
          <div class="sim">
            <Icone nome="polegar-cima" tamanho="2.4em" />
            <b class="titulo">{c.agree}</b>
            {#key votes[0]}<b class="titulo numero">{votes[0]}</b>{/key}
          </div>
          <div class="nao">
            <Icone nome="polegar-baixo" tamanho="2.4em" />
            <b class="titulo">{c.disagree}</b>
            {#key votes[1]}<b class="titulo numero">{votes[1]}</b>{/key}
          </div>
        </div>
      </Telefone>
    </div>
  </div>

  <div class="cenas" role="group" aria-label={t.demo.title}>
    {#each SCENES as id, index (id)}
      <button type="button" aria-pressed={scene === index} onclick={() => choose(index)}>
        {t.demo[id]}
        {#if scene === index && animated}
          <span class="linha" onanimationend={() => (scene = (scene + 1) % SCENES.length)}></span>
        {/if}
      </button>
    {/each}
    {#if animated}
      <button
        type="button"
        class="pausa"
        aria-label={playing ? t.demo.pause : t.demo.play}
        onclick={() => (playing = !playing)}
      >
        <Icone nome={playing ? 'pausa' : 'play'} />
      </button>
    {/if}
  </div>
</div>

<style>
  .aparelhos {
    display: flex;
    flex-direction: column;
    height: 100%;
    background: var(--azul);
    color: var(--tinta);
  }

  .cena {
    container-type: inline-size;
    display: grid;
    flex: 1;
    grid-template-columns: 27% 1fr;
    align-items: center;
    padding: 28px var(--margem) 28px 28px;
  }

  /* The phone stands in front of the left edge of the laptop. */
  .notebook {
    position: relative;
    grid-area: 1 / 2;
    margin-left: -11%;
  }

  /* Whose each device is. The phone is taller than the laptop: the room is above it and below it. */
  .dono {
    position: absolute;
    display: flex;
    gap: 0.25em;
    font-size: clamp(20px, 5.2cqw, 48px);
    line-height: 1;
    white-space: nowrap;
  }

  .apresentador {
    right: 14%;
    bottom: calc(100% + 4px);
  }

  .plateia {
    top: calc(100% + 2px);
    left: 11.5%;
    align-items: flex-end;
  }

  .dono svg {
    width: 1.5em;
    overflow: visible;
    fill: none;
    stroke: currentColor;
    stroke-width: 5;
  }

  /* The line draws itself towards the device; the word is there from the start. */
  .dono path:first-child {
    stroke-dasharray: 1;
    animation: tracar 420ms linear 600ms backwards;
  }

  .dono path:last-child {
    animation: surgir 80ms linear 1s backwards;
  }

  @keyframes tracar {
    from {
      stroke-dashoffset: 1;
    }
  }

  @keyframes surgir {
    from {
      opacity: 0;
    }
  }

  .telefone {
    grid-area: 1 / 1;
    z-index: 1;
  }

  /* ---------------------------------------------------------------- the two slides */
  .slides {
    position: relative;
    flex: none;
  }

  .proximo {
    position: absolute;
    inset: 0;
    clip-path: inset(0 0 0 100%);
    transition: clip-path 200ms linear;
  }

  .segundo .proximo {
    clip-path: inset(0);
  }

  /* The phones follow the big screen. */
  .telefone .proximo {
    transition-delay: 180ms;
  }

  /* ---------------------------------------------------------------- the big screen */
  .telao {
    display: grid;
    grid-template-columns: 1fr calc(178 * var(--u));
    height: 100%;
    color: var(--papel);
    font-size: calc(26 * var(--u));
  }

  .palco {
    align-self: center;
    transition: translate 200ms linear;
  }

  .coluna {
    position: relative;
    display: flex;
    flex-direction: column;
  }

  .raia {
    position: relative;
    flex: 1;
    overflow: hidden;
  }

  .raia span {
    --lado: calc(56 * var(--u));
    position: absolute;
    /* Where each one rests for whoever asked for less motion. */
    bottom: calc((40 + var(--ordem) * 96) * var(--u));
    left: calc(8% + var(--x) * 56%);
    width: var(--lado);
    height: var(--lado);
    animation: subir 3.4s linear var(--quando) infinite backwards;
  }

  .raia .coracao {
    color: var(--rosa);
  }

  .raia .lampada {
    color: var(--azul);
  }

  .parado .raia span {
    animation-play-state: paused;
  }

  @keyframes subir {
    0% {
      bottom: 0;
      opacity: 0;
      transform: none;
    }
    10%,
    75% {
      opacity: 1;
    }
    100% {
      bottom: 0;
      opacity: 0;
      transform: translateY(calc(-560 * var(--u)));
    }
  }

  .votos {
    position: absolute;
    right: 0;
    bottom: calc(30 * var(--u));
    left: 0;
    font-weight: 700;
    text-align: center;
    opacity: 0;
  }

  .placar {
    position: absolute;
    right: calc(178 * var(--u));
    bottom: 0;
    left: 0;
    display: flex;
    height: calc(120 * var(--u));
    font-weight: 700;
    /* A little past the edge, so that no hairline of it shows when the sizes are fractions. */
    translate: 0 104%;
    transition: translate 200ms linear;
  }

  .placar p {
    display: flex;
    flex: 1 1 0;
    align-items: center;
    gap: calc(16 * var(--u));
    min-width: calc(190 * var(--u));
    padding: 0 calc(24 * var(--u));
    font-size: calc(48 * var(--u));
    transition: flex-grow 200ms linear;
  }

  .placar b {
    font-size: calc(100 * var(--u));
    line-height: 1;
  }

  .placar .aberta {
    flex: none;
    background: var(--violeta);
    font-size: calc(26 * var(--u));
  }

  .sim {
    background: var(--azul);
    color: var(--tinta);
  }

  .nao {
    background: var(--indigo);
    color: var(--papel);
  }

  .poll .palco {
    translate: 0 calc(-60 * var(--u));
  }

  .poll .placar {
    translate: none;
  }

  .poll .votos {
    opacity: 1;
  }

  .poll .raia {
    visibility: hidden;
  }

  /* A new number comes from below, as on the real screen. */
  .placar b,
  .votar .numero,
  .nome > div {
    animation: chegar 160ms linear;
  }

  @keyframes chegar {
    from {
      opacity: 0;
      translate: 0 40%;
    }
  }

  /* ---------------------------------------------------------------- the audience */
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

  .link .elo,
  .poll .elo {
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

  .reagir :global(svg) {
    height: calc(72 * var(--u));
    padding: calc(18 * var(--u));
    background: var(--lilas);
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

  /* The bar at the foot of the phone stays visible over the dark block. */
  .poll .telefone {
    --gesto: var(--papel);
  }

  .poll .votar {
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

  .votar .sim {
    box-shadow:
      inset 0 0 0 calc(8 * var(--u)) var(--papel),
      inset 0 0 0 calc(11 * var(--u)) var(--azul);
  }

  .votar div .numero {
    margin-left: auto;
    font-size: calc(104 * var(--u));
  }

  /* ---------------------------------------------------------------- the scenes */
  .cenas {
    display: flex;
    background: var(--tinta);
    color: var(--papel);
  }

  .cenas button {
    position: relative;
    flex: 1 1 0;
    min-height: 56px;
    padding: 6px 12px;
    border: 0;
    background: none;
    font-weight: 700;
    line-height: 1.2;
  }

  .cenas button:hover {
    background: var(--tinta-3);
  }

  .cenas button[aria-pressed='true'] {
    background: var(--violeta);
  }

  .cenas button:focus-visible {
    outline-color: var(--papel);
    outline-offset: -7px;
    box-shadow: none;
  }

  .cenas .pausa {
    flex: 0 0 56px;
    display: grid;
    place-items: center;
  }

  .linha {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    height: 6px;
    background: var(--azul);
    animation: encher 4.2s linear;
    transform-origin: left;
  }

  .parado .linha {
    animation-play-state: paused;
  }

  @keyframes encher {
    from {
      transform: scaleX(0);
    }
  }

  @media (max-width: 760px) {
    .cena {
      grid-template-columns: 37% 1fr;
      padding: 24px 16px;
    }

    .notebook {
      margin-left: -12%;
    }

    .cenas button {
      padding-inline: 6px;
      font-size: 16px;
    }
  }
</style>
