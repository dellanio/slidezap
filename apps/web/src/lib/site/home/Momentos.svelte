<!-- Four posters: what happens in any talk, and what happens instead. -->
<script lang="ts">
  import { site } from '#lib/i18n/site/index.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import type { IconName } from '#lib/ui/icons.ts';
  import Placar from '#lib/ui/Placar.svelte';
  import { COUNTING, countVotes, entrada } from './entrada.ts';

  const t = $derived(site());
  const m = $derived(t.moments);

  let count = $state(COUNTING.length - 1);
  const votes = $derived(COUNTING[count] ?? COUNTING[0]);
  let stop = () => {};
  $effect(() => () => stop());

  /** Reactions on each slide of the made-up talk, as parts of the most there was. */
  const SLIDES = [0.2, 0.34, 0.28, 0.62, 1, 0.55, 0.4, 0.74];
  const BEST = SLIDES.indexOf(1);
  const FLYING: readonly [IconName, number, number][] = [
    ['palma', 12, 0],
    ['coracao', 33, 0.18],
    ['lampada', 56, 0.06],
    ['palma', 74, 0.3],
    ['coracao', 90, 0.12],
  ];
  /** Letter and shape of each answer, as in the quiz. */
  const ANSWERS = [
    { letter: 'A', shape: 'M12 3 22 21H2z' },
    { letter: 'B', shape: 'M12 1 23 12 12 23 1 12z' },
    { letter: 'C', shape: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z' },
    { letter: 'D', shape: 'M3 3h18v18H3z' },
  ];
</script>

{#snippet words(moment: typeof m.poll)}
  <div class="texto">
    <p class="antes">{moment.before}</p>
    <h3 class="titulo">{moment.title}</h3>
    <p>{moment.text}</p>
  </div>
{/snippet}

<section aria-labelledby="momentos">
  <h2 id="momentos">{m.title}</h2>
  <ul>
    <li
      class="votar"
      {@attach entrada(
        () => (stop = countVotes((index) => (count = index))),
        () => (count = 0),
      )}
    >
      {@render words(m.poll)}
      <div class="figura" aria-hidden="true">
        <Placar concordo={votes[0]} discordo={votes[1]} />
      </div>
    </li>

    <li class="levar" {@attach entrada()}>
      {@render words(m.link)}
      <div class="figura elos" aria-hidden="true">
        {#each [t.example.link, t.example.otherLink] as label, index (label)}
          <p style:--ordem={index}>
            <span><b>{label}</b><br />exemplo.org</span>
            <Icone nome="seta-externa" tamanho="32px" />
          </p>
        {/each}
      </div>
    </li>

    <li class="reagir" {@attach entrada()}>
      {@render words(m.reactions)}
      <div class="figura barras" aria-hidden="true">
        {#each FLYING as [icon, x, delay] (x)}
          <span class={['voa', icon]} style:left="{x}%" style:--quando="{delay}s">
            <Icone nome={icon} tamanho="100%" />
          </span>
        {/each}
        {#each SLIDES as height, index (index)}
          <span
            class={['barra', index === BEST && 'maior']}
            style:height="{height * 100}%"
            style:--ordem={index}
          ></span>
        {/each}
      </div>
    </li>

    <li class="jogar" {@attach entrada()}>
      {@render words(m.quiz)}
      <div class="figura respostas persiana" aria-hidden="true">
        {#each ANSWERS as answer, index (answer.letter)}
          <p class={answer.letter}>
            <svg viewBox="0 0 24 24" width="28" height="28"><path d={answer.shape} /></svg>
            <b class="titulo">{answer.letter}</b>
            <span>{t.example.quiz[index]}</span>
          </p>
        {/each}
      </div>
    </li>
  </ul>
</section>

<style>
  h2 {
    padding: 0 var(--margem) 24px;
    color: var(--destaque);
    font-size: clamp(44px, 6vw, 72px);
  }

  ul {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  li {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 28px;
    color: var(--papel);
  }

  .texto {
    padding: 30px var(--margem) 0;
  }

  .texto p {
    max-width: 34em;
  }

  .texto .antes {
    max-width: 24em;
    font-size: 22px;
    font-weight: 700;
    line-height: 1.25;
  }

  h3 {
    margin: 14px 0 12px;
    font-size: clamp(48px, 5.4vw, 84px);
    line-height: 0.86;
    text-wrap: balance;
  }

  .figura {
    height: 176px;
  }

  .votar {
    background: var(--violeta);
  }

  .votar .figura {
    display: grid;
    height: auto;
  }

  .votar .figura :global(p) {
    min-height: 176px;
  }

  .levar {
    background: var(--azul);
    color: var(--tinta);
  }

  .reagir {
    background: var(--tinta);
  }

  .jogar {
    background: var(--lilas);
    color: var(--tinta);
  }

  /* ---------------------------------------------------------------- links */
  .elos {
    display: grid;
    gap: 8px;
    align-content: end;
    padding-left: var(--margem);
    overflow: hidden;
  }

  .elos p {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 14px var(--margem) 14px 20px;
    background: var(--papel);
    line-height: 1.25;
    clip-path: inset(0);
    transition: clip-path 200ms linear calc(200ms + var(--ordem) * 260ms);
  }

  .elos b {
    font-size: 21px;
  }

  .elos :global(svg) {
    color: var(--violeta);
  }

  /* Opens in its place, like a blind, so that nothing waits outside of the window. */
  li:global([data-espera]) .elos p {
    clip-path: inset(0 0 0 100%);
    transition: none;
  }

  /* ---------------------------------------------------------------- reactions by slide */
  .barras {
    position: relative;
    display: flex;
    align-items: flex-end;
    gap: 8px;
    padding: 0 var(--margem);
  }

  .barra {
    flex: 1;
    background: var(--tinta-3);
    transform-origin: bottom;
    transition: transform 200ms linear calc(var(--ordem) * 70ms);
  }

  .maior {
    background: var(--azul);
  }

  li:global([data-espera]) .barra {
    transform: scaleY(0);
    transition: none;
  }

  .voa {
    position: absolute;
    bottom: 100px;
    width: 40px;
    height: 40px;
    margin-left: -20px;
    opacity: 0;
  }

  .voa.coracao {
    color: var(--rosa);
  }

  .voa.lampada {
    color: var(--papel);
  }

  li:global([data-visto]) .voa {
    animation: voar 2.4s linear calc(0.5s + var(--quando)) 2;
  }

  @keyframes voar {
    0% {
      opacity: 0;
      transform: translateY(60px);
    }
    12%,
    60% {
      opacity: 1;
    }
    100% {
      opacity: 0;
      transform: translateY(-58px);
    }
  }

  /* ---------------------------------------------------------------- quiz */
  .respostas {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .respostas p {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 8px 20px 8px var(--margem);
    font-size: 20px;
    font-weight: 700;
    line-height: 1.15;
  }

  .respostas p:nth-child(even) {
    padding-left: 20px;
  }

  .respostas svg {
    flex: none;
    fill: currentColor;
  }

  .respostas .titulo {
    flex: none;
    font-size: 44px;
    line-height: 1;
  }

  .A {
    background: var(--azul);
  }

  .B {
    background: var(--violeta);
    color: var(--papel);
  }

  .C {
    background: var(--papel);
  }

  .D {
    background: var(--indigo);
    color: var(--papel);
  }

  @media (max-width: 1000px) {
    .respostas p,
    .respostas p:nth-child(even) {
      gap: 8px;
      padding-inline: 12px;
      font-size: 17px;
    }
  }

  @media (max-width: 760px) {
    ul {
      grid-template-columns: minmax(0, 1fr);
    }

    .votar .figura :global(p) {
      min-height: 128px;
    }
  }
</style>
