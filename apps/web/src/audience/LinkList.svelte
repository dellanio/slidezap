<script lang="ts">
  import { linkDomain, type PublicLink } from '@slidezap/protocol';
  import { audience } from '#lib/i18n/audience/index.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import { copyText, selectAll } from './copy.ts';

  interface Props {
    links: readonly PublicLink[];
    onopen: (link: PublicLink) => void;
  }

  let { links, onopen }: Props = $props();
  const t = $derived(audience());

  /** How long the button says that it copied. */
  const SAID_MS = 2500;
  let copied = $state<string | null>(null);
  /** The link whose address is shown to be copied by hand. */
  let byHand = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function copy(link: PublicLink): Promise<void> {
    clearTimeout(timer);
    copied = null;
    byHand = null;
    if (!(await copyText(link.url))) {
      byHand = link.id;
      return;
    }
    copied = link.id;
    timer = setTimeout(() => (copied = null), SAID_MS);
  }

  $effect(() => () => clearTimeout(timer));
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
      <button type="button" onclick={() => copy(link)}>
        <Icone nome={copied === link.id ? 'check' : 'copiar'} tamanho="22px" />
        <span>{copied === link.id ? t.copiedOne : t.copy}</span>
        <span class="visualmente-oculto">: {link.label}</span>
      </button>
      {#if byHand === link.id}
        <label class="mao">
          <span>{t.copyByHand}</span>
          <input type="text" readonly value={link.url} {@attach selectAll} />
        </label>
      {/if}
    </li>
  {/each}
</ul>
<p class="visualmente-oculto" role="status">{copied ? t.linkCopied : byHand ? t.copyByHand : ''}</p>

<style>
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: 8px;
    border-bottom: var(--linha) solid var(--divisor, var(--leitura-texto));
  }

  a {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-content: center;
    align-items: center;
    column-gap: 8px;
    min-height: 64px;
    padding: 8px 0;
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

  button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-width: 68px;
    min-height: 56px;
    padding: 4px;
    border: 0;
    background: none;
    font-size: 15px;
    font-weight: 700;
    line-height: 1.2;
  }

  .mao {
    display: flex;
    flex-direction: column;
    grid-column: 1 / -1;
    gap: 4px;
    padding-bottom: 10px;
    font-weight: 700;
  }

  input {
    width: 100%;
    min-height: var(--toque);
    padding: 0 12px;
    border: 0;
    background: var(--lilas);
    color: var(--tinta);
    font-weight: 400;
  }
</style>
