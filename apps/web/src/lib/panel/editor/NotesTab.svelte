<!-- Private notes for each slide, typed or pasted in one go. -->
<script lang="ts">
  import { LIMITS, type Deck, type Notes } from '@slidezap/protocol';
  import { panel } from '#lib/i18n/panel/index.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import { splitNotes } from '../notesPaste.ts';
  import Thumb from '../Thumb.svelte';

  interface Props {
    deck: Deck;
    notes: Notes;
  }

  let { deck, notes = $bindable() }: Props = $props();
  const t = $derived(panel().editor);

  let pasted = $state('');
  let outcome = $state.raw<string[]>([]);
  let complete = $state(false);

  function apply() {
    const result = splitNotes(pasted, deck.slideCount);
    const filled = Object.keys(result.notes).length;
    notes = { ...notes, ...result.notes };
    outcome = [
      filled > 0 ? t.pasteDone(filled) : t.pasteNothing,
      ...(result.outside ? [t.pasteOutside] : []),
      ...(result.cut ? [t.pasteCut] : []),
    ];
    complete = filled > 0 && !result.outside && !result.cut;
    if (filled > 0 && !result.outside) pasted = '';
  }
</script>

<details>
  <summary>{t.pasteTitle}</summary>
  <div class="colar">
    <p id="colar-dica">{t.pasteHint}</p>
    <label for="colar">{t.pasteLabel}</label>
    <textarea id="colar" rows="8" aria-describedby="colar-dica" bind:value={pasted}></textarea>
    <div><Botao variante="secundario" onclick={apply}>{t.pasteApply}</Botao></div>
  </div>
</details>
<div role="status">
  {#if outcome.length > 0}
    <Aviso tipo={complete ? 'sucesso' : 'info'}>{outcome.join(' ')}</Aviso>
  {/if}
</div>

<ul>
  {#each { length: deck.slideCount }, index (index)}
    {const n = $derived(index + 1)}
    {const text = $derived(notes[n] ?? '')}
    <li>
      <div class="mini"><Thumb {deck} slide={n} /></div>
      <div class="nota">
        <label for="nota-{n}">{t.noteFor(n)}</label>
        <textarea
          id="nota-{n}"
          rows="3"
          maxlength={LIMITS.notesPerSlide}
          aria-describedby="conta-{n}"
          value={text}
          oninput={(event) => (notes = { ...notes, [n]: event.currentTarget.value })}></textarea>
        <p id="conta-{n}">{t.characters(text.length, LIMITS.notesPerSlide)}</p>
      </div>
    </li>
  {/each}
</ul>

<style>
  details {
    background: var(--leitura-leve);
  }

  summary {
    min-height: var(--toque);
    padding: 14px var(--margem);
    font-weight: 700;
    cursor: pointer;
  }

  .colar {
    display: grid;
    gap: 8px;
    padding: 0 var(--margem) 18px;
  }

  label {
    display: block;
    margin-bottom: 4px;
    font-weight: 700;
  }

  textarea {
    display: block;
    width: 100%;
    padding: 10px 14px;
    border: 3px solid var(--leitura-texto);
    background: var(--leitura-fundo);
    resize: vertical;
    line-height: 1.4;
  }

  li {
    display: grid;
    grid-template-columns: 224px minmax(0, 1fr);
    gap: 24px;
    align-items: start;
    padding-right: var(--margem);
    border-bottom: var(--linha) solid var(--leitura-texto);
  }

  .nota {
    padding-block: 12px;
  }

  .nota p {
    margin-top: 4px;
    font-size: 16px;
    text-align: right;
  }

  @media (max-width: 760px) {
    li {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
      padding-right: 0;
    }

    .mini {
      width: 50%;
      margin: 12px 0 0 var(--margem);
    }

    .nota {
      padding-inline: var(--margem);
    }
  }
</style>
