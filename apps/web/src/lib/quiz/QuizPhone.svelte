<!--
  The quiz on a phone of the audience: a nickname, large buttons, and what became of the answer.
  Nobody sees the score of another before the podium. Whoever does not want to play closes it and
  keeps following the slides.
-->
<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { QUIZ_LIMITS, type QuizAudienceMessage } from '@slidezap/protocol';
  import { quizText } from '#lib/i18n/quiz/index.ts';
  import Botao from '#lib/ui/Botao.svelte';
  import Campo from '#lib/ui/Campo.svelte';
  import Icone from '#lib/ui/Icone.svelte';
  import { countdown } from './countdown.svelte.ts';
  import Marca from './Marca.svelte';
  import { sayCue } from './say.ts';
  import { cueOf, secondsLeft, type QuizRefusal, type QuizView } from './state.ts';
  import './quiz.css';

  /** How long a nickname or an answer waits for the room before the person is told. */
  const WAIT_MS = 6000;

  interface Props {
    view: QuizView;
    /** The socket is open: over plain HTTP nobody plays. */
    live: boolean;
    /** The person went back to the slides. */
    minimised: boolean;
    onminimise: (minimised: boolean) => void;
    send: (message: QuizAudienceMessage) => boolean;
  }

  let { view, live, minimised, onminimise, send }: Props = $props();

  const t = $derived(quizText());
  const clock = countdown(() => view);
  const left = $derived(secondsLeft(clock.ms));
  const question = $derived(view.question);
  const result = $derived(view.phase === 'revealed' ? view.result : null);

  // ---------------------------------------------------------------- the nickname

  let nick = $state('');
  let joining = $state(false);
  let problem = $state<QuizRefusal | 'failed' | null>(null);
  let joinTimer: ReturnType<typeof setTimeout> | undefined;
  /** Refusals from before this component was on the page were already shown. */
  let refusals = untrack(() => view.refusal?.count ?? 0);

  const problemText = $derived(
    problem === null
      ? undefined
      : {
          taken: t.nickTaken,
          invalid: t.nickInvalid,
          blocked: t.nickBlocked,
          full: t.quizFull,
          failed: t.joinFailed,
        }[problem],
  );

  function stopJoining(): void {
    joining = false;
    clearTimeout(joinTimer);
  }

  $effect(() => {
    const refusal = view.refusal;
    if (!refusal || refusal.count === refusals) return;
    refusals = refusal.count;
    stopJoining();
    problem = refusal.reason;
  });

  $effect(() => {
    if (view.me) untrack(stopJoining);
  });

  function join(event: SubmitEvent): void {
    event.preventDefault();
    if (joining) return;
    const chosen = nick.trim().replace(/\s+/g, ' ');
    const length = [...chosen].length;
    if (length < QUIZ_LIMITS.minNick || length > QUIZ_LIMITS.maxNick) {
      problem = 'invalid';
      return;
    }
    if (!live || !send({ type: 'quizJoin', nick: chosen })) {
      problem = 'failed';
      return;
    }
    problem = null;
    joining = true;
    joinTimer = setTimeout(() => {
      joining = false;
      problem = 'failed';
    }, WAIT_MS);
  }

  // ---------------------------------------------------------------- the answer

  let sent = $state<{ round: string; choice: number } | null>(null);
  let lost = $state(false);
  let answerTimer: ReturnType<typeof setTimeout> | undefined;

  // Each word of the room about a question replaces what was only hoped for.
  $effect(() => {
    void view.question;
    untrack(() => {
      clearTimeout(answerTimer);
      sent = null;
      lost = false;
    });
  });

  const chosen = $derived(
    question?.mine ?? (question && sent?.round === question.id ? sent.choice : null),
  );
  const open = $derived(view.phase === 'question' && left > 0 && live && chosen === null);

  function answer(choice: number): void {
    if (!open || !question) return;
    const round = question.id;
    if (!send({ type: 'quizAnswer', round, choice })) return;
    sent = { round, choice };
    lost = false;
    answerTimer = setTimeout(() => {
      sent = null;
      lost = true;
    }, WAIT_MS);
  }

  const status = $derived.by(() => {
    if (!question) return '';
    if (question.mine !== null) return view.phase === 'closed' ? t.answered : t.registered;
    if (sent) return t.sending;
    if (view.phase === 'closed' || (view.phase === 'question' && left === 0)) return t.notAnswered;
    if (view.phase === 'paused') return t.pausedHint;
    return lost ? t.notSent : t.answerHint;
  });

  const verdict = $derived.by(() => {
    const mine = result?.mine;
    if (!result || !mine) return null;
    if (mine.choice === null) return { kind: 'skipped', title: t.youSkipped, points: 0 };
    return mine.choice === result.correct
      ? { kind: 'right', title: t.youGotIt, points: mine.points }
      : { kind: 'wrong', title: t.youMissed, points: 0 };
  });

  // ---------------------------------------------------------------- reading and focus

  const cue = $derived(cueOf(view, clock.ms));
  const key = $derived(`${cue} ${view.round}`);
  let said = $state('');
  $effect(() => {
    void key;
    const words = t;
    untrack(() => {
      const heard = sayCue(words, view, cue);
      said = verdict ? `${verdict.title} ${words.gained(verdict.points)}. ${heard}` : heard;
    });
  });

  let heading = $state<HTMLElement>();
  let back = $state<HTMLButtonElement>();

  // When what was focused leaves the page, the focus goes to what took its place.
  const scene = $derived(
    `${view.phase === 'paused' ? 'question' : view.phase} ${view.round} ${view.me !== null}`,
  );
  $effect(() => {
    void scene;
    untrack(() => {
      if (minimised) return;
      window.scrollTo(0, 0);
      void tick().then(() => {
        if (document.activeElement === document.body) heading?.focus({ preventScroll: true });
      });
    });
  });

  async function toggle(next: boolean): Promise<void> {
    onminimise(next);
    await tick();
    (next ? back : heading)?.focus({ preventScroll: true });
  }

  onMount(() => () => {
    clearTimeout(joinTimer);
    clearTimeout(answerTimer);
  });
</script>

{#snippet places(lines: readonly { place: number; nick: string; score: number }[])}
  <ol class="lugares">
    {#each lines as line (line.nick)}
      <li class={{ eu: line.nick === view.me?.nick }}>
        <b class="titulo">{t.place(line.place)}</b>
        <span class="nick">{line.nick}{line.nick === view.me?.nick ? ` (${t.you})` : ''}</span>
        <span>{t.points(line.score)}</span>
      </li>
    {/each}
  </ol>
{/snippet}

{#snippet answers()}
  {#if result}
    <h2 class="sub">{t.rightAnswer}</h2>
    <p class="texto-pergunta">{result.question}</p>
    <ul class="revelado">
      {#each result.options as option, i (i)}
        <li class={i === result.correct ? `quiz-op${i}` : 'outra'}>
          <Marca index={i} />
          <span class="texto">
            {option}
            {#if i === result.correct}
              <span class="etiqueta"><Icone nome="check" />{t.right}</span>
            {/if}
            {#if result.mine?.choice === i}
              <span class="etiqueta">{t.yourAnswer}</span>
            {/if}
          </span>
          <b>
            {result.counts[i] ?? 0}<span class="visualmente-oculto">
              {t.answerCount(result.counts[i] ?? 0)}
            </span>
          </b>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#if minimised}
  <button type="button" class="quiz-voltar" bind:this={back} onclick={() => void toggle(false)}>
    <b>{t.inProgress}</b>
    <span>{t.backToQuiz}<Icone nome="seta-direita" /></span>
  </button>
{:else}
  <main class="quiz-celular">
    {#if view.phase === 'podium'}
      <h1 tabindex="-1" bind:this={heading}>{t.podium}</h1>
      {#if view.podium?.length}
        {@render places(view.podium)}
      {:else if view.podium}
        <p class="linha">{t.noPodium}</p>
      {/if}
      {#if view.me && view.me.place !== null}
        <p class="posicao">{t.finalStanding(view.me.place, view.me.score)}</p>
      {/if}
    {:else if !view.me}
      <h1 tabindex="-1" bind:this={heading}>{t.pickNick}</h1>
      {#if view.phase === 'question' || view.phase === 'paused'}
        <p class="linha forte">{t.joinNow}</p>
      {/if}
      <form onsubmit={join} novalidate>
        <Campo
          rotulo={t.nickLabel}
          dica={t.nickHint}
          erro={problemText}
          bind:valor={nick}
          maxlength={QUIZ_LIMITS.maxNick}
          autocomplete="off"
          autocapitalize="words"
          spellcheck="false"
        />
        <Botao type="submit" disabled={!live}>{joining ? t.joining : t.join}</Botao>
      </form>
      <p class="linha">{t.noPrize}</p>
      {@render answers()}
    {:else if result}
      <div class={['veredito', verdict?.kind]}>
        <Icone nome={verdict?.kind === 'right' ? 'check' : 'x'} tamanho="48px" />
        <h1 tabindex="-1" bind:this={heading}>{verdict?.title ?? t.rightAnswer}</h1>
        {#if verdict}<p class="ganho titulo">{t.gained(verdict.points)}</p>{/if}
      </div>
      {#if view.me.place !== null}
        <p class="posicao">{t.standing(view.me.place, view.me.score)}</p>
      {/if}
      {@render answers()}
      <p class="linha">{t.waitNext}</p>
    {:else if view.phase !== 'lobby' && question}
      <div class="relogio">
        <p>{t.questionOf(view.round, view.rounds)}</p>
        <p class="tempo" role="timer" aria-label={t.timeLeft}>
          {#if view.phase === 'closed' || left === 0}
            {t.timeUp}
          {:else if view.phase === 'paused'}
            {t.paused} · <b class="titulo">{left}</b>
          {:else}
            <b class="titulo">{left}</b>
          {/if}
        </p>
        <div class="trilho" aria-hidden="true">
          <div style:transform="scaleX({clock.ms / (question.seconds * 1000)})"></div>
        </div>
      </div>
      <h1 class="texto-pergunta" tabindex="-1" bind:this={heading}>{question.question}</h1>
      <div class="opcoes" role="group" aria-label={t.options}>
        {#each question.options as option, i (i)}
          <button
            type="button"
            class={['quiz-op' + i, { escolhida: chosen === i, apagada: !open && chosen !== i }]}
            aria-pressed={chosen === i}
            aria-disabled={!open}
            onclick={() => answer(i)}
          >
            <Marca index={i} />
            <span class="texto">
              {option}
              {#if chosen === i}
                <span class="etiqueta"><Icone nome="check" />{t.yourAnswer}</span>
              {/if}
            </span>
          </button>
        {/each}
      </div>
      <p class="linha forte" role="status">{status}</p>
    {:else}
      <h1 tabindex="-1" bind:this={heading}>{t.ready}</h1>
      <p class="linha forte">{t.youAre(view.me.nick)}</p>
      <p class="linha">
        {view.phase === 'lobby' && view.me.place === null ? t.waitFirst : t.waitNext}
      </p>
      <p class="linha">{t.questionCount(view.rounds)}. {t.noPrize}</p>
    {/if}

    <button type="button" class="ver-slides" onclick={() => void toggle(true)}>
      <Icone nome="tela" />
      {t.seeSlides}
    </button>
    <p class="visualmente-oculto" aria-live="polite">{said}</p>
  </main>
{/if}

<style>
  .quiz-celular {
    display: flex;
    flex: none;
    flex-direction: column;
    min-height: calc(100vh - 49px);
    min-height: calc(100dvh - 49px);
  }

  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-height: var(--toque);
    padding: 8px 16px;
    border: 0;
    font-weight: 700;
    line-height: 1.25;
  }

  button:focus-visible {
    outline-offset: -7px;
    box-shadow: inset 0 0 0 10px var(--papel);
  }

  h1 {
    padding: 16px 16px 12px;
    background: var(--violeta);
    color: var(--papel);
    font-size: clamp(44px, 13vw, 62px);
    line-height: 0.88;
  }

  h1:focus-visible {
    outline-offset: -7px;
  }

  h2.sub {
    padding: 16px 16px 6px;
    font-size: 28px;
  }

  .linha {
    padding: 12px 16px 0;
  }

  .forte,
  .posicao {
    font-weight: 700;
  }

  .posicao {
    padding: 14px 16px;
    background: var(--leitura-leve);
    font-size: 19px;
  }

  form {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px 0;
  }

  .relogio {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 2px 12px;
    background: var(--azul);
    color: var(--tinta);
    font-weight: 700;
  }

  .relogio p {
    padding: 6px 16px;
  }

  .tempo {
    display: flex;
    align-items: center;
    gap: 6px;
    font-variant-numeric: tabular-nums;
  }

  .tempo b {
    min-width: 1.4em;
    text-align: right;
    font-size: 48px;
    line-height: 0.9;
  }

  .trilho {
    width: 100%;
    height: 8px;
    background: var(--tinta);
  }

  .trilho div {
    height: 100%;
    background: var(--papel);
    transform-origin: left;
    transition: transform 0.2s linear;
  }

  h1.texto-pergunta {
    background: var(--leitura-fundo);
    color: var(--leitura-texto);
    font: 700 22px/1.3 var(--fonte-texto);
    text-transform: none;
    letter-spacing: 0;
    overflow-wrap: break-word;
  }

  p.texto-pergunta {
    padding: 0 16px 10px;
    font-weight: 700;
    overflow-wrap: break-word;
  }

  .opcoes {
    display: flex;
    flex-direction: column;
  }

  .opcoes button {
    justify-content: flex-start;
    gap: 14px;
    min-height: 76px;
    font-size: 19px;
    text-align: left;
  }

  .opcoes button :global(.marca) {
    font-size: 34px;
  }

  .opcoes button:active:not([aria-disabled='true']) {
    filter: brightness(0.85);
  }

  .opcoes button[aria-disabled='true'] {
    cursor: default;
  }

  /* The frame of the chosen one: the reading colour, then the colour of the block again. */
  .opcoes .escolhida {
    box-shadow:
      inset 0 0 0 6px var(--tinta),
      inset 0 0 0 10px var(--papel);
  }

  /* The others step back in the colours of a disabled block, still readable. */
  .opcoes .apagada {
    background: var(--leitura-leve);
    color: var(--leitura-texto);
  }

  .texto {
    display: block;
    flex: 1 1 0;
    overflow-wrap: break-word;
  }

  .etiqueta {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-left: 6px;
    padding: 1px 6px;
    background: var(--papel);
    color: var(--tinta);
    font-size: 15px;
    font-weight: 700;
    white-space: nowrap;
  }

  .veredito {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    padding: 20px 16px 16px;
    background: var(--indigo);
    color: var(--papel);
  }

  .veredito h1 {
    padding: 0;
    background: none;
    color: inherit;
  }

  .veredito.right {
    background: var(--azul);
    color: var(--tinta);
  }

  .ganho {
    font-size: 56px;
    line-height: 0.95;
  }

  .revelado li,
  .lugares li {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 16px;
  }

  .revelado :global(.marca) {
    font-size: 26px;
  }

  .outra {
    background: var(--leitura-leve);
    border-bottom: 2px solid var(--leitura-fundo);
  }

  .lugares li {
    border-bottom: var(--linha) solid var(--leitura-texto);
    font-weight: 700;
  }

  .lugares b {
    flex: none;
    min-width: 2.2em;
    font-size: 34px;
    line-height: 1;
  }

  .lugares .nick {
    flex: 1 1 0;
    overflow-wrap: anywhere;
  }

  .lugares .eu {
    background: var(--azul);
    color: var(--tinta);
  }

  .ver-slides {
    align-self: stretch;
    margin-top: auto;
    background: var(--botao-secundario-fundo);
    color: var(--papel);
  }

  .linha:last-of-type {
    padding-bottom: 14px;
  }

  .quiz-voltar {
    flex-wrap: wrap;
    justify-content: space-between;
    width: 100%;
    background: var(--azul);
    color: var(--tinta);
    text-align: left;
  }

  .quiz-voltar span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  @media (min-width: 760px) {
    .quiz-celular,
    .quiz-voltar {
      width: 100%;
      max-width: 720px;
      margin: 0 auto;
    }
  }
</style>
