<!-- A phone drawn around its content, laid out as a 390×844 screen: `--u` is one of its pixels. -->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

<div class="telefone">
  <div class="corpo">
    <span class="botoes"></span>
    <div class="tela">
      <div class="barra titulo"><span>9:41</span></div>
      <div class="conteudo">{@render children()}</div>
      <span class="ilha"></span>
      <span class="gesto"></span>
    </div>
  </div>
</div>

<style>
  .telefone {
    width: 100%;
    container-type: inline-size;
  }

  .corpo {
    --u: calc(100cqw / 426);
    position: relative;
    margin: 0 calc(4 * var(--u));
    padding: calc(10 * var(--u));
    border: calc(4 * var(--u)) solid #8d919c;
    border-radius: calc(68 * var(--u));
    background: #0b0b0e;
  }

  .tela {
    position: relative;
    display: flex;
    flex-direction: column;
    height: calc(844 * var(--u));
    overflow: hidden;
    border-radius: calc(54 * var(--u));
    /* The status bar takes the colour of what is open. */
    background: var(--tela, var(--tinta));
    color: var(--papel);
    font-size: calc(18 * var(--u));
    line-height: 1.25;
  }

  .barra {
    flex: none;
    height: calc(54 * var(--u));
    padding: calc(17 * var(--u)) calc(38 * var(--u)) 0;
    font: 700 calc(18 * var(--u)) / 1.2 var(--fonte-texto);
  }

  .conteudo {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .ilha {
    position: absolute;
    top: calc(12 * var(--u));
    left: 50%;
    width: calc(118 * var(--u));
    height: calc(34 * var(--u));
    border-radius: calc(17 * var(--u));
    background: #000;
    translate: -50% 0;
  }

  .gesto {
    position: absolute;
    bottom: calc(8 * var(--u));
    left: 50%;
    width: calc(134 * var(--u));
    height: calc(5 * var(--u));
    border-radius: calc(3 * var(--u));
    background: var(--gesto, var(--tinta));
    translate: -50% 0;
  }

  /* Volume on one side, power on the other. */
  .botoes::before,
  .botoes::after {
    position: absolute;
    z-index: -1;
    width: calc(6 * var(--u));
    background: #5e626d;
    content: '';
  }

  .botoes::before {
    top: calc(190 * var(--u));
    left: calc(-7 * var(--u));
    height: calc(120 * var(--u));
  }

  .botoes::after {
    top: calc(210 * var(--u));
    right: calc(-7 * var(--u));
    height: calc(100 * var(--u));
  }
</style>
