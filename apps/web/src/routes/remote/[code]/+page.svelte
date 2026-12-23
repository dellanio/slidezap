<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { parseCode, type ErrorCode } from '@slidezap/protocol';
  import { errors } from '#lib/i18n/errors/index.ts';
  import { remote } from '#lib/i18n/remote/index.ts';
  import { lazyQuiz, type QuizFeed } from '#lib/quiz/feed.svelte.ts';
  import Controle from '#lib/remote/Controle.svelte';
  import { takeSecret } from '#lib/remote/secret.ts';
  import { createWakeLock, type WakeProblem } from '#lib/remote/wakeLock.ts';
  import { createRoomClient } from '#lib/rt/client.svelte.ts';
  import type { RoomClient } from '#lib/rt/types.ts';
  import { loadFonts } from '#lib/stage/fonts.ts';
  import Mensagem from '#lib/stage/Mensagem.svelte';
  import { pair } from '#lib/stage/pair.ts';
  import Botao from '#lib/ui/Botao.svelte';

  const t = $derived(remote());
  const parsed = parseCode(page.params.code ?? '');
  const code = parsed.ok ? parsed.code : '';

  let client = $state.raw<RoomClient<'remote'> | null>(null);
  let quiz = $state.raw<QuizFeed<typeof import('#lib/quiz/remote.ts')> | null>(null);
  let pairError = $state<ErrorCode | 'network' | null>(null);
  let wakeWarning = $state<WakeProblem | null>(null);
  let wake: ReturnType<typeof createWakeLock> | undefined;
  /** Kept in memory only, to try again after a network failure. */
  let secret: string | null = null;
  let gone = false;

  const phase = $derived(client?.phase ?? 'connecting');
  const room = $derived(client?.state ?? null);
  // Only a room with a quiz ever says how many questions it has.
  const game = $derived(quiz?.ready?.store.view.rounds ? quiz.ready : null);
  const playing = $derived(Boolean(game && game.store.view.phase !== 'off'));
  /*
   * The quiz takes the screen of the phone when it starts, here or on a reload in the middle of
   * one, and leaves when it ends; in between the presenter can step back to the slides.
   */
  let onQuiz = $derived(playing);
  // Measured again with every state, which is when the client learns the server clock.
  const clockOffset = $derived(room && client ? client.now() - Date.now() : 0);

  const retriable = $derived(
    pairError === 'network' || pairError === 'rate_limited' || pairError === 'internal',
  );
  const pairErrorText = $derived.by(() => {
    switch (pairError) {
      case null:
        return undefined;
      case 'network':
        return t.pairOffline;
      case 'pin_invalid':
      case 'pin_expired':
        return t.pairExpired;
      case 'not_found':
        return t.missingText;
      case 'gone':
        return t.goneText;
      default:
        return errors()[pairError];
    }
  });

  async function join() {
    pairError = null;
    if (secret !== null) {
      const result = await pair({ code, kind: 'remote', secret });
      if (gone) return;
      if (!result.ok) {
        pairError = result.error;
        return;
      }
      secret = null;
    }
    await loadFonts();
    if (gone) return;
    const next = createRoomClient('remote', code);
    client = next;
    quiz = lazyQuiz(next, () => import('#lib/quiz/remote.ts'), { offered: true });
    next.start();
  }

  onMount(() => {
    // The plain method: the router warns about calls to the patched one, and keeps its state.
    secret = takeSecret(location, {
      state: history.state,
      replaceState: History.prototype.replaceState.bind(history),
    });
    wake = createWakeLock(
      { wakeLock: 'wakeLock' in navigator ? navigator.wakeLock : undefined, document },
      (problem) => (wakeWarning = problem),
      () => {
        if (wakeWarning === 'denied') wakeWarning = null;
      },
    );
    if (code) void join();
    else pairError = 'not_found';

    return () => {
      gone = true;
      wake?.release();
      quiz?.stop();
      client?.stop();
    };
  });
</script>

<svelte:head>
  <title>{[t.title, code].filter(Boolean).join(' · ')} · SlideZap</title>
</svelte:head>

<svelte:window onpointerdown={() => void wake?.hold()} />

{#snippet retry()}
  {#if retriable}
    <Botao onclick={() => void join()}>{t.retry}</Botao>
  {/if}
{/snippet}

{#snippet quizBar()}
  {#if game}
    <game.ui.Bar view={game.store.view} onopen={() => (onQuiz = true)} />
  {/if}
{/snippet}

{#if pairError}
  <Mensagem escura titulo={t.pairFailedTitle} texto={pairErrorText} children={retry} />
{:else if phase === 'ended' || room?.status === 'ended'}
  <Mensagem escura titulo={t.endedTitle} texto={t.endedText} />
{:else if phase === 'unauthorized'}
  <Mensagem escura titulo={t.unauthorizedTitle} texto={t.unauthorizedText} />
{:else if phase === 'replaced'}
  <Mensagem escura titulo={t.replacedTitle} texto={t.replacedText} />
{:else if phase === 'notFound'}
  <Mensagem escura titulo={t.missingTitle} texto={t.missingText} />
{:else if phase === 'gone'}
  <Mensagem escura titulo={t.goneTitle} texto={t.goneText} />
{:else if client && room}
  <main>
    <h1 class="visualmente-oculto">{t.title}</h1>
    {#if onQuiz && game}
      <game.ui.View
        view={game.store.view}
        pollOpen={room.poll?.open === true}
        live={phase === 'live'}
        screenOffline={Boolean(client.metrics?.screenPaired && !client.metrics.screenOnline)}
        send={(message) => client?.send(message) ?? false}
        onclose={() => (onQuiz = false)}
      />
    {:else}
      <Controle
        state={room}
        metrics={client.metrics}
        live={phase === 'live'}
        {clockOffset}
        send={(message) => client?.send(message) ?? false}
        {wakeWarning}
        ondismisswake={() => (wakeWarning = null)}
        quiz={game ? quizBar : undefined}
      />
    {/if}
  </main>
{:else}
  <Mensagem escura titulo={phase === 'reconnecting' ? t.reconnecting : t.connecting} />
{/if}
