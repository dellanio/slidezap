<!-- What the upload is doing, or why it stopped. -->
<script lang="ts">
  import { ApiError, errorMessage } from '#lib/api/index.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Bloco from '#lib/ui/Bloco.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Progresso from '#lib/ui/Progresso.svelte';
  import type { UploadState } from './upload.ts';

  interface Props {
    state: UploadState;
    fileName: string;
    oncancel: () => void;
    onclose: () => void;
    onretry: () => void;
    onconfirm: () => void;
  }

  let { state: upload, fileName, oncancel, onclose, onretry, onconfirm }: Props = $props();
  const t = $derived(panel().upload);

  const label = $derived.by(() => {
    switch (upload.phase) {
      case 'checking':
        return t.checking;
      case 'reading':
        return (upload.adjusting ? t.adjusting : t.reading)(
          Math.min(upload.done + 1, upload.total),
          upload.total,
        );
      case 'creating':
        return t.creating;
      case 'sending':
        return t.sending(Math.min(upload.done + 1, upload.total), upload.total);
      case 'finishing':
        return t.finishing;
      default:
        return '';
    }
  });
  // For an upload the spent quota is the space for images, which no hour of the day gives back.
  const failureText = $derived.by(() => {
    if (upload.phase !== 'failed') return '';
    const full = upload.error instanceof ApiError && upload.error.code === 'quota_reached';
    return full ? t.storageFull : errorMessage(upload.error);
  });
  const percent = $derived('fraction' in upload ? Math.round(upload.fraction * 100) : null);
  // Spoken once per phase: the counter changes too often to be read out.
  const announced = $derived.by(() => {
    if (upload.phase === 'reading') return t.reading(1, upload.total);
    if (upload.phase === 'sending') return t.sending(1, upload.total);
    return label;
  });
  const title = $derived.by(() => {
    if (upload.phase === 'refused' || upload.phase === 'wrong_pages') return t.refusedTitle;
    if (upload.phase === 'failed') return t.failedTitle;
    if (upload.phase === 'different') return t.differentTitle;
    return t.title;
  });
</script>

<Bloco cor="violeta" elemento="section" class="envio" aria-labelledby="envio-titulo">
  <h2 id="envio-titulo" tabindex="-1">{title}</h2>
  <p class="arquivo">{fileName}</p>

  {#if percent !== null}
    <Progresso rotulo={label} valor={percent} />
    <p class="visualmente-oculto" role="status">{announced}</p>
    <p>{t.keepOpen}</p>
    <div class="acoes">
      <Botao variante="claro" onclick={oncancel}>{panel().cancel}</Botao>
    </div>
  {:else if upload.phase === 'refused'}
    <Aviso tipo="erro">{t.refusal[upload.reason]}</Aviso>
    <div class="acoes"><Botao onclick={onclose}>{t.close}</Botao></div>
  {:else if upload.phase === 'wrong_pages'}
    <Aviso tipo="erro">{t.wrongPages(upload.file, upload.deck)}</Aviso>
    <div class="acoes"><Botao onclick={onclose}>{t.close}</Botao></div>
  {:else if upload.phase === 'different'}
    <p>{t.differentBody}</p>
    <div class="acoes">
      <Botao onclick={onconfirm}>{t.useAnyway}</Botao>
      <Botao variante="claro" onclick={onclose}>{panel().cancel}</Botao>
    </div>
  {:else if upload.phase === 'failed'}
    <Aviso tipo="erro">{failureText}</Aviso>
    <div class="acoes">
      <Botao onclick={onretry}>{panel().retry}</Botao>
      <Botao variante="claro" onclick={onclose}>{t.close}</Botao>
    </div>
  {/if}
</Bloco>

<style>
  :global(.bloco.envio) {
    display: grid;
    gap: 14px;
  }

  /* The bar reads on the violet block. */
  :global(.bloco.envio progress) {
    background: var(--indigo);
  }

  :global(.bloco.envio progress::-webkit-progress-bar) {
    background: var(--indigo);
  }

  h2 {
    font-size: clamp(34px, 5vw, 52px);
  }

  .arquivo {
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .acoes {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
</style>
