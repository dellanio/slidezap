import { remainingMs, type QuizView } from './state.ts';

const TICK_MS = 200;

/** Time left of the question on screen, ticking only while it runs. Call while a component starts. */
export function countdown(view: () => QuizView) {
  let now = $state(performance.now());
  const running = $derived(view().phase === 'question' && view().question !== null);

  $effect(() => {
    if (!running) return;
    now = performance.now();
    const timer = setInterval(() => (now = performance.now()), TICK_MS);
    return () => clearInterval(timer);
  });

  return {
    get ms(): number {
      const { phase, question } = view();
      if (!question || phase === 'closed') return 0;
      return remainingMs(question, now);
    },
  };
}
