<!-- What a quiz left in the report: who played, the podium and each question with its answers. -->
<script lang="ts">
  import type { QuizReport } from '@slidezap/protocol';
  import { panel } from '#lib/i18n/panel/index.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import { tied } from './report.ts';

  let { quiz }: { quiz: QuizReport } = $props();

  const t = $derived(panel().report.full.quiz);
  const number = (value: number) => value.toLocaleString(panel().localeTag);
  const shared = $derived(tied(quiz.podium));
  const widest = (counts: readonly number[]) => Math.max(1, ...counts);
</script>

<section aria-labelledby="quiz-titulo">
  <h2 id="quiz-titulo">{t.title}</h2>
  <p>{t.players(quiz.players)}</p>

  <h3>{t.podium}</h3>
  {#if quiz.podium.length}
    <ol class="podio">
      {#each quiz.podium as place, index (index)}
        <li>
          <b class="titulo">{t.place(place.place)}</b>
          <!-- A nickname is typed by somebody in the audience: text only, its own direction. -->
          <span class="apelido"><bdi>{place.nick}</bdi></span>
          {#if shared.has(place.place)}<span class="empate">{t.tie}</span>{/if}
          <span class="pontos">{t.points(place.score)}</span>
        </li>
      {/each}
    </ol>
  {:else}
    <p>{t.noPodium}</p>
  {/if}

  {#if quiz.rounds.length}
    <ol class="perguntas">
      {#each quiz.rounds as round, index (index)}
        <li>
          <h3>{t.question(index + 1, round.question)}</h3>
          <ul>
            {#each round.options as option, i (i)}
              {const count = $derived(round.counts[i] ?? 0)}
              <li class={['alternativa', { certa: i === round.correct }]}>
                <span class="texto">{option}</span>
                {#if i === round.correct}
                  <span class="selo"><Icone nome="check" />{t.right}</span>
                {/if}
                <b>{t.answers(count)}</b>
                <i aria-hidden="true" style:width="{(count / widest(round.counts)) * 100}%"></i>
              </li>
            {/each}
          </ul>
          <p>
            {round.medianSeconds === null ? t.noAnswers : t.median(number(round.medianSeconds))}
          </p>
        </li>
      {/each}
    </ol>
  {:else}
    <p>{t.noQuestions}</p>
  {/if}
</section>

<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
    padding: 24px var(--margem);
    border-bottom: var(--linha) solid var(--leitura-texto);
    overflow-wrap: anywhere;
  }

  section > h3 {
    margin-top: 6px;
  }

  .podio,
  .perguntas,
  ul {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    max-width: 40em;
  }

  .podio li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 14px;
    padding: 8px 14px;
    background: var(--leitura-leve);
  }

  .podio b {
    min-width: 2.2em;
    font-size: 30px;
    line-height: 1;
  }

  .apelido {
    flex: 1 1 8em;
    font-weight: 700;
  }

  .empate {
    font-weight: 700;
  }

  .pontos {
    margin-left: auto;
    font-variant-numeric: tabular-nums;
  }

  .perguntas {
    gap: 24px;
  }

  .perguntas > li {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }

  .alternativa {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    grid-template-areas: 'texto selo quantas';
    align-items: center;
    gap: 2px 12px;
  }

  .texto {
    grid-area: texto;
  }

  .certa .texto {
    font-weight: 700;
  }

  .selo {
    grid-area: selo;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 10px;
    background: var(--destaque);
    color: var(--sobre-destaque);
    font-weight: 700;
  }

  .alternativa b {
    grid-area: quantas;
  }

  i {
    grid-column: 1 / -1;
    height: 14px;
    background: var(--leitura-texto);
  }

  .certa i {
    background: var(--destaque);
  }
</style>
