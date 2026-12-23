<!-- What a phone of the audience shows, in small, for the presenter to choose. -->
<script lang="ts">
  import type { PhoneColors, PhoneContent, PhoneLayout } from '@slidezap/protocol';
  import { audience } from '#lib/i18n/audience/index.ts';
  import { common } from '#lib/i18n/common/index.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import Selo from '#lib/ui/Selo.svelte';
  import Slide from '#lib/ui/Slide.svelte';
  import { loadLayout } from './load.ts';

  interface Props {
    /** Null shows the picture of the slide, as in the PDF. */
    layout: PhoneLayout | null;
    colors: PhoneColors;
    content: PhoneContent | null;
    /** The title of the presentation. */
    talk: string;
    number: number;
    name: string;
    src: string | null;
    width?: number | undefined;
    height?: number | undefined;
    label: string;
  }

  let { layout, colors, content, talk, number, name, src, width, height, label }: Props = $props();
  const t = $derived(audience());

  let screen = $state<HTMLElement>();
  $effect(() => {
    void number;
    screen?.scrollTo(0, 0);
  });
</script>

{#snippet picture()}
  <Slide numero={number} titulo={name} largura={width} altura={height} {src} />
  <p class="cabeca"><span>{common().slide(number)}</span>{name}</p>
{/snippet}

<div class="moldura" role="group" aria-label={label}>
  <div class="aparelho">
    <div class="topo">
      <p>{talk}</p>
      <Selo>{common().live}</Selo>
    </div>
    <!-- It scrolls, so the keyboard must reach it. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="tela" bind:this={screen} tabindex="0" role="region" aria-label={name}>
      {#if layout && content}
        {#await loadLayout(layout) then PhoneSlide}
          <PhoneSlide
            {layout}
            {colors}
            {content}
            {number}
            {name}
            {src}
            {width}
            {height}
            heading="h3"
          />
        {:catch}
          {@render picture()}
        {/await}
      {:else}
        {@render picture()}
      {/if}
    </div>
    {#if layout && content}
      <p class="original"><Icone nome="lupa" />{t.seeOriginal}</p>
    {/if}
  </div>
</div>

<style>
  .moldura {
    width: fit-content;
    overflow: hidden;
    border: 6px solid var(--tinta);
  }

  .aparelho {
    display: flex;
    flex-direction: column;
    width: 390px;
    height: 680px;
    /* A real phone reduced as a whole, so that the proportions are true. */
    zoom: 0.68;
    background: var(--papel);
    color: var(--tinta);
  }

  .topo {
    display: flex;
    flex: none;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 10px 16px;
    background: var(--tinta);
    color: var(--papel);
    font-weight: 700;
  }

  .topo p {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .topo :global(.selo) {
    flex: none;
  }

  .tela {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: thin;
  }

  .tela:focus-visible {
    outline-offset: -4px;
  }

  .cabeca {
    padding: 12px 16px;
    background: var(--violeta);
    color: var(--papel);
    font: 900 42px/0.86 var(--fonte-titulo);
    text-transform: uppercase;
  }

  .cabeca span {
    display: block;
    margin-bottom: 4px;
    font: 700 17px/1.2 var(--fonte-texto);
    text-transform: none;
  }

  .original {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-height: 52px;
    background: var(--tinta);
    color: var(--papel);
    font-weight: 700;
  }
</style>
