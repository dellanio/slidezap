<!--
  The opening picture: the big screen on a laptop and, a moment later, the same thing on a phone of
  the audience. It walks through three scenes by itself.
-->
<script lang="ts">
  import { APP_ORIGIN } from '$app/env/public';
  import { audience } from '#lib/i18n/audience/index.ts';
  import { common } from '#lib/i18n/common/index.ts';
  import { site } from '#lib/i18n/site/index.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import Qr from '#lib/ui/Qr.svelte';
  import type { IconName } from '#lib/ui/icons.ts';
  import { Scenes } from './cenas.svelte.ts';
  import Cenas from './Cenas.svelte';
  import DoisSlides from './DoisSlides.svelte';
  import Dono from './Dono.svelte';
  import { COUNTING, countVotes } from './entrada.ts';
  import Notebook from './Notebook.svelte';
  import Palestra from './Palestra.svelte';
  import Telefone from './Telefone.svelte';

  const SCENES = ['slide', 'link', 'poll'] as const;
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

  const scenes = new Scenes(SCENES.length);
  let count = $state(COUNTING.length - 1);

  const name = $derived(SCENES[scenes.index] ?? 'slide');
  const second = $derived(scenes.index > 0);
  const votes = $derived(COUNTING[count] ?? COUNTING[0]);

  $effect(() => {
    if (name === 'poll' && scenes.animated) return countVotes((index) => (count = index));
  });
</script>

<div class={['aparelhos', name, !scenes.running && 'parado']} {@attach scenes.watch}>
  <div class="cena" role="img" aria-label={t.demo.picture(t.demo[name])}>
    <div class="notebook" aria-hidden="true">
      <Notebook>
        <div class="telao">
          <div class="palco"><DoisSlides segundo={second} /></div>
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
      <div class="dono apresentador"><Dono nome={t.demo.speaker} /></div>
      <div class="dono plateia"><Dono nome={t.demo.audience} sobe /></div>
    </div>
    <div class="telefone" aria-hidden="true">
      <Telefone>
        <Palestra segundo={second} chegou={second} votando={name === 'poll'} votos={votes} />
      </Telefone>
    </div>
  </div>

  <Cenas
    cenas={scenes}
    titulo={t.demo.title}
    nomes={SCENES.map((id) => t.demo[id])}
    segundos={SCENES.map(() => 4.2)}
  />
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
    font-size: clamp(20px, 5.2cqw, 48px);
  }

  .apresentador {
    right: 14%;
    bottom: calc(100% + 4px);
  }

  .plateia {
    top: calc(100% + 2px);
    left: 11.5%;
  }

  .telefone {
    --atraso: 180ms;
    grid-area: 1 / 1;
    z-index: 1;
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
  .placar b {
    animation: chegar 160ms linear;
  }

  @keyframes chegar {
    from {
      opacity: 0;
      translate: 0 40%;
    }
  }

  /* The bar at the foot of the phone stays visible over the dark block. */
  .poll .telefone {
    --gesto: var(--papel);
  }

  @media (max-width: 760px) {
    .cena {
      grid-template-columns: 37% 1fr;
      padding: 24px 16px;
    }

    .notebook {
      margin-left: -12%;
    }
  }
</style>
