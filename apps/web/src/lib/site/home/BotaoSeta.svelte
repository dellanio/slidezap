<!--
  The two ways in, drawn like a poster: a block of colour with an arrow block at its end, which
  slides over the whole button when it is pointed at, or for as long as it is `aceso`. `brilha`
  sends a stripe of light across it twice: in under five seconds, so it needs no pause button.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icone from '#lib/ui/Icone.svelte';

  interface Props {
    variante?: 'criar' | 'entrar';
    /** With `href` the button is a link; without it, it sends the form it is in. */
    href?: string;
    brilha?: boolean;
    aceso?: boolean;
    children: Snippet;
  }

  let { variante = 'criar', href, brilha = false, aceso = false, children }: Props = $props();

  const classes = $derived(['botao', 'titulo', variante, brilha && 'brilha', aceso && 'aceso']);
</script>

{#snippet inside()}
  <span class="rotulo">{@render children()}</span>
  <span class="seta"><Icone nome="seta-direita" tamanho="30px" /></span>
{/snippet}

{#if href !== undefined}
  <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the caller resolves the path -->
  <a class={classes} {href}>{@render inside()}</a>
{:else}
  <button class={classes} type="submit">{@render inside()}</button>
{/if}

<style>
  .botao {
    --lado: 52px;
    position: relative;
    isolation: isolate;
    display: inline-flex;
    align-items: stretch;
    justify-content: space-between;
    min-height: 60px;
    padding: 0;
    border: 0;
    /* It ends under the arrow block, so that no hairline of it shows around the block. */
    background: linear-gradient(var(--corpo), var(--corpo)) no-repeat 0 0 /
      calc(100% - var(--lado) + 2px) 100%;
    color: var(--letra);
    font-size: 30px;
    line-height: 1;
    text-align: left;
    text-decoration: none;
    transition: color 160ms linear;
  }

  .criar {
    --lado: 68px;
    --corpo: var(--azul);
    --letra: var(--tinta);
    --bloco: var(--tinta);
    --letra-acesa: var(--papel);
    min-height: 68px;
    font-size: 38px;
  }

  .entrar {
    --corpo: var(--tinta);
    --letra: var(--papel);
    --bloco: var(--azul);
    --letra-acesa: var(--tinta);
    flex: 1 0 auto;
    font-size: 28px;
  }

  .entrar .rotulo {
    padding-inline: 14px;
  }

  .rotulo {
    align-self: center;
    padding: 8px 18px;
  }

  .seta {
    display: grid;
    flex: none;
    place-items: center;
    width: var(--lado);
    color: var(--corpo);
  }

  /* The arrow block, and over it the stripe of light: both behind the words. */
  .botao::before,
  .botao::after {
    position: absolute;
    z-index: -1;
    inset: 0;
    content: '';
  }

  .botao::before {
    background: var(--bloco);
    clip-path: inset(0 0 0 calc(100% - var(--lado)));
    transition: clip-path 160ms linear;
  }

  /* The light block under the dark one would show as a hairline where the sizes are fractions. */
  .criar::before {
    inset-block: -0.5px;
  }

  .botao::after {
    background: var(--papel);
    clip-path: polygon(-26% 0, -8% 0, -18% 100%, -36% 100%);
  }

  .aceso {
    color: var(--letra-acesa);
  }

  .aceso::before {
    clip-path: inset(0);
  }

  @media (hover: hover) {
    .botao:hover {
      color: var(--letra-acesa);
    }

    .botao:hover::before {
      clip-path: inset(0);
    }
  }

  .brilha::after {
    animation: brilhar 2s linear 800ms 2;
  }

  .brilha .seta {
    animation: apontar 2s linear 800ms 2;
  }

  .aceso::after {
    animation: atravessar 420ms linear 160ms;
  }

  .aceso .seta {
    animation: avancar 200ms linear 420ms;
  }

  /* Off the screen it waits, to shine when somebody is there to see. */
  :global([data-espera]) .botao::after,
  :global([data-espera]) .seta {
    animation: none;
  }

  /* The press answers at once, before the network does. */
  .botao:active {
    translate: 0 3px;
  }

  /* In one line on the phones of today. */
  @media (max-width: 760px) {
    .criar {
      font-size: clamp(28px, 8.4vw, 38px);
    }
  }

  @keyframes brilhar {
    30%,
    100% {
      clip-path: polygon(118% 0, 136% 0, 126% 100%, 108% 100%);
    }
  }

  @keyframes atravessar {
    to {
      clip-path: polygon(118% 0, 136% 0, 126% 100%, 108% 100%);
    }
  }

  @keyframes apontar {
    25%,
    45% {
      transform: none;
    }
    35% {
      transform: translateX(8px);
    }
  }

  @keyframes avancar {
    50% {
      transform: translateX(8px);
    }
  }
</style>
