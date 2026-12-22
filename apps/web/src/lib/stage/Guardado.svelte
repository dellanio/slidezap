<!--
  How much of the talk is already on this computer. It lives in the side column, never over the
  slide; the good news leaves after a while and comes back with the pointer.
-->
<script lang="ts">
  import { screen } from '#lib/i18n/screen/index.ts';
  import type { OfflineStatus } from '#lib/offline/deck.ts';

  /** How long "ready" stays up on its own. */
  const READY_MS = 8000;

  interface Props {
    status: OfflineStatus;
    /** The pointer is hidden: nobody is at the computer. */
    idle: boolean;
    /** On the white invitation instead of the dark column. */
    claro?: boolean;
  }

  let { status, idle, claro = false }: Props = $props();

  const t = $derived(screen());
  const ready = $derived(status.phase === 'ready');
  let fresh = $state(true);

  $effect(() => {
    if (!ready) return;
    fresh = true;
    const timer = setTimeout(() => (fresh = false), READY_MS);
    return () => clearTimeout(timer);
  });
</script>

{#if status.phase === 'saving'}
  <div class={['guardado', { claro }]}>
    <p>{t.saving(status.stored, status.total)}</p>
    <div
      class="trilho"
      role="progressbar"
      aria-label={t.savingLabel}
      aria-valuemin="0"
      aria-valuemax={status.total}
      aria-valuenow={status.stored}
    >
      <div style:width="{status.total ? (status.stored / status.total) * 100 : 0}%"></div>
    </div>
  </div>
{:else if ready}
  {#if fresh || !idle}
    <div class={['guardado', { claro }]}><p role="status">{t.offlineReady}</p></div>
  {/if}
{:else}
  <div class="guardado falha">
    <p role="status">{status.phase === 'noSpace' ? t.noSpace : t.storageBlocked}</p>
  </div>
{/if}

<style>
  .guardado {
    flex: none;
    width: 100%;
    padding: calc(6 * var(--u)) calc(10 * var(--u));
    text-align: center;
    font-size: calc(16 * var(--u));
    font-weight: 700;
    line-height: 1.2;
  }

  .trilho {
    height: calc(6 * var(--u));
    margin-top: calc(4 * var(--u));
    background: var(--tinta-2);
  }

  .trilho div {
    height: 100%;
    background: var(--azul);
  }

  .claro .trilho {
    background: var(--leitura-leve);
  }

  .claro .trilho div {
    background: var(--destaque);
  }

  .falha {
    background: var(--leitura-leve);
    color: var(--leitura-texto);
  }
</style>
