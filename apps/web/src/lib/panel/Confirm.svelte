<!-- A question before something that cannot be undone. -->
<script lang="ts">
  import { panel } from '#lib/i18n/panel/index.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Dialogo from '#lib/ui/Dialogo.svelte';

  interface Props {
    titulo: string;
    texto: string;
    acao: string;
    aberto?: boolean;
    ocupado?: boolean;
    erro?: string | null;
    onconfirm: () => void;
  }

  let {
    titulo,
    texto,
    acao,
    aberto = $bindable(false),
    ocupado = false,
    erro = null,
    onconfirm,
  }: Props = $props();
</script>

<Dialogo {titulo} bind:aberto>
  <p>{texto}</p>
  {#if erro}
    <div class="erro"><Aviso tipo="erro">{erro}</Aviso></div>
  {/if}
  {#snippet acoes()}
    <Botao disabled={ocupado} onclick={onconfirm}>{ocupado ? panel().loading : acao}</Botao>
  {/snippet}
</Dialogo>

<style>
  p {
    overflow-wrap: anywhere;
  }

  .erro {
    margin-top: 16px;
  }
</style>
