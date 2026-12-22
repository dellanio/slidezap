<script lang="ts">
  import { common } from '#lib/i18n/common/index.ts';

  interface Props {
    numero: number;
    titulo: string;
    largura?: number;
    altura?: number;
    /** The 1280 image; `null` while it is withheld. */
    src?: string | null;
    /** The 1920 image, requested only when `grande` is set. */
    srcGrande?: string | null;
    grande?: boolean;
    /** Turns the box black, whatever the image, and says this on it. */
    preto?: string | null;
  }

  let {
    numero,
    titulo,
    largura = 1280,
    altura = 720,
    src = null,
    srcGrande = null,
    grande = false,
    preto = null,
  }: Props = $props();

  const t = $derived(common());
  const url = $derived(grande ? (srcGrande ?? src) : src);
  let failed = $state<string | null>(null);

  // An attachment rather than `onerror`: the latter leaves an inline handler in prerendered
  // HTML, which the content security policy blocks.
  function watchErrors(image: HTMLImageElement) {
    const fail = () => (failed = image.getAttribute('src'));
    image.addEventListener('error', fail);
    if (image.complete && image.naturalWidth === 0) fail();
    return () => image.removeEventListener('error', fail);
  }
</script>

<figure class={['slide', { preto }]} style:aspect-ratio="{largura} / {altura}">
  {#if preto}
    <figcaption>{preto}</figcaption>
  {:else if url && url !== failed}
    <img
      src={url}
      alt="{t.slide(numero)}: {titulo}"
      width={largura}
      height={altura}
      {@attach watchErrors}
    />
  {:else}
    <figcaption>
      <span class="numero">{t.slide(numero)}</span>
      <span class="nome titulo">{titulo}</span>
      <span class="visualmente-oculto">{t.noImage}</span>
    </figcaption>
  {/if}
</figure>

<style>
  .slide {
    width: 100%;
    overflow: hidden;
    background: var(--lilas);
    color: var(--tinta);
    container-type: inline-size;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  figcaption {
    display: flex;
    flex-direction: column;
    justify-content: center;
    height: 100%;
    padding: 6cqi;
    line-height: 1.2;
  }

  /* As on the wall: the one colour outside the palette. */
  .preto {
    background: #000;
    color: var(--papel);
    font-size: clamp(16px, 5cqi, 24px);
    font-weight: 700;
    text-align: center;
  }

  .numero {
    font-size: clamp(12px, 4cqi, 24px);
    font-weight: 700;
  }

  .nome {
    font-size: clamp(16px, 10cqi, 92px);
    line-height: 0.95;
  }
</style>
