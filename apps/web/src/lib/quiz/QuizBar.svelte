<!-- The way into the quiz from the controls of the slides, in a room that has one. -->
<script lang="ts">
  import { quizText } from '#lib/i18n/quiz/index.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import type { QuizView } from './state.ts';

  interface Props {
    view: QuizView;
    onopen: () => void;
  }

  let { view, onopen }: Props = $props();
  const t = $derived(quizText());
  const running = $derived(view.phase !== 'off');
</script>

<button type="button" class={['quiz-barra', { ligado: running }]} onclick={onopen}>
  <b>{running ? t.inProgress : t.title}</b>
  <span>{running ? t.backToQuiz : t.questionCount(view.rounds)}</span>
  <Icone nome="seta-direita" />
</button>

<style>
  .quiz-barra {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 48px;
    padding: 4px 16px;
    border: 0;
    background: var(--tinta-3);
    font-size: 16px;
    line-height: 1.15;
    text-align: left;
  }

  span {
    flex: 1;
    text-align: right;
    font-size: 15px;
  }

  .ligado {
    background: var(--violeta);
  }

  .quiz-barra:focus-visible {
    outline-offset: -7px;
    box-shadow: inset 0 0 0 10px var(--papel);
  }
</style>
