<!-- Taking the slides away as a PDF, which is made here and handed to the phone. -->
<script lang="ts">
  import type { PublicState } from '@slidezap/protocol';
  import { onDestroy, tick } from 'svelte';
  import { audience } from '#lib/i18n/audience/index.ts';
  import { slidesToTake } from './view.ts';

  let { room }: { room: PublicState } = $props();
  const t = $derived(audience());
  const total = $derived(slidesToTake(room).length);

  type Step =
    | { at: 'idle' | 'failed' }
    | { at: 'making'; done: number }
    | { at: 'ready'; file: File; url: string };
  let step = $state.raw<Step>({ at: 'idle' });
  let saving = $state<HTMLAnchorElement>();

  const ready = $derived(step.at === 'ready' ? step : null);
  const canShare = $derived(ready && navigator.canShare?.({ files: [ready.file] }));

  async function make(): Promise<void> {
    step = { at: 'making', done: 0 };
    try {
      const { browserStudio, pdfName, slidesPdf } = await import('./slidesFile.ts');
      const pdf = await slidesPdf(room, (done) => (step = { at: 'making', done }), browserStudio());
      const file = new File([pdf], pdfName(room.title), { type: pdf.type });
      step = { at: 'ready', file, url: URL.createObjectURL(file) };
      await tick();
      // Some phones only save a file from a touch: for them the button stays.
      saving?.focus();
      saving?.click();
    } catch {
      step = { at: 'failed' };
    }
  }

  async function share(file: File): Promise<void> {
    try {
      await navigator.share({ files: [file] });
    } catch {
      // Closing the share sheet rejects too; there is nothing to report.
    }
  }

  onDestroy(() => {
    if (ready) URL.revokeObjectURL(ready.url);
  });
</script>

<div class="levar">
  {#if ready}
    <div class="botoes">
      <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- a file made here -->
      <a bind:this={saving} href={ready.url} download={ready.file.name}>{t.savePdf}</a>
      {#if canShare}
        <button type="button" onclick={() => share(ready.file)}>{t.sharePdf}</button>
      {/if}
    </div>
  {:else}
    <button type="button" disabled={step.at === 'making'} onclick={make}>
      {step.at === 'making' ? t.makingPdf(Math.min(step.done + 1, total), total) : t.takeSlides}
    </button>
  {/if}
  <p role="status">
    {#if ready}{t.pdfReady}{:else if step.at === 'failed'}{t.pdfFailed}{/if}
  </p>
</div>

<style>
  .levar {
    margin-top: 16px;
  }

  .botoes {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    gap: 3px;
  }

  button,
  a {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-height: 72px;
    padding: 6px 16px;
    border: 0;
    background: var(--papel);
    color: var(--tinta);
    font-weight: 700;
    line-height: 1.2;
    text-decoration: none;
  }

  button:disabled {
    background: var(--lilas);
  }

  button:focus-visible,
  a:focus-visible {
    outline-offset: -7px;
  }

  p:not(:empty) {
    padding: 8px 16px 0;
    font-weight: 700;
  }
</style>
