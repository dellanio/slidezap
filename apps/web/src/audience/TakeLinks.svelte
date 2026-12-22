<!-- Taking all the links away: the share menu of the phone and the clipboard. -->
<script lang="ts">
  import type { PublicLink } from '@slidezap/protocol';
  import { audience } from '#lib/i18n/audience/index.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import { copyText, selectAll } from './copy.ts';
  import { linksAsText } from './view.ts';

  interface Props {
    links: readonly PublicLink[];
    /** The title of the talk, for the share menu. */
    title: string;
    /** The two large blocks at the foot of the links page. */
    big?: boolean;
  }

  let { links, title, big = false }: Props = $props();
  const t = $derived(audience());

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  let result = $state<'done' | 'failed' | null>(null);

  async function copyAll(): Promise<void> {
    result = null;
    result = (await copyText(linksAsText(links))) ? 'done' : 'failed';
  }

  async function share(): Promise<void> {
    try {
      // The address of this page, which shows the links for days after the talk.
      await navigator.share({ title, url: location.href });
    } catch {
      // Closing the share sheet rejects too; there is nothing to report.
    }
  }
</script>

<div class={['levar', { grande: big }]}>
  <p class="resposta" role="status">
    {#if result}
      {result === 'done' ? t.copied : t.copyFailed}
    {/if}
  </p>
  {#if result === 'failed'}
    <textarea
      readonly
      rows="4"
      aria-label={t.copyByHand}
      value={linksAsText(links)}
      {@attach selectAll}></textarea>
  {/if}
  <div class="botoes">
    {#if canShare}
      <button type="button" class="compartilhar" onclick={share}>
        {#if !big}<Icone nome="compartilhar" />{/if}
        {t.share}
      </button>
    {/if}
    <button type="button" class="copiar" onclick={copyAll}>
      {#if !big}<Icone nome="copiar" />{/if}
      {t.copyAll}
    </button>
  </div>
</div>

<style>
  .resposta:not(:empty) {
    padding: 8px 16px;
    font-weight: 700;
  }

  textarea {
    display: block;
    width: 100%;
    padding: 8px 16px;
    border: 0;
    background: var(--lilas);
    color: var(--tinta);
    resize: vertical;
  }

  .botoes {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
  }

  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: var(--toque);
    padding: 6px;
    border: 0;
    font-weight: 700;
    line-height: 1.2;
  }

  .grande button {
    min-height: 72px;
  }

  button:focus-visible {
    outline-offset: -7px;
  }

  .compartilhar {
    background: var(--azul);
    color: var(--tinta);
  }

  .copiar {
    background: var(--botao-secundario-fundo);
    color: var(--papel);
  }

  .grande .copiar {
    background: var(--tinta);
  }
</style>
