<!-- A guide for whoever arrives from a search: the answer first, then how the product does it. -->
<script lang="ts">
  import { site } from '#lib/i18n/site/index.ts';
  import Seo from '#lib/site/Seo.svelte';
  import { guideData } from '#lib/site/structured.ts';
  import Botao from '#lib/ui/Botao.svelte';
  import Topo from '#lib/ui/Topo.svelte';
  import { CREATE, dayOf, glued, headTitle, type Guide } from './guide.ts';
  import { GUIDE_LINKS } from './links.ts';
  import Texto from './Texto.svelte';

  interface Props {
    guide: Guide;
    /** Address of the site, with no trailing slash. */
    origin: string;
  }

  let { guide, origin }: Props = $props();
  const t = $derived(site());
  // Whole addresses: these pages have no script to put a relative one right.
  const signInHref = '/entrar';
  /** That page says so when an invitation is needed. */
  const createHref = `${signInHref}?modo=criar`;
  const others = $derived(GUIDE_LINKS.filter(({ page }) => page !== guide.name));
</script>

<Seo
  page={guide.name}
  title={headTitle(guide)}
  description={guide.description}
  type="article"
  data={guideData(origin, guide)}
  {origin}
/>

<Topo>
  <Botao href={signInHref}>{t.signIn}</Botao>
</Topo>

<main>
  <div class="abertura">
    <h1>{glued(guide.heading)}</h1>
    <p class="resumo">{guide.lead}</p>
    <div class="criar">
      <Botao href={createHref}>{CREATE}</Botao>
      <p>{t.free}</p>
    </div>
  </div>

  {#each guide.sections as section (section.title)}
    <section>
      <h2>{section.title}</h2>
      <div class="corpo">
        {#each section.blocks as block, i (i)}
          {#if typeof block === 'string'}
            <p><Texto text={block} /></p>
          {:else if 'list' in block}
            <ul>
              {#each block.list as item (item)}
                <li><Texto text={item} /></li>
              {/each}
            </ul>
          {:else if 'steps' in block}
            <ol>
              {#each block.steps as item (item)}
                <li><Texto text={item} /></li>
              {/each}
            </ol>
          {:else if 'table' in block}
            <!-- The roles stay when the narrow screen lays the rows out as blocks. -->
            <!-- svelte-ignore a11y_no_redundant_roles -->
            <table role="table" aria-label={section.title}>
              <thead role="rowgroup">
                <tr role="row">
                  <td role="cell"></td>
                  {#each block.table.columns as column (column)}
                    <th role="columnheader" scope="col">{column}</th>
                  {/each}
                </tr>
              </thead>
              <tbody role="rowgroup">
                {#each block.table.rows as [name, ...cells] (name)}
                  <tr role="row">
                    <th role="rowheader" scope="row">{name}</th>
                    {#each cells as cell, column (column)}
                      <td role="cell">{cell}</td>
                    {/each}
                  </tr>
                {/each}
              </tbody>
            </table>
          {:else}
            <figure class={{ alta: block.height > block.width }}>
              <img
                src="/images/{block.file}"
                width={block.width}
                height={block.height}
                alt={block.alt}
                loading="lazy"
                decoding="async"
              />
              <figcaption>{block.caption}</figcaption>
            </figure>
          {/if}
        {/each}
      </div>
    </section>
  {/each}

  <section class="perguntas" aria-labelledby="perguntas">
    <h2 id="perguntas">{t.questions.title}</h2>
    <div class="corpo">
      {#each guide.questions as item (item.question)}
        <div>
          <h3>{item.question}</h3>
          <p>{item.answer}</p>
        </div>
      {/each}
      <p class="data">
        Atualizado em <time datetime={guide.updated}>{dayOf(guide.updated)}</time>.
      </p>
    </div>
  </section>

  <div class="fecho">
    <h2>{guide.closing}</h2>
    <Botao href={createHref}>{CREATE}</Botao>
  </div>

  <nav class="outros" aria-labelledby="outros">
    <h2 id="outros">Leia também</h2>
    <ul>
      <!-- eslint-disable svelte/no-navigation-without-resolve -- no base path here -->
      {#each others as { path, name, teaser } (path)}
        <li><a href={path}>{name}</a><span>{teaser}</span></li>
      {/each}
      <li><a href="/">Página inicial do SlideZap</a><span>{t.pitch}</span></li>
      <!-- eslint-enable svelte/no-navigation-without-resolve -->
    </ul>
  </nav>
</main>

<style>
  .abertura,
  .fecho {
    display: grid;
    justify-items: start;
    gap: 20px;
    padding: 32px var(--margem) 36px;
    background: var(--violeta);
    color: var(--papel);
    --botao-fundo: var(--azul);
    --botao-texto: var(--tinta);
  }

  h1 {
    max-width: 15em;
    font-size: clamp(42px, 7.4vw, 112px);
    line-height: 0.9;
    text-wrap: balance;
  }

  .resumo {
    max-width: 36em;
    font-size: 21px;
  }

  .criar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 20px;
  }

  /* The question on the left and the answer beside it, one row for each. */
  section {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    gap: 16px 56px;
    padding: 40px var(--margem);
  }

  section + section {
    border-top: var(--linha) solid var(--leitura-texto);
  }

  section h2 {
    max-width: 9em;
    color: var(--destaque);
    font-size: clamp(38px, 4.4vw, 64px);
    line-height: 0.92;
    text-wrap: balance;
  }

  .corpo {
    display: grid;
    gap: 18px;
    max-width: 44em;
    overflow-wrap: break-word;
  }

  ul,
  ol {
    padding-left: 1.3em;
  }

  .corpo ul {
    list-style: square;
  }

  .corpo ol {
    list-style: decimal;
  }

  .corpo li + li {
    margin-top: 10px;
  }

  ol > li::marker {
    color: var(--destaque);
    font-weight: 700;
  }

  figure {
    display: grid;
    gap: 8px;
    margin-top: 6px;
  }

  .alta {
    width: min(100%, 270px);
  }

  img {
    display: block;
    width: 100%;
    height: auto;
  }

  figcaption,
  .data {
    font-size: 16px;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    text-align: left;
  }

  th,
  td {
    padding: 12px 16px 12px 0;
    vertical-align: top;
  }

  thead th {
    font-size: 21px;
  }

  tr {
    border-bottom: 2px solid var(--leitura-texto);
  }

  tbody th {
    width: 26%;
  }

  .perguntas {
    background: var(--leitura-leve);
  }

  .perguntas .corpo {
    gap: 26px;
  }

  h3 {
    font-size: 21px;
    font-weight: 700;
    line-height: 1.25;
  }

  h3 + p {
    margin-top: 6px;
  }

  .fecho h2 {
    max-width: 14em;
    font-size: clamp(44px, 6vw, 92px);
    line-height: 0.88;
    text-wrap: balance;
  }

  .outros {
    display: grid;
    gap: 12px;
    padding: 36px var(--margem) 44px;
    background: var(--tinta);
    color: var(--papel);
  }

  .outros h2 {
    color: var(--azul);
    font-size: 44px;
  }

  .outros ul {
    padding: 0;
    list-style: none;
  }

  .outros li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 20px;
    padding-block: 8px;
  }

  .outros li + li {
    border-top: var(--linha) solid var(--papel);
  }

  .outros a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    font-size: 21px;
    font-weight: 700;
  }

  @media (max-width: 900px) {
    section {
      grid-template-columns: minmax(0, 1fr);
      padding-block: 32px;
    }

    section h2 {
      max-width: none;
    }
  }

  /* Each row becomes its name with the two answers side by side under it. */
  @media (max-width: 560px) {
    table,
    thead,
    tbody {
      display: block;
    }

    tr {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 4px 16px;
      padding-block: 12px;
    }

    th,
    td {
      padding: 0;
    }

    thead td {
      display: none;
    }

    tbody th {
      grid-column: 1 / -1;
      width: auto;
    }
  }
</style>
