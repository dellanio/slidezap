<!--
  The way of the link, on a phone: the speaker sends it to a group on WhatsApp, somebody of the group
  taps it, and the talk is on. The first phone is the speaker's and the second one is of the
  audience: a second block wipes over the first. It draws the app without its logo, in the colours
  and round corners of the app, as the sample slides have colours of their own.
-->
<script lang="ts">
  import { APP_ORIGIN } from '$app/env/public';
  import { common } from '#lib/i18n/common/index.ts';
  import { site } from '#lib/i18n/site/index.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import Illustration from '../Illustration.svelte';
  import { Scenes } from './cenas.svelte.ts';
  import Cenas from './Cenas.svelte';
  import Dono from './Dono.svelte';
  import Palestra from './Palestra.svelte';
  import Telefone from './Telefone.svelte';

  const SCENES = ['send', 'tap', 'watch'] as const;
  const SECONDS = [5.4, 3.6, 7];
  /** On the audience's phone: when the slide changes, and when the applause goes. */
  const SLIDE_AT = 2200;
  const CLAP_AT = 4900;

  const t = $derived(site());
  const address = `${APP_ORIGIN.replace(/^https?:\/\//, '')}/j/K7QM`;

  const scenes = new Scenes(SCENES.length, 0.4);
  const name = $derived(SCENES[scenes.index] ?? 'send');
  // Without motion, the talk is shown at its last moment.
  let second = $state(true);
  let clapped = $state(true);

  $effect(() => {
    if (!scenes.animated) return;
    second = false;
    clapped = false;
    if (name !== 'watch') return;
    const timers = [
      setTimeout(() => (second = true), SLIDE_AT),
      setTimeout(() => (clapped = true), CLAP_AT),
    ];
    return () => timers.forEach(clearTimeout);
  });
</script>

{#snippet mao()}
  <svg class="mao" viewBox="0 0 24 24">
    <path
      d="M22 14a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15M8 2a2 2 0 0 0-2 2v10l4 4h12v-7a2 2 0 0 0-4 0v-1a2 2 0 0 0-4 0V9a2 2 0 0 0-4 0V4a2 2 0 0 0-2-2Z"
      class="pele"
    />
    <path
      d="M22 14a8 8 0 0 1-8 8M18 11v-1a2 2 0 0 0-2-2 2 2 0 0 0-2 2M14 10V9a2 2 0 0 0-2-2 2 2 0 0 0-2 2v1M10 9.5V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v10M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"
    />
  </svg>
{/snippet}

{#snippet resposta(dita: { from: string; text: string }, tom: string, ordem?: string)}
  <div class={['balao', tom, ordem]}>
    <b>{dita.from}</b>
    <p>{dita.text}<span class="hora">9:41</span></p>
  </div>
{/snippet}

{#snippet whatsapp(minha: boolean)}
  <div class="cabeca">
    <Icone nome="seta-esquerda" tamanho="1.2em" />
    <span class="foto titulo">{t.zap.group.charAt(0)}</span>
    <p><b>{t.zap.group}</b><span>{t.zap.members}</span></p>
  </div>
  <div class="papo">
    <p class="dia">{t.zap.today}</p>
    {@render resposta(t.zap.question, 'caio')}
    <div class={['balao', 'recado', minha ? 'minha' : 'marina']}>
      {#if !minha}<b>{t.zap.speaker}</b>{/if}
      <div class="cartao">
        <Illustration lines={t.example.lines} caption={t.example.caption} label={t.example.title} />
        <p><b>{t.example.deck}</b><span>{common().live} · SlideZap</span></p>
        {#if !minha}{@render mao()}{/if}
      </div>
      <p>
        {t.zap.message} <span class="endereco">{address}</span>
        <span class="hora">
          9:41
          {#if minha}<svg viewBox="0 0 18 12"><path d="m1 6.5 4 4 7-9M8 9.5l1 1 7-9" /></svg>{/if}
        </span>
      </p>
    </div>
    {@render resposta(t.zap.replies.first, 'caio', 'primeira')}
    {#if !minha}{@render resposta(t.zap.replies.second, 'bia', 'segunda')}{/if}
  </div>
  <div class="escrever">
    <p class="campo">{t.zap.field}</p>
    <span class="botao">
      <svg viewBox="0 0 24 24">
        <path
          d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"
        />
      </svg>
    </span>
  </div>
  {#if minha}
    <div class="escrever rascunho">
      <p class="campo">{t.zap.message} <span class="endereco">{address}</span></p>
      <span class="botao">
        <svg viewBox="0 0 24 24"><path d="M4 4.5 21 12 4 19.5 6.5 12ZM6.5 12H13" /></svg>
        {@render mao()}
      </span>
    </div>
  {/if}
{/snippet}

<section aria-labelledby="zap">
  <div class="texto">
    <h2 id="zap">{t.zap.title}</h2>
    <p>{t.zap.text}</p>
  </div>
  <div
    class={['conversa', name, scenes.animated && 'anda', !scenes.visible && 'longe']}
    {@attach scenes.watch}
  >
    <div class="cena" role="img" aria-label={t.zap.picture(t.zap.scenes[name])}>
      <div class="painel" aria-hidden="true">
        <div class="celular">
          <div class="dono"><Dono nome={t.demo.speaker} /></div>
          <Telefone>{@render whatsapp(true)}</Telefone>
        </div>
      </div>
      <div class="painel quem-assiste" aria-hidden="true">
        <div class="celular">
          <div class="dono"><Dono nome={t.demo.audience} /></div>
          <Telefone>
            {@render whatsapp(false)}
            <div class="pagina">
              <p class="barra-endereco"><span>{address}</span></p>
              <Palestra segundo={second} chegou={second} palma={clapped} />
              {@render mao()}
            </div>
          </Telefone>
        </div>
      </div>
    </div>
    <Cenas
      cenas={scenes}
      titulo={t.zap.scenes.title}
      nomes={SCENES.map((id) => t.zap.scenes[id])}
      segundos={SECONDS}
    />
  </div>
</section>

<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    background: var(--azul);
    color: var(--tinta);
  }

  .texto {
    align-self: center;
    padding: 48px 32px 48px var(--margem);
  }

  h2 {
    font-size: clamp(76px, 13vw, 210px);
    line-height: 0.8;
  }

  .texto p {
    max-width: 30em;
    margin-top: 24px;
    font-size: 21px;
    line-height: 1.4;
  }

  .conversa {
    display: flex;
    flex-direction: column;
  }

  .cena {
    container-type: inline-size;
    position: relative;
    flex: 1;
  }

  /* ---------------------------------------------------------------- whose phone it is */
  .painel {
    --tela: #008069;
    display: grid;
    place-items: center;
    height: 100%;
    padding: 36px 24px;
    background: var(--indigo);
    color: var(--papel);
  }

  .quem-assiste {
    position: absolute;
    inset: 0;
    background: var(--violeta);
    transition:
      clip-path 240ms linear,
      visibility 0s;
  }

  .send .quem-assiste {
    clip-path: inset(0 0 0 100%);
    visibility: hidden;
    transition:
      clip-path 240ms linear,
      visibility 0s 240ms;
  }

  .watch .quem-assiste {
    --tela: var(--tinta);
  }

  .celular {
    position: relative;
    width: 300px;
  }

  .dono {
    position: absolute;
    top: 20%;
    right: calc(100% + 10px);
    font-size: clamp(20px, 3.4cqw, 40px);
  }

  /* Lying down: from the word it goes down, then right, into the phone. */
  .dono :global(svg) {
    margin-top: 0.6em;
    transform: matrix(0, 1, 1, 0, 0, 0);
  }

  /* Beside the phone there is no room for the word: it goes above it. */
  @container (max-width: 640px) {
    .painel {
      padding: 20px 16px 24px;
    }

    .celular {
      width: min(76cqw, 300px);
    }

    .dono {
      position: static;
      display: grid;
      justify-content: center;
      margin-bottom: 14px;
      font-size: 28px;
    }

    .dono :global(svg) {
      margin-top: 0;
      transform: none;
    }
  }

  /* ---------------------------------------------------------------- the app */
  .cabeca {
    display: flex;
    flex: none;
    align-items: center;
    gap: calc(10 * var(--u));
    height: calc(62 * var(--u));
    padding: 0 calc(14 * var(--u));
    background: #008069;
    color: #fff;
    line-height: 1.15;
  }

  .cabeca b,
  .cabeca p span {
    display: block;
  }

  .cabeca b {
    font-size: calc(20 * var(--u));
  }

  .cabeca p span {
    font-size: calc(15 * var(--u));
  }

  .foto {
    display: grid;
    flex: none;
    place-items: center;
    width: calc(40 * var(--u));
    height: calc(40 * var(--u));
    border-radius: 50%;
    background: #fff;
    color: #008069;
    font-size: calc(27 * var(--u));
    line-height: 1;
  }

  .papo {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: flex-start;
    gap: calc(8 * var(--u));
    min-height: 0;
    padding: calc(10 * var(--u)) calc(14 * var(--u));
    background: #efeae2;
    color: #111b21;
    font-size: calc(19 * var(--u));
  }

  .dia {
    align-self: center;
    padding: calc(3 * var(--u)) calc(12 * var(--u));
    border-radius: calc(8 * var(--u));
    background: #fff;
    font-size: calc(15 * var(--u));
  }

  .balao {
    position: relative;
    max-width: 84%;
    padding: calc(6 * var(--u)) calc(10 * var(--u)) calc(8 * var(--u));
    border-radius: 0 calc(10 * var(--u)) calc(10 * var(--u));
    background: #fff;
  }

  /* The little tail beside the corner. */
  .balao::before {
    position: absolute;
    top: 0;
    right: 100%;
    width: calc(9 * var(--u));
    height: calc(12 * var(--u));
    background: inherit;
    clip-path: polygon(0 0, 100% 0, 100% 100%);
    content: '';
  }

  .balao > b {
    display: block;
    font-size: calc(16 * var(--u));
  }

  .caio > b {
    color: #a3360b;
  }

  .marina > b {
    color: #6a2bb0;
  }

  .bia > b {
    color: #0b5f8a;
  }

  .recado {
    width: 84%;
  }

  .minha {
    align-self: flex-end;
    border-radius: calc(10 * var(--u)) 0 calc(10 * var(--u)) calc(10 * var(--u));
    background: #d9fdd3;
  }

  .minha::before {
    right: auto;
    left: 100%;
    clip-path: polygon(0 0, 100% 0, 0 100%);
  }

  .cartao {
    position: relative;
    margin: calc(2 * var(--u)) calc(-4 * var(--u)) calc(6 * var(--u));
    background: #f1f3f3;
  }

  .minha .cartao {
    background: #c9efc3;
  }

  .cartao p {
    padding: calc(7 * var(--u)) calc(10 * var(--u)) calc(9 * var(--u));
    line-height: 1.2;
  }

  .cartao p span {
    display: block;
    font-size: calc(16 * var(--u));
  }

  .endereco {
    color: #06608f;
    text-decoration: underline;
    overflow-wrap: anywhere;
  }

  .hora {
    float: right;
    margin: calc(5 * var(--u)) 0 0 calc(10 * var(--u));
    color: #54656f;
    font-size: calc(14 * var(--u));
    line-height: 1.3;
  }

  .hora svg {
    display: inline-block;
    width: calc(18 * var(--u));
    fill: none;
    stroke: #0a86c4;
    stroke-width: 1.8;
  }

  .escrever {
    display: flex;
    flex: none;
    align-items: flex-end;
    gap: calc(8 * var(--u));
    padding: calc(6 * var(--u)) calc(10 * var(--u)) calc(26 * var(--u));
    background: #efeae2;
    color: #54656f;
    font-size: calc(19 * var(--u));
  }

  .campo {
    flex: 1;
    padding: calc(12 * var(--u)) calc(18 * var(--u));
    border-radius: calc(24 * var(--u));
    background: #fff;
  }

  .botao {
    position: relative;
    display: grid;
    flex: none;
    place-items: center;
    width: calc(48 * var(--u));
    height: calc(48 * var(--u));
    border-radius: 50%;
    background: #008069;
  }

  .botao > svg:first-child {
    width: 52%;
    fill: none;
    stroke: #fff;
    stroke-width: 2.2;
    stroke-linejoin: round;
  }

  /* What is about to be sent, over the empty field; it is gone once sent. */
  .rascunho {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    color: #111b21;
    visibility: hidden;
  }

  /* ---------------------------------------------------------------- the talk in the browser */
  .pagina {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: var(--tinta);
    transition: translate 200ms linear;
  }

  .tap .pagina {
    visibility: hidden;
    translate: 0 100%;
    transition: none;
  }

  .barra-endereco {
    flex: none;
    padding: 0 calc(16 * var(--u)) calc(4 * var(--u));
  }

  .barra-endereco span {
    display: block;
    padding: calc(7 * var(--u)) calc(16 * var(--u));
    border-radius: calc(20 * var(--u));
    background: var(--tinta-3);
    text-align: center;
  }

  /* ---------------------------------------------------------------- the hand and the order of things */
  .mao {
    position: absolute;
    width: calc(74 * var(--u));
    max-width: none;
    fill: none;
    stroke: var(--tinta);
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0;
  }

  .pele {
    fill: var(--papel);
    stroke: none;
  }

  .cartao .mao {
    top: 42%;
    left: 50%;
  }

  /* Mirrored, so that it stays inside the screen. */
  .botao .mao {
    top: 45%;
    right: 8%;
    scale: -1 1;
  }

  .pagina .mao {
    bottom: calc(10 * var(--u));
    left: calc(36 * var(--u));
  }

  .longe :global(*) {
    animation-play-state: paused !important;
  }

  .anda.send .rascunho {
    animation: mostrar 1.7s 0.5s;
  }

  .anda.send .botao .mao {
    animation: tocar 1.1s linear 1s;
  }

  .anda.send .minha {
    animation: subir 200ms linear 1.9s backwards;
  }

  .anda.send .hora svg {
    animation: entregar 3s backwards;
  }

  .anda.send .primeira {
    animation: subir 200ms linear 3.7s backwards;
  }

  .anda.tap .primeira {
    animation: subir 200ms linear 500ms backwards;
  }

  .anda.tap .segunda {
    animation: subir 200ms linear 1.2s backwards;
  }

  .anda.tap .cartao .mao {
    animation: tocar 1.1s linear 2.2s;
  }

  .anda.tap .marina .cartao {
    animation: apertar 160ms linear 2.95s;
  }

  .anda.watch .pagina .mao {
    animation: tocar 1.1s linear 4.1s;
  }

  @keyframes mostrar {
    from,
    to {
      visibility: visible;
    }
  }

  /* It comes from below, presses and leaves. */
  @keyframes tocar {
    0% {
      opacity: 1;
      transform: translateY(160%);
    }
    45%,
    60% {
      opacity: 1;
      transform: none;
    }
    70% {
      transform: scale(0.84);
    }
    80%,
    100% {
      opacity: 1;
      transform: none;
    }
  }

  @keyframes subir {
    from {
      clip-path: inset(0 0 100%);
      translate: 0 50%;
    }
  }

  /* Grey until the group has read it. */
  @keyframes entregar {
    from,
    99% {
      stroke: #54656f;
    }
  }

  @keyframes apertar {
    from,
    to {
      background: #cfd6d6;
    }
  }

  @media (max-width: 760px) {
    section {
      grid-template-columns: minmax(0, 1fr);
    }

    .texto {
      padding: 32px var(--margem);
    }

    h2 {
      font-size: clamp(76px, 25vw, 150px);
    }
  }
</style>
