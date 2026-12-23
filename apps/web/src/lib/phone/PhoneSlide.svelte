<!--
  One slide drawn for a phone. The structure is the same for every layout; each stylesheet in
  `layouts/` gives it a look. Sizes count in `--u`: 1 px on a screen 390 px wide.
-->
<script lang="ts">
  import type { PhoneColors, PhoneContent, PhoneLayout, PhotoCrop } from '@slidezap/protocol';
  import { common } from '#lib/i18n/common/index.ts';
  import {
    amountColumns,
    amountWidth,
    barsOf,
    bodyScale,
    colorStyle,
    longestWord,
    titleScale,
    wideItems,
  } from './arrange.ts';

  interface Props {
    layout: PhoneLayout;
    colors: PhoneColors;
    content: PhoneContent;
    number: number;
    /** The title of the slide, for the contents that do not carry one. */
    name: string;
    /** The slide image, from which the photo is cut; null while it is on its way. */
    src?: string | null;
    width?: number;
    height?: number;
    heading?: 'h1' | 'h3';
  }

  let {
    layout,
    colors,
    content,
    number,
    name,
    src = null,
    width = 1280,
    height = 720,
    heading = 'h1',
  }: Props = $props();

  const c = $derived(common());
  const title = $derived('title' in content ? (content.title ?? '') : '');
  const wide = $derived(content.kind === 'topics' ? wideItems(content.items) : []);
  const amounts = $derived(content.kind === 'table' ? amountColumns(content.rows) : []);
  /** The column that stands out: the last one that holds amounts. */
  const main = $derived(amounts.lastIndexOf(true));
  const { bars, upright } = $derived(barsOf(content.kind === 'chart' ? content.points : []));
  const style = $derived(
    `${colorStyle(colors)};--f:${titleScale(title)};--l:${longestWord(title)};--d:${bodyScale(content)}`,
  );
</script>

{#snippet heads()}
  <svelte:element this={heading} class="ph-title">
    <span class="visualmente-oculto">{c.slide(number)}: </span>{title}
  </svelte:element>
{/snippet}

{#snippet lead(more?: string)}
  {#if title}
    <div class="ph-lead">
      {@render heads()}
      {#if more}<p class="ph-intro">{more}</p>{/if}
    </div>
  {:else}
    <svelte:element this={heading} class="visualmente-oculto">
      {c.slide(number)}: {name}
    </svelte:element>
  {/if}
{/snippet}

{#snippet photo({ x, y, w, h }: PhotoCrop)}
  <div class="ph-photo" style:--ratio={(w * width) / (h * height)}>
    {#if src}
      <svg
        viewBox="{x * width} {y * height} {w * width} {h * height}"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <image href={src} {width} {height} />
      </svg>
    {/if}
  </div>
{/snippet}

{#snippet note(text?: string)}
  {#if text}<p class="ph-note">{text}</p>{/if}
{/snippet}

<article class="ph" {style}>
  <div class="ph-page ph-{layout} ph-{content.kind}">
    {#if content.kind === 'cover'}
      {@render lead()}
      {#if content.subtitle || content.text}
        <div class="ph-more" style:--l={longestWord(content.subtitle ?? '')}>
          {#if content.subtitle}
            <p class="ph-subtitle" style:--f={titleScale(content.subtitle)}>{content.subtitle}</p>
          {/if}
          {#if content.text}<p class="ph-body">{content.text}</p>{/if}
        </div>
      {/if}
    {:else if content.kind === 'text'}
      {#if content.photo}{@render photo(content.photo)}{/if}
      {@render lead()}
      {#if content.paragraphs.length > 0}
        <div class="ph-more">
          {#each content.paragraphs as paragraph, at (at)}<p class="ph-body">{paragraph}</p>{/each}
        </div>
      {/if}
      {@render note(content.note)}
    {:else if content.kind === 'topics'}
      {@render lead(content.lead)}
      {#if content.photo}{@render photo(content.photo)}{/if}
      <svelte:element this={content.numbered ? 'ol' : 'ul'} class="ph-list">
        {#each content.items as item, at (at)}
          <li class={{ wide: wide[at] }} style:--l={longestWord(item.text)}>
            {#if content.numbered}<span class="ph-order">{at + 1}</span>{/if}
            <p class="ph-item">{item.text}</p>
            {#each item.detail ?? [] as line, n (n)}<p class="ph-detail">{line}</p>{/each}
          </li>
        {/each}
      </svelte:element>
      {@render note(content.note)}
    {:else if content.kind === 'number'}
      {@render lead()}
      <p class="ph-value" style:--v={amountWidth(content.value)}>{content.value}</p>
      <div class="ph-more" style:--l={longestWord(content.text)}>
        <p class="ph-meaning" style:--f={titleScale(content.text)}>{content.text}</p>
        {@render note(content.note)}
      </div>
    {:else if content.kind === 'table'}
      {@render lead(content.head[0])}
      <ul class={['ph-rows', { words: main < 0 }]}>
        {#each content.rows as row, at (at)}
          <li>
            <p class="ph-name">{row.name}</p>
            <dl>
              {#each row.cells as cell, column (column)}
                {#if cell}
                  <div class={{ amount: amounts[column], main: column === main }}>
                    <dt>{content.head[column + 1] ?? ''}</dt>
                    <dd style:--v={amountWidth(cell)}>{cell}</dd>
                  </div>
                {/if}
              {/each}
            </dl>
          </li>
        {/each}
      </ul>
      {@render note(content.note)}
    {:else if content.kind === 'chart'}
      {@render lead()}
      <ul class={['ph-bars', { upright }]}>
        {#each bars as bar, at (at)}
          <li class={{ top: bar.top }} style:--p={bar.size / 100}>
            <span class="ph-name">{bar.name}</span>
            <span class="ph-bar" aria-hidden="true"></span>
            <span class="ph-amount" style:--v={amountWidth(bar.label)}>{bar.label}</span>
          </li>
        {/each}
      </ul>
      {@render note(content.note)}
    {:else if content.kind === 'sides'}
      {@render lead()}
      <div class="ph-sides">
        {#each content.sides as side, at (at)}
          <section style:--l={longestWord(side.name)}>
            <svelte:element this={heading === 'h1' ? 'h2' : 'h4'} class="ph-side">
              {side.name}
            </svelte:element>
            <ul>
              {#each side.items as item, n (n)}<li class="ph-body">{item}</li>{/each}
            </ul>
          </section>
        {/each}
      </div>
      {@render note(content.note)}
    {:else}
      {@render lead()}
      <blockquote class="ph-words" style:--l={longestWord(content.text)}>{content.text}</blockquote>
      {#if content.author}<p class="ph-author">{content.author}</p>{/if}
    {/if}
  </div>
</article>

<style>
  .ph {
    --u: min(100cqi / 390, 1.25px);
    /* Nothing to be read goes under 16 px, however narrow the phone. */
    --body: max(16px, calc(var(--u) * 18));

    width: 100%;
    overflow: hidden;
    overflow-wrap: break-word;
    font-size: 18px;
    line-height: 1.35;
    container-type: inline-size;
  }

  .ph,
  .ph-page {
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
  }

  /* `--u` only counts from here on: it measures the box above. */
  .ph-page {
    width: 100%;
  }

  :global(.ph-title),
  :global(.ph-side) {
    margin: 0;
    letter-spacing: 0;
    text-transform: none;
    text-wrap: balance;
  }

  :global(.ph :is(dl, dd, blockquote)) {
    margin: 0;
  }

  :global(.ph p) {
    text-wrap: pretty;
  }

  :global(.ph :is(.ph-value, .ph-amount, .amount dd)) {
    white-space: nowrap;
  }

  /*
   * The photo takes what the words leave, but it never loses more than a quarter of itself: its
   * height stays around the one that would show it whole.
   */
  .ph-photo {
    --whole: calc(100cqi / var(--ratio));

    position: relative;
    flex: 1 0 min(calc(var(--whole) * 0.78), 52vh);
    max-height: calc(var(--whole) * 1.3);
    background: var(--soft);
  }

  .ph-photo svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
  }
</style>
