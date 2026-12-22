<!--
  The quiz on the wall, in the place of the slide. Sizes follow the unit `--u` of the big screen:
  1px on a 1280×720 window, where this area is 1102×720.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { quizText } from '#lib/i18n/quiz/index.ts';
  import { fit } from '#lib/stage/fit.ts';
  import { displayUrl } from '#lib/stage/format.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import Qr from '#lib/ui/Qr.svelte';
  import { countdown } from './countdown.svelte.ts';
  import Marca from './Marca.svelte';
  import { sayCue } from './say.ts';
  import { cueOf, secondsLeft, type QuizView } from './state.ts';
  import './quiz.css';

  interface Props {
    view: QuizView;
    code: string;
    publicUrl: string;
  }

  let { view, code, publicUrl }: Props = $props();

  const t = $derived(quizText());
  const clock = countdown(() => view);
  const left = $derived(secondsLeft(clock.ms));
  const question = $derived(view.question);
  const result = $derived(view.phase === 'revealed' ? view.result : null);
  const most = $derived(Math.max(1, ...(result?.counts ?? [])));

  const cue = $derived(cueOf(view, clock.ms));
  const key = $derived(`${cue} ${view.round}`);
  let said = $state('');
  $effect(() => {
    void key;
    const words = t;
    untrack(() => (said = sayCue(words, view, cue)));
  });
</script>

<div class="quiz-telao">
  {#if view.phase === 'lobby'}
    <div class="lobby">
      <div class="chamada">
        <h2 class="nome">{t.title}</h2>
        <p class="frase titulo">{t.pickNickOnPhone}</p>
        <p class="quantas">{t.questionCount(view.rounds)}</p>
        <div class="endereco" {@attach fit}><p class="titulo">{displayUrl(publicUrl)}</p></div>
        <p class="sala">{t.roomCode(code)}</p>
        <p class="aviso">{t.noPrize}</p>
      </div>
      <div class="qr"><Qr texto={publicUrl} rotulo={t.scanLabel} /></div>
    </div>
  {:else if view.phase === 'podium'}
    <div class="podio">
      <h2 class="faixa">{t.podium}</h2>
      {#if view.podium?.length}
        <ol style:--n={view.podium.length}>
          {#each view.podium as line (line.nick)}
            <li class={{ primeiro: line.place === 1 }}>
              <span class="lugar titulo">{t.place(line.place)}</span>
              <div class="nick caixa" {@attach fit}><span>{line.nick}</span></div>
              <span class="pontos">{t.points(line.score)}</span>
            </li>
          {/each}
        </ol>
      {:else if view.podium}
        <p class="vazio titulo">{t.noPodium}</p>
      {/if}
    </div>
  {:else if result}
    <div class="revelacao">
      <div class="resposta">
        <h2 class="rotulo">{t.rightAnswer} · {t.questionOf(view.round, view.rounds)}</h2>
        <div class="enunciado curto" {@attach fit}><p>{result.question}</p></div>
        <ul class="contagem">
          {#each result.options as option, i (i)}
            <li class={i === result.correct ? `certa quiz-op${i}` : 'outra'}>
              <Marca index={i} />
              <div class="caixa" {@attach fit}><span>{option}</span></div>
              {#if i === result.correct}
                <span class="marcada"><Icone nome="check" />{t.right}</span>
              {/if}
              <span class="numero titulo">
                {result.counts[i] ?? 0}<span class="visualmente-oculto">
                  {t.answerCount(result.counts[i] ?? 0)}
                </span>
              </span>
              <span
                class="parte"
                aria-hidden="true"
                style:width="{((result.counts[i] ?? 0) / most) * 100}%"
              ></span>
            </li>
          {/each}
        </ul>
      </div>
      <div class="placar">
        <h2>{t.ranking}</h2>
        {#if view.top?.length}
          <ol>
            {#each view.top as line (line.nick)}
              <li>
                <span class="lugar titulo">{t.place(line.place)}</span>
                <div class="nick caixa" {@attach fit}><span>{line.nick}</span></div>
                <span class="pontos">{line.score}</span>
              </li>
            {/each}
          </ol>
        {:else if view.top}
          <p>{t.noScores}</p>
        {/if}
      </div>
    </div>
  {:else if question}
    <div class="pergunta">
      <div class="topo">
        <h2 class="rotulo">{t.questionOf(view.round, view.rounds)}</h2>
        <p class={['relogio', { parado: question.paused }]} role="timer" aria-label={t.timeLeft}>
          {#if view.phase === 'closed' || (view.phase === 'question' && left === 0)}
            <span class="esgotado titulo">{t.timeUp}</span>
          {:else if question.paused}
            <Icone nome="pausa" tamanho="calc(56 * var(--u))" />
            <span class="palavra titulo">{t.paused}</span>
            <span class="titulo resto">{left}</span>
          {:else}
            <span class="titulo tempo">{left}</span>
          {/if}
        </p>
      </div>
      <div class="trilho" aria-hidden="true">
        <div
          style:transform="scaleX({view.phase === 'revealed'
            ? 0
            : clock.ms / (question.seconds * 1000)})"
        ></div>
      </div>
      <div class="enunciado" {@attach fit}><p>{question.question}</p></div>
      <ul class={['alternativas', { duas: question.options.length === 2 }]}>
        {#each question.options as option, i (i)}
          <li class="quiz-op{i}">
            <Marca index={i} />
            <div class="caixa" {@attach fit}><span>{option}</span></div>
          </li>
        {/each}
      </ul>
    </div>
  {:else}
    <div class="espera"><h2 class="nome">{t.title}</h2></div>
  {/if}

  <p class="visualmente-oculto" aria-live="polite">{said}</p>
</div>

<style>
  .quiz-telao {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: var(--tinta);
    color: var(--papel);
  }

  .quiz-telao > div {
    flex: 1 1 0;
    min-height: 0;
  }

  ul,
  ol {
    list-style: none;
  }

  .nick {
    overflow-wrap: anywhere;
  }

  /* ------------------------------------------------------------ lobby */

  .lobby {
    display: flex;
  }

  .chamada {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    justify-content: center;
    gap: calc(14 * var(--u));
    padding: calc(24 * var(--u)) calc(36 * var(--u));
    background: var(--violeta);
  }

  .nome {
    font-size: calc(150 * var(--u));
    line-height: 0.9;
  }

  .frase {
    font-size: calc(64 * var(--u));
    line-height: 0.9;
  }

  .quantas,
  .sala {
    font-size: calc(32 * var(--u));
    font-weight: 700;
  }

  .endereco {
    width: 100%;
  }

  .endereco p {
    font-size: calc(48 * var(--u));
    line-height: 1.1;
    text-transform: none;
    white-space: nowrap;
  }

  .aviso {
    font-size: calc(20 * var(--u));
  }

  .qr {
    display: flex;
    flex: none;
    align-items: center;
    width: calc(560 * var(--u));
    background: var(--papel);
  }

  /* ------------------------------------------------------------ question */

  .pergunta {
    display: flex;
    flex-direction: column;
  }

  .topo {
    display: flex;
    flex: none;
    height: calc(140 * var(--u));
  }

  .rotulo {
    display: flex;
    flex: 1 1 0;
    align-items: center;
    padding: 0 calc(32 * var(--u));
    background: var(--violeta);
    font-size: calc(52 * var(--u));
    line-height: 0.95;
  }

  .relogio {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    gap: calc(12 * var(--u));
    min-width: calc(300 * var(--u));
    padding: 0 calc(24 * var(--u));
    background: var(--azul);
    color: var(--tinta);
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  .relogio.parado {
    background: var(--papel);
  }

  .tempo {
    font-size: calc(160 * var(--u));
    line-height: 0.8;
  }

  .resto {
    font-size: calc(96 * var(--u));
    line-height: 0.8;
  }

  .palavra {
    font-size: calc(48 * var(--u));
  }

  .esgotado {
    max-width: calc(260 * var(--u));
    font-size: calc(70 * var(--u));
    line-height: 0.85;
  }

  .trilho {
    flex: none;
    height: calc(14 * var(--u));
    background: var(--tinta-3);
  }

  .trilho div {
    height: 100%;
    background: var(--azul);
    transform-origin: left;
    transition: transform 0.2s linear;
  }

  .enunciado {
    flex: 1 1 0;
    min-height: 0;
    margin: calc(20 * var(--u)) calc(32 * var(--u));
    overflow: hidden;
  }

  .enunciado p {
    font-size: calc(60 * var(--u));
    font-weight: 700;
    line-height: 1.15;
    overflow-wrap: break-word;
  }

  .alternativas {
    display: grid;
    flex: none;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-rows: calc(160 * var(--u));
  }

  .alternativas.duas {
    grid-auto-rows: calc(220 * var(--u));
  }

  .alternativas li {
    display: flex;
    align-items: center;
    gap: calc(20 * var(--u));
    padding: calc(12 * var(--u)) calc(24 * var(--u));
    font-size: calc(72 * var(--u));
  }

  .alternativas li:only-child {
    grid-column: 1 / -1;
  }

  .caixa {
    display: flex;
    flex: 1 1 0;
    align-items: center;
    height: 100%;
    min-width: 0;
    overflow: hidden;
  }

  .caixa span {
    width: 100%;
    font-size: calc(36 * var(--u));
    font-weight: 700;
    line-height: 1.15;
    overflow-wrap: break-word;
  }

  /* ------------------------------------------------------------ reveal */

  .revelacao {
    display: flex;
  }

  .resposta {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    min-width: 0;
  }

  .resposta .rotulo {
    flex: none;
    height: calc(80 * var(--u));
    font-size: calc(36 * var(--u));
  }

  .enunciado.curto {
    flex: none;
    height: calc(128 * var(--u));
    margin: calc(12 * var(--u)) calc(24 * var(--u));
  }

  .enunciado.curto p {
    font-size: calc(36 * var(--u));
  }

  .contagem {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    min-height: 0;
  }

  .contagem li {
    position: relative;
    display: flex;
    flex: 1 1 0;
    align-items: center;
    gap: calc(16 * var(--u));
    min-height: 0;
    padding: calc(6 * var(--u)) calc(24 * var(--u)) calc(14 * var(--u));
    font-size: calc(46 * var(--u));
  }

  .outra {
    background: var(--tinta-2);
  }

  .outra:nth-child(even) {
    background: var(--tinta-3);
  }

  .contagem .caixa span {
    font-size: calc(28 * var(--u));
  }

  .marcada {
    display: flex;
    flex: none;
    align-items: center;
    gap: calc(6 * var(--u));
    padding: calc(4 * var(--u)) calc(10 * var(--u));
    background: var(--papel);
    color: var(--tinta);
    font-size: calc(26 * var(--u));
    font-weight: 700;
  }

  .numero {
    flex: none;
    min-width: calc(76 * var(--u));
    text-align: right;
    font-size: calc(64 * var(--u));
    line-height: 0.9;
    font-variant-numeric: tabular-nums;
  }

  /* How many chose each one, drawn along the foot of its row. */
  .parte {
    position: absolute;
    bottom: 0;
    left: 0;
    height: calc(10 * var(--u));
    background: currentColor;
  }

  .placar {
    display: flex;
    flex: none;
    flex-direction: column;
    width: calc(360 * var(--u));
    background: var(--indigo);
  }

  .placar h2 {
    padding: calc(20 * var(--u)) calc(20 * var(--u)) calc(12 * var(--u));
    font-size: calc(64 * var(--u));
  }

  .placar p {
    padding: 0 calc(20 * var(--u));
    font-size: calc(28 * var(--u));
    font-weight: 700;
  }

  .placar li {
    display: flex;
    align-items: center;
    gap: calc(12 * var(--u));
    min-height: calc(100 * var(--u));
    padding: calc(6 * var(--u)) calc(20 * var(--u));
    border-top: var(--linha) solid var(--papel);
    font-size: calc(30 * var(--u));
    font-weight: 700;
    line-height: 1.15;
  }

  .placar .lugar {
    flex: none;
    min-width: calc(56 * var(--u));
    font-size: calc(52 * var(--u));
  }

  /* Two lines at most: a long nickname shrinks. */
  .placar .nick {
    height: calc(76 * var(--u));
  }

  .placar .nick span {
    font-size: calc(30 * var(--u));
  }

  .placar .pontos {
    flex: none;
    font-variant-numeric: tabular-nums;
  }

  /* ------------------------------------------------------------ podium */

  .podio {
    display: flex;
    flex-direction: column;
  }

  .faixa {
    flex: none;
    padding: calc(16 * var(--u)) calc(36 * var(--u)) calc(8 * var(--u));
    background: var(--violeta);
    font-size: calc(110 * var(--u));
    line-height: 0.95;
  }

  .podio ol {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    justify-content: center;
    min-height: 0;
    /* Each line takes its share of the room left, however many are tied. */
    --linha-podio: calc(min(150, 570 / var(--n)) * var(--u));
  }

  .podio li {
    display: flex;
    flex: none;
    align-items: center;
    gap: calc(24 * var(--u));
    height: var(--linha-podio);
    padding: 0 calc(36 * var(--u));
    background: var(--tinta-2);
    font-size: calc(var(--linha-podio) * 0.42);
    font-weight: 700;
    line-height: 1.1;
  }

  .podio li:nth-child(even) {
    background: var(--tinta-3);
  }

  .podio li.primeiro {
    background: var(--azul);
    color: var(--tinta);
  }

  .podio li.primeiro + li.primeiro {
    border-top: var(--linha) solid var(--tinta);
  }

  .podio .lugar {
    flex: none;
    width: 2em;
    font-size: calc(var(--linha-podio) * 0.66);
  }

  /* One line: a long nickname shrinks. */
  .podio .nick span {
    width: auto;
    font-size: calc(var(--linha-podio) * 0.42);
    white-space: nowrap;
  }

  .podio .pontos {
    flex: none;
    font-variant-numeric: tabular-nums;
  }

  .vazio {
    padding: calc(36 * var(--u));
    font-size: calc(72 * var(--u));
  }

  .espera {
    display: flex;
    align-items: center;
    justify-content: center;
  }
</style>
