<!-- The quiz of a presentation: whether rooms get one, the size of the podium and the questions. -->
<script lang="ts">
  import { PODIUM_SIZES, QUIZ_LIMITS } from '@slidezap/protocol';
  import { tick } from 'svelte';
  import { panel } from '#lib/i18n/panel/index.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Campo from '#lib/ui/Campo.svelte';
  import Chave from '#lib/ui/Chave.svelte';
  import Icone from '#lib/ui/Icone.svelte';
  import Confirm from '../Confirm.svelte';
  import {
    copyRound,
    moveRound,
    newRound,
    removeOption,
    type QuizDraft,
    type QuizProblems,
    type RoundDraft,
  } from '../quizDraft.ts';

  interface Props {
    quiz: QuizDraft;
    /** Ids of the questions whose fields are shown. */
    open: string[];
    problems: QuizProblems | null;
  }

  let { quiz = $bindable(), open = $bindable(), problems }: Props = $props();
  const t = $derived(panel().editor.quiz);

  let removing = $state.raw<RoundDraft | null>(null);
  let confirming = $state(false);
  let announcement = $state('');
  let top = $state<HTMLElement>();

  const full = $derived(quiz.rounds.length >= QUIZ_LIMITS.rounds);

  async function focus(id: string) {
    await tick();
    document.getElementById(id)?.focus();
  }

  const show = (id: string) => (open = [...open, id]);
  const toggle = (id: string) =>
    open.includes(id) ? (open = open.filter((other) => other !== id)) : show(id);

  export function add() {
    if (full) return;
    const round = newRound();
    quiz.rounds = [...quiz.rounds, round];
    show(round.id);
    void focus(`pergunta-${round.id}`);
  }

  function duplicate(round: RoundDraft, index: number) {
    if (full) return;
    const copy = copyRound(round);
    quiz.rounds = quiz.rounds.toSpliced(index + 1, 0, copy);
    show(copy.id);
    void focus(`pergunta-${copy.id}`);
  }

  function move(id: string, index: number, by: -1 | 1) {
    quiz.rounds = moveRound(quiz.rounds, index, by);
    const target = index + by;
    announcement = t.moved(target + 1);
    // Moving the node takes the focus away. At an end, the other direction is what is left.
    const atEnd = target === (by < 0 ? 0 : quiz.rounds.length - 1);
    const up = by < 0 !== atEnd;
    void focus(`${up ? 'subir' : 'descer'}-${id}`);
  }

  async function remove() {
    const index = quiz.rounds.findIndex((round) => round.id === removing?.id);
    quiz.rounds = quiz.rounds.filter((round) => round.id !== removing?.id);
    confirming = false;
    await tick();
    const next = quiz.rounds[Math.min(index, quiz.rounds.length - 1)];
    if (next) document.getElementById(`editar-${next.id}`)?.focus();
    else top?.querySelector('input')?.focus();
  }

  function addOption(round: RoundDraft) {
    round.options.push('');
    void focus(`opcao-${round.id}-${round.options.length - 1}`);
  }

  function dropOption(round: RoundDraft, index: number) {
    Object.assign(round, removeOption(round, index));
    void focus(`opcao-${round.id}-${Math.min(index, round.options.length - 1)}`);
  }
</script>

<div class="topo" bind:this={top}>
  <Chave rotulo={t.use} bind:ligada={quiz.enabled} />
  <p>{t.how}</p>
  {#if quiz.enabled && quiz.rounds.length === 0}
    <Aviso>{t.noQuestions}</Aviso>
  {/if}
  <fieldset aria-describedby="premio-dica">
    <legend>{t.podium}</legend>
    <div class="opcoes">
      {#each PODIUM_SIZES as size (size)}
        <label class="marca">
          <input type="radio" name="podio" value={size} bind:group={quiz.podium} />
          {t.places(size)}
        </label>
      {/each}
    </div>
  </fieldset>
  <p id="premio-dica">{t.prizes}</p>
</div>

<section aria-labelledby="quiz-perguntas">
  <h2 id="quiz-perguntas">{t.questions}</h2>
  {#if problems?.tooMany}
    <Aviso tipo="erro">{t.tooMany(QUIZ_LIMITS.rounds)}</Aviso>
  {/if}
  {#if quiz.rounds.length === 0}
    <p class="vazio">{t.empty}</p>
  {:else}
    <ol>
      {#each quiz.rounds as round, index (round.id)}
        {const number = $derived(index + 1)}
        {const shown = $derived(open.includes(round.id))}
        {const wrong = $derived(problems?.rounds[round.id])}
        <li>
          <div class="cabeca">
            <p class="numero titulo" aria-hidden="true">{number}</p>
            <div class="resumo">
              <h3>
                <span class="visualmente-oculto">{number}. </span>
                {round.question.trim() || t.untitled}
              </h3>
              <p>{t.summary(round.options.length, round.seconds, round.points)}</p>
              {#if wrong}
                <p class="falta"><Icone nome="alerta" />{t.needsFixing}</p>
              {/if}
            </div>
            <div class="acoes">
              <button
                type="button"
                id="editar-{round.id}"
                aria-expanded={shown}
                aria-controls={shown ? `campos-${round.id}` : undefined}
                aria-label={shown ? t.closeNamed(number) : t.editNamed(number)}
                onclick={() => toggle(round.id)}
              >
                {shown ? t.close : t.edit}
              </button>
              <button
                type="button"
                id="subir-{round.id}"
                aria-label={t.upNamed(number)}
                disabled={index === 0}
                onclick={() => move(round.id, index, -1)}
              >
                {t.up}
              </button>
              <button
                type="button"
                id="descer-{round.id}"
                aria-label={t.downNamed(number)}
                disabled={index === quiz.rounds.length - 1}
                onclick={() => move(round.id, index, 1)}
              >
                {t.down}
              </button>
              <button
                type="button"
                aria-label={t.duplicateNamed(number)}
                disabled={full}
                onclick={() => duplicate(round, index)}
              >
                {t.duplicate}
              </button>
              <button
                type="button"
                aria-label={t.removeNamed(number)}
                onclick={() => {
                  removing = round;
                  confirming = true;
                }}
              >
                {t.remove}
              </button>
            </div>
          </div>

          {#if shown}
            <div class="campos" id="campos-{round.id}">
              <div>
                <label for="pergunta-{round.id}">{t.question}</label>
                <textarea
                  id="pergunta-{round.id}"
                  rows="2"
                  maxlength={QUIZ_LIMITS.question}
                  aria-invalid={wrong?.question ? 'true' : undefined}
                  aria-describedby={wrong?.question ? `pergunta-erro-${round.id}` : undefined}
                  bind:value={round.question}></textarea>
                {#if wrong?.question}
                  <p class="erro" id="pergunta-erro-{round.id}" role="alert">
                    <Icone nome="alerta" />{t.questionProblem[wrong.question]}
                  </p>
                {/if}
              </div>

              <fieldset>
                <legend>{t.options}</legend>
                <ul>
                  {#each round.options as option, i (i)}
                    {const problem = $derived(wrong?.options[i])}
                    <li class="alternativa">
                      <label class="marca certa">
                        <input
                          type="radio"
                          name="certa-{round.id}"
                          value={i}
                          aria-label={t.rightNamed(i + 1)}
                          aria-describedby={wrong?.correct ? `certa-erro-${round.id}` : undefined}
                          data-invalid={wrong?.correct && i === 0 ? '' : undefined}
                          bind:group={round.correct}
                        />
                        {t.right}
                      </label>
                      <Campo
                        id="opcao-{round.id}-{i}"
                        class="texto"
                        rotulo={t.option(i + 1)}
                        bind:valor={() => option, (value) => (round.options[i] = value)}
                        erro={problem && t.optionProblem[problem]}
                        maxlength={QUIZ_LIMITS.option}
                        autocomplete="off"
                      />
                      {#if round.options.length > QUIZ_LIMITS.minOptions}
                        <button
                          type="button"
                          class="tirar"
                          aria-label={t.removeOptionNamed(i + 1)}
                          onclick={() => dropOption(round, i)}
                        >
                          {t.removeOption}
                        </button>
                      {/if}
                    </li>
                  {/each}
                </ul>
                {#if wrong?.correct}
                  <p class="erro" id="certa-erro-{round.id}" role="alert">
                    <Icone nome="alerta" />{t.rightMissing}
                  </p>
                {/if}
                {#if round.options.length < QUIZ_LIMITS.maxOptions}
                  <Botao variante="secundario" onclick={() => addOption(round)}>
                    {t.addOption}
                  </Botao>
                {/if}
              </fieldset>

              <div class="numeros">
                <Campo
                  rotulo={t.seconds}
                  bind:valor={round.seconds}
                  dica={t.secondsHint}
                  erro={wrong?.seconds ? t.badSeconds : undefined}
                  inputmode="numeric"
                  maxlength={3}
                  autocomplete="off"
                />
                <Campo
                  rotulo={t.points}
                  bind:valor={round.points}
                  dica={t.pointsHint}
                  erro={wrong?.points ? t.badPoints : undefined}
                  inputmode="numeric"
                  maxlength={4}
                  autocomplete="off"
                />
              </div>
            </div>
          {/if}
        </li>
      {/each}
    </ol>
  {/if}
</section>

<p class="visualmente-oculto" role="status">{announcement}</p>

<Confirm
  titulo={t.removeTitle}
  texto={t.removeBody(removing?.question.trim() || t.untitled)}
  acao={t.removeConfirm}
  bind:aberto={confirming}
  onconfirm={remove}
/>

<style>
  .topo {
    display: grid;
    gap: 16px;
    padding: var(--margem);
  }

  .topo > p {
    max-width: 40em;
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

  .marca {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: var(--toque);
    padding: 6px 16px;
    background: var(--leitura-leve);
    cursor: pointer;
  }

  .marca:has(input:checked) {
    font-weight: 700;
    box-shadow: inset 0 0 0 3px var(--destaque);
  }

  input[type='radio'] {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--destaque);
  }

  section {
    border-top: var(--linha) solid var(--leitura-texto);
  }

  h2,
  .vazio {
    padding: 18px var(--margem) 0;
  }

  h2 {
    padding-bottom: 12px;
  }

  .vazio {
    padding-block: 0 18px;
  }

  section > ol > li {
    border-top: var(--linha) solid var(--leitura-texto);
  }

  section > ol > li:last-child {
    border-bottom: var(--linha) solid var(--leitura-texto);
  }

  .cabeca {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas: 'numero resumo acoes';
    gap: 8px 24px;
    align-items: center;
    padding: 12px var(--margem);
  }

  .numero {
    grid-area: numero;
    min-width: 1.2em;
    font-size: 46px;
    line-height: 1;
  }

  .resumo {
    grid-area: resumo;
    overflow-wrap: anywhere;
  }

  h3 {
    font-size: 22px;
  }

  .acoes {
    grid-area: acoes;
    display: flex;
    flex-wrap: wrap;
    gap: 0 16px;
  }

  .acoes button,
  .tirar {
    min-width: 44px;
    min-height: 44px;
    padding: 0 2px;
    border: 0;
    background: none;
    font-weight: 700;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .acoes button:disabled {
    color: var(--apoio);
    text-decoration: none;
  }

  .falta,
  .erro {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    margin-top: 6px;
    font-size: 16px;
    font-weight: 700;
  }

  .campos {
    display: grid;
    gap: 20px;
    max-width: 720px;
    padding: 4px var(--margem) 24px;
  }

  label[for] {
    display: block;
    margin-bottom: 4px;
    font-size: 16px;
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

  fieldset ul {
    display: grid;
    gap: 12px;
    margin-bottom: 12px;
  }

  .alternativa {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas: 'certa texto tirar';
    gap: 4px 16px;
    align-items: start;
  }

  /* Level with the input, below the line of its label. */
  .certa,
  .tirar {
    margin-top: calc(16px * 1.4 + 4px);
  }

  /* One width, so that the bold of the chosen one does not move its field. */
  .certa {
    grid-area: certa;
    min-width: 120px;
  }

  fieldset > .erro {
    margin: 0 0 12px;
  }

  .alternativa :global(.texto) {
    grid-area: texto;
  }

  .tirar {
    grid-area: tirar;
    min-height: var(--toque);
  }

  .numeros {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
    align-items: start;
  }

  @media (max-width: 900px) {
    .cabeca {
      grid-template-columns: auto minmax(0, 1fr);
      grid-template-areas:
        'numero resumo'
        'acoes acoes';
      column-gap: 14px;
    }
  }

  @media (max-width: 600px) {
    .alternativa {
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas:
        'texto texto'
        'certa tirar';
      justify-content: space-between;
    }

    /* The mark sits under its field: a line says where the next option starts. */
    .alternativa {
      padding-bottom: 12px;
      border-bottom: 2px solid var(--leitura-leve);
    }

    .certa {
      justify-self: start;
    }

    .certa,
    .tirar {
      margin-top: 0;
    }

    .numeros {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
