<!--
  The reactions, with an answer on the phone itself: the room sends nothing back to the audience,
  so without it a tap would feel lost.
-->
<script lang="ts">
  import { LIMITS, type ReactionKind } from '@slidezap/protocol';
  import { audience } from '#lib/i18n/audience/index.ts';
  import { common } from '#lib/i18n/common/index.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import Reacoes from '#lib/ui/Reacoes.svelte';
  import { REACTION_ICONS } from '#lib/ui/reactions.ts';
  import { reactionGate } from './gate.ts';

  interface Props {
    kinds: readonly ReactionKind[];
    disabled: boolean;
    onreact: (kind: ReactionKind) => void;
  }

  let { kinds, disabled, onreact }: Props = $props();

  const t = $derived(audience());
  const c = $derived(common());
  const SHOWN_MS = 1200;
  // The same pace at which the room refills the allowance of a phone.
  const accept = reactionGate(LIMITS.reactionRefillMs);
  let last = $state.raw<{ kind: ReactionKind; id: number } | null>(null);
  let sent = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function tap(kind: ReactionKind): void {
    if (!accept(performance.now())) return;
    onreact(kind);
    navigator.vibrate?.(10);
    sent += 1;
    last = { kind, id: sent };
    clearTimeout(timer);
    timer = setTimeout(() => (last = null), SHOWN_MS);
  }

  $effect(() => () => clearTimeout(timer));
</script>

<div class="barra">
  {#if last}
    {#key last.id}
      <p class="enviado" aria-hidden="true">
        <Icone nome={REACTION_ICONS[last.kind]} tamanho="24px" />
        {t.sent}
      </p>
    {/key}
  {/if}
  <Reacoes tipos={kinds} {disabled} onreagir={tap} />
  <p class="visualmente-oculto" role="status">{last ? t.reacted(c.reactions[last.kind]) : ''}</p>
</div>

<style>
  .barra {
    position: relative;
  }

  /* On the line of the heading, so that it covers no button. */
  .enviado {
    position: absolute;
    top: 0;
    right: 16px;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    background: var(--tinta);
    color: var(--papel);
    font-weight: 700;
    pointer-events: none;
    animation: subir 600ms ease-out;
  }

  /* A short phone has no heading to share the line with. */
  @media (max-height: 700px) {
    .enviado {
      top: auto;
      bottom: 100%;
    }
  }

  @keyframes subir {
    from {
      translate: 0 24px;
    }
  }
</style>
