<!-- Title, planned length, theme, reactions, and deleting the presentation. -->
<script lang="ts">
  import { LIMITS, REACTION_KINDS, THEMES, type ReactionKind } from '@slidezap/protocol';
  import { common } from '#lib/i18n/common/index.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import Botao from '#lib/ui/Botao.svelte';
  import Campo from '#lib/ui/Campo.svelte';
  import Icone from '#lib/ui/Icone.svelte';
  import { REACTION_ICONS } from '#lib/ui/reactions.ts';
  import { ordered, type DeckDraft, type DraftProblem } from '../draft.ts';

  interface Props {
    draft: DeckDraft;
    problems: DraftProblem[];
    ondelete: () => void;
  }

  let { draft = $bindable(), problems, ondelete }: Props = $props();
  const t = $derived(panel().editor);

  function react(kind: ReactionKind, on: boolean) {
    const next = on
      ? [...draft.reactions, kind]
      : draft.reactions.filter((other) => other !== kind);
    draft.reactions = ordered(next);
  }
</script>

<div class="ajustes">
  <Campo
    rotulo={t.title}
    bind:valor={draft.title}
    erro={problems.includes('title') ? t.titleMissing : undefined}
    maxlength={LIMITS.deckTitle}
    autocomplete="off"
  />
  <Campo
    rotulo={t.minutes}
    class="minutos"
    inputmode="numeric"
    bind:valor={draft.minutes}
    dica={t.minutesHint}
    erro={problems.includes('minutes') ? t.badMinutes : undefined}
    autocomplete="off"
    maxlength={3}
  />

  <fieldset>
    <legend>{t.theme}</legend>
    <div class="opcoes">
      {#each THEMES as theme (theme)}
        <label>
          <input type="radio" name="tema" value={theme} bind:group={draft.theme} />
          {t.themes[theme]}
        </label>
      {/each}
    </div>
  </fieldset>

  <fieldset aria-describedby="reacoes-dica">
    <legend>{t.reactions}</legend>
    <p id="reacoes-dica">{t.reactionsHint}</p>
    <div class="opcoes">
      {#each REACTION_KINDS as kind (kind)}
        <label>
          <input
            type="checkbox"
            checked={draft.reactions.includes(kind)}
            onchange={(event) => react(kind, event.currentTarget.checked)}
          />
          <Icone nome={REACTION_ICONS[kind]} />
          {common().reactions[kind]}
        </label>
      {/each}
    </div>
    {#if problems.includes('reactions')}
      <p class="erro" role="alert"><Icone nome="alerta" />{t.reactionsMissing}</p>
    {/if}
  </fieldset>

  <fieldset aria-describedby="baixar-dica">
    <legend>{t.afterTalk}</legend>
    <p id="baixar-dica">{t.downloadHint}</p>
    <div class="opcoes">
      <label>
        <input type="checkbox" bind:checked={draft.download} />
        {t.download}
      </label>
    </div>
  </fieldset>
</div>

<div class="perigo">
  <h2>{t.dangerTitle}</h2>
  <Botao variante="secundario" onclick={ondelete}>{panel().dashboard.remove}</Botao>
</div>

<style>
  .ajustes {
    display: grid;
    gap: 24px;
    max-width: 720px;
    padding: var(--margem);
  }

  .ajustes :global(.minutos input) {
    max-width: 140px;
  }

  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    padding: 0;
    margin-bottom: 8px;
    font-size: 16px;
    font-weight: 700;
  }

  .opcoes {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  label {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: var(--toque);
    padding: 6px 16px;
    background: var(--leitura-leve);
    cursor: pointer;
  }

  label:has(input:checked) {
    font-weight: 700;
    box-shadow: inset 0 0 0 3px var(--destaque);
  }

  input {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--destaque);
  }

  .erro {
    display: flex;
    gap: 8px;
    margin-top: 8px;
    font-weight: 700;
  }

  .perigo {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 24px;
    padding: 18px var(--margem);
    border-top: var(--linha) solid var(--leitura-texto);
  }
</style>
