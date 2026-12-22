<!--
  The buttons under a picture that walks through scenes. The line of the current one is the clock:
  when it fills up, the next scene comes. Choosing a scene stops it.
-->
<script lang="ts">
  import { site } from '#lib/i18n/site/index.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import type { Scenes } from './cenas.svelte.ts';

  interface Props {
    cenas: Scenes;
    titulo: string;
    nomes: readonly string[];
    /** How long each scene lasts. */
    segundos: readonly number[];
  }

  let { cenas, titulo, nomes, segundos }: Props = $props();
  const t = $derived(site().demo);
</script>

<div class={['cenas', !cenas.running && 'parado']} role="group" aria-label={titulo}>
  {#each nomes as nome, index (nome)}
    <button type="button" aria-pressed={cenas.index === index} onclick={() => cenas.choose(index)}>
      {nome}
      {#if cenas.index === index && cenas.animated}
        <span
          class="linha"
          style:animation-duration="{segundos[index]}s"
          onanimationend={cenas.next}
        ></span>
      {/if}
    </button>
  {/each}
  {#if cenas.animated}
    <button
      type="button"
      class="pausa"
      aria-label={cenas.playing ? t.pause : t.play}
      onclick={() => (cenas.playing = !cenas.playing)}
    >
      <Icone nome={cenas.playing ? 'pausa' : 'play'} />
    </button>
  {/if}
</div>

<style>
  .cenas {
    display: flex;
    background: var(--tinta);
    color: var(--papel);
  }

  button {
    position: relative;
    flex: 1 1 0;
    min-height: 56px;
    padding: 6px 12px;
    border: 0;
    background: none;
    font-weight: 700;
    line-height: 1.2;
  }

  button:hover {
    background: var(--tinta-3);
  }

  button[aria-pressed='true'] {
    background: var(--violeta);
  }

  button:focus-visible {
    outline-color: var(--papel);
    outline-offset: -7px;
    box-shadow: none;
  }

  .pausa {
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
    animation: encher 4s linear;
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
    button {
      padding-inline: 6px;
      font-size: 16px;
    }
  }
</style>
