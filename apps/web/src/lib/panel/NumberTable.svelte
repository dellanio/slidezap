<!-- The numbers behind a drawing, folded away. Built only when opened: it can be long. -->
<script lang="ts">
  interface Props {
    summary: string;
    caption: string;
    head: readonly string[];
    /** The first cell of each row names it. */
    rows: readonly (readonly string[])[];
  }

  let { summary, caption, head, rows }: Props = $props();
  let open = $state(false);
</script>

<details bind:open>
  <summary>{summary}</summary>
  {#if open}
    <table>
      <caption>{caption}</caption>
      <thead>
        <tr>
          {#each head as name (name)}<th scope="col">{name}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each rows as row, index (index)}
          <tr>
            <th scope="row">{row[0]}</th>
            {#each row.slice(1) as cell, column (column)}<td>{cell}</td>{/each}
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</details>

<style>
  summary {
    display: flex;
    align-items: center;
    min-height: 44px;
    gap: 8px;
    font-weight: 700;
    cursor: pointer;
  }

  summary::before {
    content: '+';
    width: 1ch;
    font-size: 22px;
  }

  details[open] summary::before {
    content: '−';
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 16px;
    font-variant-numeric: tabular-nums;
  }

  caption {
    padding-bottom: 8px;
    text-align: left;
    font-size: 15px;
  }

  th,
  td {
    padding: 6px 4px;
    border-bottom: 1px solid var(--leitura-texto);
    text-align: right;
    overflow-wrap: anywhere;
  }

  thead th {
    border-bottom-width: var(--linha);
    vertical-align: bottom;
    font-size: 15px;
  }

  th:first-child {
    text-align: left;
  }
</style>
