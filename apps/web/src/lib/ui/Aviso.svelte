<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icone from './Icone.svelte';

  interface Props {
    tipo?: 'info' | 'sucesso' | 'erro';
    children: Snippet;
  }

  let { tipo = 'info', children }: Props = $props();
</script>

<div class={['aviso', tipo]} role={tipo === 'erro' ? 'alert' : 'status'}>
  <Icone nome={tipo === 'sucesso' ? 'check' : 'alerta'} />
  <div>{@render children()}</div>
</div>

<style>
  .aviso {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 14px var(--margem);
    font-weight: 500;
  }

  .info {
    background: var(--leitura-leve);
    color: var(--leitura-texto);
  }

  .sucesso {
    background: var(--azul);
    color: var(--tinta);
  }

  /* Inverted reading colours, so that it stands out in both themes. */
  .erro {
    background: var(--leitura-texto);
    color: var(--leitura-fundo);
    font-weight: 700;
  }
</style>
