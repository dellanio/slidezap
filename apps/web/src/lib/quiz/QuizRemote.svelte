<!--
  The quiz on the phone of the presenter: one main button that always is the next step, the head
  counts and the ranking. The right answer only shows here once it has been revealed to all.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { QuizRemoteMessage } from '@slidezap/protocol';
  import { quizText } from '#lib/i18n/quiz/index.ts';
  import { remote } from '#lib/i18n/remote/index.ts';
  import { tapFilter } from '#lib/remote/tap.ts';
  import Botao from '#lib/ui/Botao.svelte';
  import Dialogo from '#lib/ui/Dialogo.svelte';
  import Icone from '#lib/ui/Icone.svelte';
  import { countdown } from './countdown.svelte.ts';
  import Marca from './Marca.svelte';
  import { sayCue } from './say.ts';
  import { cueOf, secondsLeft, type QuizView } from './state.ts';
  import './quiz.css';

  interface Props {
    view: QuizView;
    pollOpen: boolean;
    live: boolean;
    screenOffline: boolean;
    send: (message: QuizRemoteMessage) => boolean;
    /** Back to the controls of the slides; the quiz goes on. */
    onclose: () => void;
  }

  let { view, pollOpen, live, screenOffline, send, onclose }: Props = $props();

  const t = $derived(quizText());
  const accept = tapFilter();
  const clock = countdown(() => view);
  const left = $derived(secondsLeft(clock.ms));
  const question = $derived(view.question);
  const result = $derived(view.phase === 'revealed' ? view.result : null);
  const open = $derived(view.phase === 'question' || view.phase === 'paused');
  const asking = $derived(open || view.phase === 'closed');

  let confirm = $state<'reveal' | 'leave' | null>(null);
  let dialog = $state(false);

  function ask(what: 'reveal' | 'leave'): void {
    confirm = what;
    dialog = true;
  }

  // A confirmation about something that already happened closes by itself.
  $effect(() => {
    const over = (confirm === 'reveal' && !asking) || (confirm === 'leave' && view.phase === 'off');
    if (over) dialog = false;
  });
  $effect(() => {
    if (!dialog) untrack(() => (confirm = null));
  });

  /** Any two commands closer than a double tap count once. */
  function command(message: QuizRemoteMessage): void {
    if (accept('quiz', performance.now())) send(message);
  }

  const main = $derived.by(() => {
    switch (view.phase) {
      case 'off':
        return { label: t.start, run: () => command({ type: 'quizStart' }), held: pollOpen };
      case 'lobby':
        return { label: t.openFirst, run: () => command({ type: 'quizNext' }) };
      case 'question':
      case 'paused':
        return {
          label: t.reveal,
          run: () => (left > 0 ? ask('reveal') : command({ type: 'quizReveal' })),
        };
      case 'closed':
        return { label: t.reveal, run: () => command({ type: 'quizReveal' }) };
      case 'revealed':
        return {
          label: view.round < view.rounds ? t.openNext : t.toPodium,
          run: () => command({ type: 'quizNext' }),
        };
      case 'podium':
        return { label: t.leave, run: () => ask('leave') };
    }
  });

  const cue = $derived(cueOf(view, clock.ms));
  const key = $derived(`${cue} ${view.round}`);
  let said = $state('');
  $effect(() => {
    void key;
    const words = t;
    untrack(() => (said = sayCue(words, view, cue)));
  });
</script>

<div class="quiz-remoto">
  <header>
    <div class="onde">
      <h2>{t.title}</h2>
      <p>
        {view.round > 0 && view.phase !== 'podium'
          ? t.questionOf(view.round, view.rounds)
          : view.phase === 'podium'
            ? t.podium
            : t.questionCount(view.rounds)}
      </p>
    </div>
    <button type="button" class="slides" onclick={onclose}>
      <Icone nome="tela" />
      {t.backToSlides}
    </button>
  </header>

  {#if !live}
    <p class="aviso" role="status">{remote().reconnecting}</p>
  {/if}
  {#if screenOffline}
    <p class="aviso" role="alert"><Icone nome="alerta" />{remote().screenOffline}</p>
  {/if}
  {#if view.phase !== 'off'}
    <p class="contadores">
      <span>{t.playerCount(view.players)}</span>
      {#if asking || result}<span>{t.answerCount(view.answers)}</span>{/if}
    </p>
  {/if}

  <!-- svelte-ignore a11y_no_noninteractive_tabindex (a scrolling area has to take focus) -->
  <section class="meio" aria-label={t.status} tabindex="0">
    {#if view.phase === 'off'}
      <p>{t.intro}</p>
      {#if pollOpen}<p class="alerta" role="status">{t.pollBlocks}</p>{/if}
    {:else if view.phase === 'lobby'}
      <p>{t.waitPlayers}</p>
    {:else if view.phase === 'podium'}
      {#if view.podium?.length}
        <ol class="placar">
          {#each view.podium as line (line.nick)}
            <li>
              <b>{t.place(line.place)}</b><span>{line.nick}</span><span>
                {t.points(line.score)}
              </span>
            </li>
          {/each}
        </ol>
      {:else if view.podium}
        <p>{t.noPodium}</p>
      {/if}
    {:else if result}
      <p class="enunciado">{result.question}</p>
      <ul class="alternativas">
        {#each result.options as option, i (i)}
          <li class={i === result.correct ? `quiz-op${i}` : 'outra'}>
            <Marca index={i} />
            <span class="texto">{option}</span>
            {#if i === result.correct}
              <span class="certa"><Icone nome="check" />{t.right}</span>
            {/if}
            <b>
              {result.counts[i] ?? 0}<span class="visualmente-oculto">
                {t.answerCount(result.counts[i] ?? 0)}
              </span>
            </b>
          </li>
        {/each}
      </ul>
      <h3>{t.ranking}</h3>
      {#if view.top?.length}
        <ol class="placar">
          {#each view.top as line (line.nick)}
            <li>
              <b>{t.place(line.place)}</b><span>{line.nick}</span><span>
                {t.points(line.score)}
              </span>
            </li>
          {/each}
        </ol>
      {:else if view.top}
        <p>{t.noScores}</p>
      {/if}
    {:else if question}
      <p class="relogio" role="timer" aria-label={t.timeLeft}>
        {#if view.phase === 'closed' || left === 0}
          <b class="titulo">{t.timeUp}</b>
        {:else}
          <b class="titulo">{left}</b>
          <span>{question.paused ? t.paused : t.secondsLeft(left)}</span>
        {/if}
      </p>
      <p class="enunciado">{question.question}</p>
      <ul class="alternativas">
        {#each question.options as option, i (i)}
          <li class="outra"><Marca index={i} /><span class="texto">{option}</span></li>
        {/each}
      </ul>
    {/if}
  </section>

  <footer>
    <button
      type="button"
      class="principal"
      disabled={!live || (main && 'held' in main && main.held)}
      onclick={() => main?.run()}
    >
      {main?.label}
    </button>
    {#if view.phase !== 'off' && view.phase !== 'podium'}
      <div class="linha">
        {#if open}
          <button
            type="button"
            disabled={!live}
            onclick={() => command({ type: 'quizPause', on: view.phase === 'question' })}
          >
            <Icone nome={view.phase === 'paused' ? 'play' : 'pausa'} />
            {view.phase === 'paused' ? t.resume : t.pause}
          </button>
        {/if}
        <button type="button" disabled={!live} onclick={() => ask('leave')}>
          <Icone nome="x" />
          {t.leave}
        </button>
      </div>
    {/if}
  </footer>

  <p class="visualmente-oculto" aria-live="polite">{said}</p>
</div>

<div data-theme="escura">
  <Dialogo titulo={confirm === 'reveal' ? t.revealTitle : t.leaveTitle} bind:aberto={dialog}>
    <div class="quiz-confirma">
      <Botao
        disabled={!live}
        onclick={() => {
          command({ type: confirm === 'reveal' ? 'quizReveal' : 'quizEnd' });
          dialog = false;
        }}
      >
        {confirm === 'reveal' ? t.revealConfirm : t.leaveConfirm}
      </Botao>
      <p>{confirm === 'reveal' ? t.revealWarning(Math.max(1, left)) : t.leaveWarning}</p>
    </div>
  </Dialogo>
</div>

<style>
  .quiz-remoto {
    position: fixed;
    inset: 0;
    display: grid;
    grid-template-rows: auto auto auto auto minmax(0, 1fr) auto;
    grid-template-columns: minmax(0, 1fr);
    height: 100dvh;
    overflow: hidden;
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
      env(safe-area-inset-left);
    background: var(--tinta);
    color: var(--papel);
    touch-action: manipulation;
  }

  header {
    display: flex;
    grid-row: 1;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px 6px 16px;
    background: var(--violeta);
  }

  .onde {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 10px;
  }

  h2 {
    font-size: 32px;
  }

  .onde p {
    font-size: 16px;
    font-weight: 700;
  }

  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: var(--toque);
    padding: 4px 10px;
    border: 0;
    font-weight: 700;
    line-height: 1.15;
    text-align: center;
  }

  button:focus-visible {
    outline-offset: -7px;
    box-shadow: inset 0 0 0 10px var(--papel);
  }

  button:active:not(:disabled) {
    filter: brightness(0.8);
  }

  .slides {
    flex: none;
    background: var(--tinta-2);
    font-size: 15px;
  }

  .aviso {
    display: flex;
    grid-row: 2;
    align-items: center;
    gap: 8px;
    padding: 4px 16px;
    background: var(--papel);
    color: var(--tinta);
    font-size: 15px;
    font-weight: 700;
    line-height: 1.2;
  }

  .aviso + .aviso {
    grid-row: 3;
  }

  .contadores {
    display: flex;
    grid-row: 4;
    flex-wrap: wrap;
    gap: 2px 20px;
    padding: 6px 16px;
    background: var(--tinta-2);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .meio {
    grid-row: 5;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding-bottom: 8px;
  }

  .meio:focus-visible {
    outline-offset: -4px;
  }

  .meio > p,
  h3 {
    padding: 8px 16px 0;
  }

  .alerta {
    margin-top: 8px;
    padding-bottom: 8px;
    background: var(--indigo);
    font-weight: 700;
  }

  .relogio {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }

  .relogio b {
    font-size: 48px;
    line-height: 0.9;
    font-variant-numeric: tabular-nums;
  }

  .enunciado {
    font-weight: 700;
    line-height: 1.3;
    overflow-wrap: break-word;
  }

  .alternativas {
    margin-top: 8px;
  }

  .alternativas li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 16px;
    font-size: 16px;
    line-height: 1.25;
  }

  .outra {
    background: var(--tinta-2);
  }

  .outra:nth-child(even) {
    background: var(--tinta-3);
  }

  .texto {
    flex: 1 1 0;
    overflow-wrap: break-word;
  }

  .certa {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
    padding: 1px 6px;
    background: var(--papel);
    color: var(--tinta);
    font-size: 15px;
    font-weight: 700;
  }

  .placar li {
    display: flex;
    align-items: baseline;
    gap: 10px;
    margin-top: 4px;
    padding: 4px 16px;
    background: var(--tinta-2);
  }

  .placar li b {
    flex: none;
    min-width: 2.2em;
  }

  .placar li span:nth-of-type(1) {
    flex: 1 1 0;
    overflow-wrap: anywhere;
  }

  .placar li span:nth-of-type(2) {
    flex: none;
    font-size: 15px;
  }

  footer {
    display: flex;
    grid-row: 6;
    flex-direction: column;
  }

  .principal {
    min-height: clamp(72px, 14dvh, 120px);
    background: var(--azul);
    color: var(--tinta);
    font-size: clamp(22px, 7vw, 28px);
  }

  .principal:disabled {
    background: var(--tinta-3);
    color: var(--lilas-texto);
  }

  .linha {
    display: grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
  }

  .linha button {
    min-height: 56px;
    background: var(--tinta-3);
    font-size: 16px;
  }

  .linha button + button {
    background: var(--tinta-2);
  }

  .linha button:disabled {
    color: var(--lilas-texto);
  }

  .quiz-confirma {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .quiz-confirma p {
    margin-bottom: min(40px, 6dvh);
  }

  @media (orientation: landscape) and (max-height: 540px) {
    .quiz-remoto {
      grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
    }

    header,
    .aviso,
    .contadores {
      grid-column: 1 / -1;
    }

    .meio {
      grid-row: 5 / 7;
      grid-column: 1;
    }

    footer {
      grid-row: 5 / 7;
      grid-column: 2;
    }

    .principal {
      flex: 1;
      min-height: 72px;
    }
  }
</style>
