<!-- A state of the live screens that is only words: one giant sentence and what to do. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fit } from './fit.ts';

  interface Props {
    titulo: string;
    texto?: string;
    /** Ink instead of violet: the remote is always dark. */
    escura?: boolean;
    children?: Snippet;
  }

  let { titulo, texto, escura = false, children }: Props = $props();
</script>

<main class={['mensagem', { escura }]}>
  <div class="caixa" {@attach fit}>
    <h1>{titulo}</h1>
  </div>
  {#if texto}<p>{texto}</p>{/if}
  {@render children?.()}
</main>

<style>
  .mensagem {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;
    gap: 3vmin;
    padding: max(16px, 6vmin);
    overflow: auto;
    background: var(--violeta);
    color: var(--papel);
    --botao-fundo: var(--azul);
    --botao-texto: var(--tinta);
  }

  .escura {
    background: var(--tinta);
  }

  .caixa {
    width: 100%;
  }

  h1 {
    max-width: 14ch;
    font-size: clamp(42px, 13vmin, 190px);
  }

  p {
    max-width: 34ch;
    font-size: clamp(18px, 3.6vmin, 44px);
    font-weight: 700;
  }
</style>
