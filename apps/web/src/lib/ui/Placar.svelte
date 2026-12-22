<script lang="ts">
  import { common } from '#lib/i18n/common/index.ts';
  import Icone from './Icone.svelte';
  import { pollShares } from './placar.ts';

  interface Props {
    concordo: number;
    discordo: number;
  }

  let { concordo, discordo }: Props = $props();
  const t = $derived(common());
  const shares = $derived(pollShares(concordo, discordo));
  const sides = $derived([
    { id: 'sim', icon: 'polegar-cima', label: t.agree, count: concordo, share: shares[0] },
    { id: 'nao', icon: 'polegar-baixo', label: t.disagree, count: discordo, share: shares[1] },
  ] as const);
</script>

<div class="placar" role="group" aria-label={t.pollResult}>
  {#each sides as side (side.id)}
    <p class={side.id} style:flex-grow={side.share}>
      <span class="lado">
        <Icone nome={side.icon} tamanho="40px" />
        <span class="nome">{side.label}</span>
      </span>
      {#key side.count}<span class="numero titulo">{side.count}</span>{/key}
    </p>
  {/each}
</div>

<style>
  .placar {
    display: flex;
    width: 100%;
  }

  p {
    display: flex;
    flex: 1 1 0;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    min-width: min-content;
    min-height: 100px;
    padding: 0 16px;
    font-weight: 700;
    transition: flex-grow 200ms linear;
  }

  .sim {
    background: var(--azul);
    color: var(--tinta);
  }

  .nao {
    background: var(--indigo);
    color: var(--papel);
  }

  /* One over the other: side by side they would be wider than a small share of the votes. */
  .lado {
    display: grid;
    justify-items: center;
    line-height: 1.2;
  }

  .numero {
    font-size: clamp(56px, 9vw, 104px);
    line-height: 0.85;
    animation: chegar 160ms linear;
  }

  /* Each new count comes up from below, so that the back row sees the votes coming in. */
  @keyframes chegar {
    from {
      translate: 0 30%;
    }
  }
</style>
