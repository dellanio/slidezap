<script lang="ts">
  import { common } from '#lib/i18n/common/index.ts';
  import { formatElapsed, pace } from './cronometro.ts';

  interface Props {
    /** Start of the timer on the server clock, in epoch milliseconds. */
    inicio: number;
    /** Server clock minus device clock, so that the phone's clock does not matter. */
    desvio?: number;
    planejado?: number | null;
    slide?: number;
    total?: number;
  }

  let { inicio, desvio = 0, planejado = null, slide = 1, total = 0 }: Props = $props();
  const t = $derived(common());
  let clock = $state(Date.now());

  $effect(() => {
    const timer = setInterval(() => (clock = Date.now()), 250);
    return () => clearInterval(timer);
  });

  const elapsed = $derived(clock + desvio - inicio);
  const rhythm = $derived(pace(elapsed, planejado, slide, total));
</script>

<div class="cronometro" role="timer" aria-label={t.timer.label}>
  <span class="tempo titulo">{formatElapsed(elapsed)}</span>
  {#if planejado}
    <span>{t.timer.planned(planejado)}</span>
  {/if}
  {#if rhythm}
    <span class="ritmo">
      {rhythm.status === 'onTime' ? t.timer.onTime : t.timer[rhythm.status](rhythm.minutes)}
    </span>
  {/if}
</div>

<style>
  .cronometro {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    font-size: 16px;
  }

  .tempo {
    color: var(--destaque);
    font-size: 54px;
    font-variant-numeric: tabular-nums;
    line-height: 0.85;
  }

  .ritmo {
    font-weight: 700;
  }
</style>
