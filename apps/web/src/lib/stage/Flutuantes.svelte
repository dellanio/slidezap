<!-- Reactions going up a lane that never overlaps the slide. Only transform and opacity move. -->
<script lang="ts">
  import Icone from '#lib/ui/Icone.svelte';
  import { REACTION_ICONS } from '#lib/ui/reactions.ts';
  import type { Flying } from './flying.ts';

  interface Props {
    itens: readonly Flying[];
    onchegou: (id: number) => void;
  }

  let { itens, onchegou }: Props = $props();
</script>

<div class="raia" aria-hidden="true">
  {#each itens as item (item.id)}
    <span
      class={['reacao', item.kind]}
      style:--x={item.x}
      style:animation-delay="{item.delay}ms"
      onanimationend={() => onchegou(item.id)}
    >
      <Icone nome={REACTION_ICONS[item.kind]} tamanho="100%" />
    </span>
  {/each}
</div>

<style>
  .raia {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    container-type: size;
  }

  .reacao {
    --lado: min(56px, 70cqw);
    position: absolute;
    bottom: 0;
    left: calc(8cqw + var(--x) * (84cqw - var(--lado)));
    width: var(--lado);
    height: var(--lado);
    color: var(--papel);
    will-change: transform;
    animation: subir 3.6s linear backwards;
    opacity: 0;
  }

  .heart {
    color: var(--rosa);
  }

  .idea {
    color: var(--azul);
  }

  .reacao :global(svg) {
    width: 100%;
    height: 100%;
    stroke-width: 2.4;
  }

  @keyframes subir {
    0% {
      transform: translateY(0);
      opacity: 0;
    }
    8% {
      opacity: 1;
    }
    80% {
      opacity: 1;
    }
    100% {
      transform: translateY(-100cqh);
      opacity: 0;
    }
  }
</style>
