<script lang="ts">
  import type { Snippet } from 'svelte';
  import { common } from '#lib/i18n/common/index.ts';
  import Botao from './Botao.svelte';

  interface Props {
    titulo: string;
    aberto?: boolean;
    children: Snippet;
    acoes?: Snippet;
  }

  let { titulo, aberto = $bindable(false), children, acoes }: Props = $props();
  const uid = $props.id();
  let dialog = $state<HTMLDialogElement>();

  $effect(() => {
    if (!dialog) return;
    if (aberto && !dialog.open) dialog.showModal();
    else if (!aberto && dialog.open) dialog.close();
  });
</script>

<dialog bind:this={dialog} aria-labelledby={uid} onclose={() => (aberto = false)}>
  <h2 id={uid}>{titulo}</h2>
  <div class="corpo">{@render children()}</div>
  <div class="acoes">
    {@render acoes?.()}
    <Botao variante="secundario" onclick={() => (aberto = false)}>{common().close}</Botao>
  </div>
</dialog>

<style>
  dialog {
    width: min(560px, calc(100vw - 32px));
    padding: var(--margem);
    border: var(--linha) solid var(--leitura-texto);
    background: var(--leitura-fundo);
    color: var(--leitura-texto);
  }

  dialog::backdrop {
    background: var(--tinta);
    opacity: 0.8;
  }

  .corpo {
    margin: 16px 0 24px;
  }

  .acoes {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 12px;
  }
</style>
