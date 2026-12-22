<!-- Whose a device is: the word, and a curved arrow that draws itself once towards the device. -->
<script lang="ts">
  interface Props {
    nome: string;
    /** The device is above the word, to its left; otherwise below, to its right. */
    sobe?: boolean;
  }

  let { nome, sobe = false }: Props = $props();
</script>

<p class={['titulo', sobe && 'sobe']}>
  {nome}
  <svg viewBox="0 0 64 48">
    {#if sobe}
      <path pathLength="1" d="M60 36C36 44 16 34 7 14" /><path d="M4 27 6 12 19 19" />
    {:else}
      <path pathLength="1" d="M4 13C28 6 48 14 49 42" /><path d="M39 33 49 44 58 32" />
    {/if}
  </svg>
</p>

<style>
  p {
    display: flex;
    gap: 0.25em;
    line-height: 1;
    white-space: nowrap;
  }

  .sobe {
    flex-direction: row-reverse;
    align-items: flex-end;
  }

  svg {
    flex: none;
    width: 1.5em;
    overflow: visible;
    fill: none;
    stroke: currentColor;
    stroke-width: 5;
  }

  path:first-child {
    stroke-dasharray: 1;
    animation: tracar 420ms linear 600ms backwards;
  }

  path:last-child {
    animation: surgir 80ms linear 1s backwards;
  }

  @keyframes tracar {
    from {
      stroke-dashoffset: 1;
    }
  }

  @keyframes surgir {
    from {
      opacity: 0;
    }
  }
</style>
