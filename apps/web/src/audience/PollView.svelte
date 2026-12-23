<script lang="ts">
  import type { PublicSlide, PublicState, VoteChoice } from '@slidezap/protocol';
  import { audience } from '#lib/i18n/audience/index.ts';
  import { common } from '#lib/i18n/common/index.ts';
  import type { PushedImages } from '#lib/rt/types.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import Slide from '#lib/ui/Slide.svelte';
  import { slideImage } from './view.ts';

  interface Props {
    room: PublicState;
    slide: PublicSlide;
    pushed?: PushedImages | null | undefined;
    /** This device's vote in the open poll. */
    choice: VoteChoice | null;
    disabled: boolean;
    onvote: (choice: VoteChoice) => void;
  }

  let { room, slide, pushed, choice, disabled, onvote }: Props = $props();

  const t = $derived(audience());
  const c = $derived(common());
  const sides = $derived([
    { id: 'up', icon: 'polegar-cima', label: c.agree, count: room.poll?.up ?? 0 },
    { id: 'down', icon: 'polegar-baixo', label: c.disagree, count: room.poll?.down ?? 0 },
  ] as const);
</script>

<div class="votacao">
  <div class="topo-slide">
    <Slide
      numero={slide.n}
      titulo={slide.title}
      largura={slide.w}
      altura={slide.h}
      src={slideImage(room, slide, pushed)}
      preto={room.blackout ? t.blackout : null}
    />
  </div>
  <h1><span>{t.pollOpen}</span> {t.question}</h1>
  {#each sides as side (side.id)}
    <button
      type="button"
      class={side.id}
      aria-pressed={choice === side.id}
      {disabled}
      onclick={() => onvote(side.id)}
    >
      <Icone nome={side.icon} tamanho="44px" />
      <span class="titulo">{side.label}</span>
      <span class={['numero', 'titulo', side.count > 99 && 'longo']}>{side.count}</span>
    </button>
  {/each}
  <p role="status">
    {#if choice}
      <Icone nome="check" />
      {t.voteSent}
    {:else}
      {t.voteHint}
    {/if}
  </p>
</div>

<style>
  .votacao {
    display: flex;
    flex: 1;
    flex-direction: column;
    animation: chegar 180ms linear;
  }

  /* An open poll comes up from the hand that is going to vote. */
  @keyframes chegar {
    from {
      translate: 0 40px;
    }
  }

  .topo-slide {
    padding: 0 70px 14px;
    background: var(--tinta);
  }

  h1 {
    padding: 14px 16px 10px;
    background: var(--violeta);
    color: var(--papel);
    font-size: clamp(48px, 16vw, 62px);
    line-height: 0.86;
  }

  h1 span {
    display: block;
    margin-bottom: 4px;
    font: 700 17px/1.2 var(--fonte-texto);
    text-transform: none;
    letter-spacing: 0;
  }

  button {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-content: center;
    align-items: center;
    gap: 4px 14px;
    min-height: 108px;
    padding: 12px 18px;
    border: 0;
    /* 48 px at 390 wide, and small enough below that for label and number to share the line. */
    font-size: clamp(36px, calc(20vw - 30px), 48px);
    line-height: 1;
    text-align: left;
  }

  button :global(svg) {
    width: clamp(36px, 11.3vw, 44px);
    height: clamp(36px, 11.3vw, 44px);
  }

  .up {
    background: var(--azul);
    color: var(--tinta);
  }

  .down {
    background: var(--indigo);
    color: var(--papel);
  }

  /* The frame of the chosen side: white, then the colour of the block again. */
  .up[aria-pressed='true'] {
    box-shadow:
      inset 0 0 0 8px var(--papel),
      inset 0 0 0 11px var(--azul);
  }

  .down[aria-pressed='true'] {
    box-shadow:
      inset 0 0 0 8px var(--papel),
      inset 0 0 0 11px var(--indigo);
  }

  button:focus-visible {
    outline: 4px solid var(--tinta);
    outline-offset: -19px;
  }

  .down:focus-visible {
    outline-color: var(--papel);
  }

  button:disabled {
    background: var(--lilas);
    color: var(--apoio);
  }

  .numero {
    margin-left: auto;
    font-size: clamp(80px, calc(64vw - 137px), 112px);
    line-height: 0.8;
  }

  .numero.longo {
    font-size: clamp(56px, 17vw, 72px);
  }

  p {
    display: flex;
    gap: 10px;
    padding: 14px 16px 18px;
    font-size: 17px;
    font-weight: 700;
  }

  @media (max-height: 700px) and (max-width: 759px) {
    .topo-slide {
      padding: 0 100px 10px;
    }
  }

  @media (min-width: 760px) {
    .votacao {
      width: 100%;
      max-width: 720px;
      margin: 0 auto;
    }

    .topo-slide {
      padding: 0 160px 14px;
    }
  }
</style>
