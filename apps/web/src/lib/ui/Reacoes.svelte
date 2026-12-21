<script lang="ts">
  import type { ReactionKind } from '@slidezap/protocol';
  import { common } from '#lib/i18n/common/index.ts';
  import Icone from './Icone.svelte';
  import { REACTION_ICONS } from './reactions.ts';

  interface Props {
    tipos: readonly ReactionKind[];
    disabled?: boolean;
    onreagir?: (tipo: ReactionKind) => void;
  }

  let { tipos, disabled = false, onreagir }: Props = $props();
  const t = $derived(common());
  const uid = $props.id();
</script>

<section class="reacoes" aria-labelledby={uid}>
  <h2 id={uid}>{t.react}</h2>
  <div class={[tipos.length > 3 && 'compacta']}>
    {#each tipos as tipo (tipo)}
      <button type="button" {disabled} onclick={() => onreagir?.(tipo)}>
        <Icone nome={REACTION_ICONS[tipo]} tamanho="38px" />
        {t.reactions[tipo]}
      </button>
    {/each}
  </div>
</section>

<style>
  h2 {
    padding: 0 var(--margem) 8px;
    font-size: 30px;
  }

  div {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
  }

  button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 108px;
    padding: 6px;
    border: 0;
    font-weight: 700;
    line-height: 1.2;
  }

  /* Two rows would take too much of a phone at the full height. */
  .compacta button {
    min-height: 76px;
  }

  /* An answer to the touch before anything comes back from the room. */
  button {
    transition: filter 120ms;
  }

  button:active:not(:disabled) {
    filter: brightness(0.75);
    transition: none;
  }

  button:nth-child(3n + 1) {
    background: var(--violeta);
    color: var(--papel);
  }

  button:nth-child(3n + 2) {
    background: var(--azul);
    color: var(--tinta);
  }

  button:nth-child(3n) {
    background: var(--indigo);
    color: var(--papel);
  }

  /* The blocks touch each other, so the ring goes inside to stay visible. */
  button:focus-visible {
    outline-offset: -7px;
    box-shadow: inset 0 0 0 10px var(--papel);
  }

  button:disabled {
    background: var(--lilas);
    color: var(--apoio);
  }
</style>
