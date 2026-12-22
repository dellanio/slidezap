<!--
  The code of a room, one box for each character. What is typed goes to a single real field, which
  lies unseen over the boxes: pasting, the keyboard and screen readers see a common text field.
-->
<script lang="ts">
  import { CODE_LENGTH } from '@slidezap/protocol';

  interface Props {
    rotulo: string;
    valor?: string;
    estado?: 'pronto' | 'errado' | null;
    /** The id of the text that says what is wrong. */
    problema?: string;
  }

  let { rotulo, valor = $bindable(''), estado = null, problema }: Props = $props();

  const uid = $props.id();
  const boxes = Array.from({ length: CODE_LENGTH }, (_, index) => index);
  const typed = $derived([...valor.toUpperCase()]);

  let field: HTMLInputElement;
  /** Where the caret or the selection is, while the field has the focus. */
  let caret = $state<readonly [number, number] | null>(null);

  function follow() {
    caret =
      document.activeElement === field
        ? [field.selectionStart ?? 0, field.selectionEnd ?? 0]
        : null;
  }

  function boxState(index: number) {
    if (!caret) return null;
    const [start, end] = caret;
    if (start !== end) return index >= start && index < end && 'marcada';
    return index === Math.min(start, CODE_LENGTH - 1) && 'vez';
  }
</script>

<svelte:document onselectionchange={follow} />

<div class="codigo">
  <label class="titulo" for={uid}>{rotulo}</label>
  <div class={['campo', estado]}>
    <input
      bind:this={field}
      id={uid}
      value={valor}
      type="text"
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      enterkeyhint="go"
      maxlength={CODE_LENGTH}
      aria-invalid={estado === 'errado' ? 'true' : undefined}
      aria-describedby={problema}
      onfocus={follow}
      onblur={follow}
      oninput={(event) => {
        valor = event.currentTarget.value;
        follow();
      }}
    />
    <div class="casas" aria-hidden="true">
      {#each boxes as index (index)}
        <span class={['casa', 'titulo', boxState(index)]} style:--ordem={index}>
          {#key typed[index]}<b>{typed[index] ?? ''}</b>{/key}
        </span>
      {/each}
    </div>
  </div>
</div>

<style>
  .codigo {
    /* Takes what the button beside it leaves. */
    flex: 1000 1 186px;
  }

  label {
    display: block;
    margin-bottom: 8px;
    font-size: 28px;
    line-height: 1;
  }

  .campo {
    position: relative;
    height: 60px;
    container-type: inline-size;
  }

  /* Each character is as wide as a box, so that a click lands on the box under the pointer. */
  input {
    position: absolute;
    z-index: 1;
    inset: 0;
    width: 100%;
    padding: 0;
    border: 0;
    font-family: monospace;
    font-size: 16px;
    letter-spacing: calc(25cqw - 1ch);
    cursor: text;
    opacity: 0;
  }

  .casas {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    gap: 6px;
    height: 100%;
  }

  input:focus-visible + .casas {
    outline: 3px solid var(--azul);
    outline-offset: 3px;
  }

  .casa {
    position: relative;
    display: grid;
    place-items: center;
    overflow: hidden;
    background: var(--papel);
    color: var(--tinta);
    font-size: 44px;
    line-height: 1;
    /* One box after the other, as when a code is checked. */
    transition: background-color 80ms linear calc(var(--ordem) * 40ms);
  }

  /* The place of a character still to come; in the box of the turn, it blinks like a caret. */
  .casa:has(b:empty)::after {
    position: absolute;
    right: 28%;
    bottom: 12px;
    left: 28%;
    height: 4px;
    background: currentColor;
    content: '';
  }

  .vez::after {
    animation: piscar 1s steps(1) infinite;
  }

  .vez {
    box-shadow: inset 0 0 0 4px var(--violeta);
  }

  .marcada {
    background: var(--lilas-texto);
  }

  /* A character comes from below, as the numbers do on the big screen. */
  b {
    animation: chegar 120ms linear;
  }

  .pronto .casa {
    background: var(--azul);
  }

  .errado .casa {
    background: var(--tinta);
    color: var(--papel);
    transition-delay: 0s;
  }

  .errado .vez {
    box-shadow: inset 0 0 0 4px var(--papel);
  }

  .errado .casas {
    animation: recusar 240ms linear;
  }

  @keyframes chegar {
    from {
      opacity: 0;
      transform: translateY(60%);
    }
  }

  @keyframes piscar {
    50% {
      opacity: 0;
    }
  }

  @keyframes recusar {
    20%,
    60% {
      transform: translateX(-6px);
    }
    40%,
    80% {
      transform: translateX(6px);
    }
  }
</style>
