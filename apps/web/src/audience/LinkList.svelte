<script lang="ts">
  import { linkDomain, type PublicLink } from '@slidezap/protocol';
  import { audience } from '#lib/i18n/audience/index.ts';
  import Icone from '#lib/ui/Icone.svelte';

  interface Props {
    links: readonly PublicLink[];
    onopen: (link: PublicLink) => void;
  }

  let { links, onopen }: Props = $props();
  const t = $derived(audience());
</script>

<ul>
  {#each links as link (link.id)}
    <li>
      <!-- eslint-disable svelte/no-navigation-without-resolve -- an address outside the site -->
      <a href={link.url} target="_blank" rel="noopener noreferrer" onclick={() => onopen(link)}>
        <span class="rotulo">{link.label}</span>
        <span class="dominio">{linkDomain(link.url)}</span>
        <span class="visualmente-oculto">({t.opensInNewTab})</span>
        <Icone nome="seta-externa" tamanho="28px" />
      </a>
      <!-- eslint-enable svelte/no-navigation-without-resolve -->
    </li>
  {/each}
</ul>

<style>
  a {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 12px;
    min-height: 60px;
    padding: 8px 0;
    border-bottom: var(--linha) solid var(--divisor, var(--tinta));
    line-height: 1.2;
    text-decoration: none;
    overflow-wrap: anywhere;
  }

  .rotulo {
    grid-column: 1;
    font-size: 19px;
    font-weight: 700;
  }

  .dominio {
    grid-column: 1;
    font-size: 16px;
  }

  a :global(svg) {
    grid-area: 1 / 2 / span 2;
    color: var(--seta, var(--destaque));
  }
</style>
