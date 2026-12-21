<!-- A tab list moved with the arrow keys, with one stop in the tab order. -->
<script lang="ts" generics="Id extends string">
  interface Props {
    label: string;
    tabs: readonly { id: Id; name: string }[];
    current: Id;
  }

  let { label, tabs, current = $bindable() }: Props = $props();
  let list = $state<HTMLElement>();

  function move(event: KeyboardEvent) {
    const index = tabs.findIndex((tab) => tab.id === current);
    const last = tabs.length - 1;
    const next = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key];
    const tab = next === undefined ? undefined : tabs[next];
    if (!tab) return;
    event.preventDefault();
    current = tab.id;
    list?.querySelector<HTMLElement>(`#aba-${tab.id}`)?.focus();
  }
</script>

<div class="abas" role="tablist" aria-label={label} tabindex="-1" bind:this={list} onkeydown={move}>
  {#each tabs as tab (tab.id)}
    <button
      type="button"
      role="tab"
      id="aba-{tab.id}"
      aria-selected={tab.id === current}
      aria-controls="painel-{tab.id}"
      tabindex={tab.id === current ? 0 : -1}
      onclick={() => (current = tab.id)}
    >
      {tab.name}
    </button>
  {/each}
</div>

<style>
  .abas {
    display: flex;
    flex-wrap: wrap;
    background: var(--tinta);
  }

  button {
    min-height: var(--toque);
    padding: 6px 28px;
    border: 0;
    background: var(--tinta);
    color: var(--papel);
    font-weight: 700;
  }

  button[aria-selected='true'] {
    background: var(--azul);
    color: var(--tinta);
  }

  @media (max-width: 760px) {
    button {
      flex: 1;
      padding-inline: 8px;
    }
  }
</style>
