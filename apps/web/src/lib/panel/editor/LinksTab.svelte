<!-- The links found in the PDF and those added by hand, each with its slide. -->
<script lang="ts">
  import { LIMITS, type Deck, type DeckLink } from '@slidezap/protocol';
  import { common } from '#lib/i18n/common/index.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import Chave from '#lib/ui/Chave.svelte';
  import { withoutScheme } from '../format.ts';
  import { bySlide } from '../links.ts';
  import Thumb from '../Thumb.svelte';
  import LinkForm from './LinkForm.svelte';

  interface Props {
    deck: Deck;
    links: DeckLink[];
  }

  let { deck, links = $bindable() }: Props = $props();
  const t = $derived(panel().editor);

  let editing = $state.raw<DeckLink | null>(null);
  let formOpen = $state(false);

  const listed = $derived(bySlide(links));

  export function add() {
    if (links.length >= LIMITS.linksPerDeck) return;
    editing = null;
    formOpen = true;
  }

  function edit(link: DeckLink) {
    editing = link;
    formOpen = true;
  }

  function save(link: DeckLink) {
    const index = links.findIndex((other) => other.id === link.id);
    links = index < 0 ? [...links, link] : links.with(index, link);
  }

  const toggle = (id: string, active: boolean) =>
    (links = links.map((link) => (link.id === id ? { ...link, active } : link)));

  const remove = (id: string) => (links = links.filter((link) => link.id !== id));
</script>

{#if links.length === 0}
  <p class="vazio">{t.empty}</p>
{:else}
  <ul>
    {#each listed as link (link.id)}
      <li class={{ desligado: !link.active }}>
        <div class="mini"><Thumb {deck} slide={link.slide} /></div>
        <p class="numero titulo">{common().slide(link.slide)}</p>
        <div class="rotulo">
          <h2>{link.label}</h2>
          <p>{withoutScheme(link.url)}</p>
        </div>
        <div class="acoes">
          <button type="button" aria-label={t.editNamed(link.label)} onclick={() => edit(link)}>
            {t.editLink}
          </button>
          <button
            type="button"
            aria-label={t.removeNamed(link.label)}
            onclick={() => remove(link.id)}
          >
            {t.removeLink}
          </button>
        </div>
        <div class="chave-link">
          <Chave
            rotulo={t.toggleNamed(link.label)}
            ocultarRotulo
            bind:ligada={() => link.active, (active) => toggle(link.id, active)}
          />
        </div>
      </li>
    {/each}
  </ul>
{/if}

<LinkForm link={editing} slideCount={deck.slideCount} bind:aberto={formOpen} onsave={save} />

<style>
  .vazio {
    padding: var(--margem);
  }

  li {
    display: grid;
    grid-template-columns: 150px 150px minmax(0, 1fr) auto auto;
    grid-template-areas: 'mini numero rotulo acoes chave';
    gap: 8px 24px;
    align-items: center;
    padding-right: var(--margem);
    border-bottom: var(--linha) solid var(--leitura-texto);
  }

  .desligado {
    background: var(--leitura-leve);
  }

  .desligado .mini {
    opacity: 0.55;
  }

  .mini {
    grid-area: mini;
  }

  .numero {
    grid-area: numero;
    font-size: 46px;
    line-height: 1;
  }

  .rotulo {
    grid-area: rotulo;
    padding-block: 6px;
    overflow-wrap: anywhere;
  }

  /* A link label is content, not a headline. */
  h2 {
    font-family: var(--fonte-texto);
    font-size: 22px;
    font-weight: 700;
    line-height: 1.2;
    text-transform: none;
  }

  .acoes {
    grid-area: acoes;
    display: flex;
    gap: 16px;
  }

  button {
    min-height: 44px;
    padding: 0 2px;
    border: 0;
    background: none;
    font-weight: 700;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .chave-link {
    grid-area: chave;
    min-width: 160px;
  }

  @media (max-width: 1000px) {
    li {
      grid-template-columns: 96px minmax(0, 1fr) auto;
      grid-template-areas:
        'mini numero numero'
        'rotulo rotulo rotulo'
        'chave chave acoes';
      column-gap: 14px;
      padding: 10px var(--margem);
    }

    .numero {
      font-size: 40px;
    }

    .chave-link {
      min-width: 0;
    }
  }
</style>
