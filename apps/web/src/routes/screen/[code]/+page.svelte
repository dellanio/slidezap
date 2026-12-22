<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { parseCode, type StageState, type Theme } from '@slidezap/protocol';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import { screen } from '#lib/i18n/screen/index.ts';
  import { createDeckKeeper, type OfflineStatus } from '#lib/offline/deck.ts';
  import { roomMemory } from '#lib/offline/memory.ts';
  import { keepScreen } from '#lib/offline/register.ts';
  import { slideStore } from '#lib/offline/store.ts';
  import { lazyQuiz, type QuizFeed } from '#lib/quiz/feed.svelte.ts';
  import { createRoomClient } from '#lib/rt/client.svelte.ts';
  import type { RoomClient } from '#lib/rt/types.ts';
  import { addBurst, land, noReactions } from '#lib/stage/flying.ts';
  import { loadFonts } from '#lib/stage/fonts.ts';
  import { dayAndMonth, imageUrl } from '#lib/stage/format.ts';
  import { keyAction } from '#lib/stage/keys.ts';
  import { followRoom, goAway, type Link } from '#lib/stage/link.ts';
  import { initialLocal, isPending, press, shownStage } from '#lib/stage/local.ts';
  import Mensagem from '#lib/stage/Mensagem.svelte';
  import { refuse } from '#lib/stage/notice.ts';
  import Palco from '#lib/stage/Palco.svelte';
  import { lazyStagePointer } from '#lib/stage/pointerLazy.ts';
  import { chooseTheme, chosenTheme, otherTheme, rememberTheme } from '#lib/stage/theme.ts';
  import { around, warmer } from '#lib/stage/warm.ts';
  import Botao from '#lib/ui/Botao.svelte';
  import Icone from '#lib/ui/Icone.svelte';

  /** Longer than it takes to notice a dead connection: after it the room is right. */
  const PENDING_LIMIT_MS = 25_000;
  const IDLE_MS = 2500;
  /** With reduced motion, how long the counter stays after the last reaction. */
  const COUNTER_MS = 5000;

  const t = $derived(screen());
  const parsed = parseCode(page.params.code ?? '');
  const code = parsed.ok ? parsed.code : '';

  const memory = roomMemory(code);
  const warm = warmer();
  const pointer = lazyStagePointer();

  let client = $state.raw<RoomClient<'screen'> | null>(null);
  let quiz = $state.raw<QuizFeed<typeof import('#lib/quiz/stage.ts')> | null>(null);
  let local = $state.raw(initialLocal);
  let link = $state<Link>('never');
  /** The stage a reload found on this computer, shown until the room answers. */
  let kept = $state.raw<StageState | null>(null);
  let offline = $state.raw<OfflineStatus | null>(null);
  /** The words about the stored slides, downloaded once there is something to say. */
  let Guardado = $state.raw<typeof import('#lib/stage/Guardado.svelte').default | null>(null);
  let keeper: ReturnType<typeof createDeckKeeper> | null = null;
  let floating = $state.raw(noReactions);
  /** What draws the reactions, downloaded with the first one. */
  let lane = $state.raw<typeof import('#lib/stage/Flutuantes.svelte').default | null>(null);
  /** The score of the poll, downloaded when a first one opens. */
  let score = $state.raw<typeof import('#lib/ui/Placar.svelte').default | null>(null);
  let reducedMotion = $state(false);
  let reconnections = $state(0);
  let idle = $state(true);
  let fullscreen = $state(false);
  /** The theme picked with `T` on this computer, over the one of the presentation. */
  let chosen = $state(chosenTheme(code));

  const phase = $derived(client?.phase ?? 'connecting');
  const room = $derived(client?.state ?? kept);
  const shown = $derived(room ? shownStage(local, room) : null);
  const slide = $derived(room?.deckImages.find((image) => image.n === shown?.slide));
  const ended = $derived(phase === 'ended' || room?.status === 'ended');
  // In these the talk is not on the wall: only words and, at most, a button.
  const away = $derived(ended || phase === 'replaced' || phase === 'notFound' || phase === 'gone');
  // In these this screen is done with the room, and keeps nothing of it.
  const over = $derived(away || phase === 'unauthorized');
  const deckId = $derived(room?.deckId);
  const theme: Theme | undefined = $derived(chosen ?? room?.theme);
  // A screen on its own, driven by its keys, shows its slides and not a quiz it cannot follow.
  const game = $derived(link === 'away' ? null : quiz?.ready);
  const playing = $derived(Boolean(game && game.store.view.phase !== 'off'));
  // In these something else has the wall, and a finger on the phone points at nothing.
  const covered = $derived(
    away || playing || Boolean(shown?.blackout) || Boolean(room?.qrExpanded),
  );

  $effect(() => {
    // Kept for the page where the PIN is typed, which knows no room yet.
    if (theme) rememberTheme(theme);
  });

  // Whatever changes the picture or its place takes the pointer with it.
  const scene = $derived(
    [shown?.slide, covered, room?.poll?.id, room?.poll?.open, phase === 'live'].join(),
  );
  $effect.pre(() => {
    void scene;
    untrack(() => pointer.clear());
  });

  function toPairing() {
    void goto(resolve(`/screen?c=${encodeURIComponent(code)}`), { replace: true });
  }

  onMount(() => {
    if (!code) {
      void goto(resolve('/screen'), { replace: true });
      return;
    }
    const next = createRoomClient('screen', code);
    client = next;
    const feed = lazyQuiz(next, () => import('#lib/quiz/stage.ts'));
    quiz = feed;

    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const followMotion = () => (reducedMotion = motion.matches);
    followMotion();
    motion.addEventListener('change', followMotion);

    const unpoint = next.on('pointer', (message) => {
      if (!covered) pointer.receive(message);
    });

    let counterTimer: ReturnType<typeof setTimeout> | undefined;
    const off = next.on('burst', (counts) => {
      // Reduced motion: no icon is drawn, every reaction goes to the counter.
      floating = addBurst(floating, counts, reducedMotion ? { max: 0 } : {});
      if (!reducedMotion) {
        // A load that fails is tried again with the next reaction.
        void import('#lib/stage/Flutuantes.svelte').then(
          (module) => (lane = module.default),
          () => {},
        );
        return;
      }
      clearTimeout(counterTimer);
      counterTimer = setTimeout(() => (floating = noReactions), COUNTER_MS);
    });

    // What was on the wall before a reload. Read before the room is asked for, and claimed
    // before joining it, which closes the screen of any other tab.
    const recall = memory
      .load()
      .then((found) => {
        if (!found) return;
        kept = found.state;
        local = found.local;
        if (found.away) link = 'away';
      })
      .then(memory.claim);

    let gone = false;
    void Promise.all([loadFonts(), recall]).then(() => {
      if (!gone) next.start();
    });

    return () => {
      gone = true;
      off();
      unpoint();
      pointer.clear();
      clearTimeout(counterTimer);
      motion.removeEventListener('change', followMotion);
      feed.stop();
      next.stop();
    };
  });

  // The room refused this browser: back to typing a PIN.
  $effect(() => {
    if (phase !== 'unauthorized') return;
    refuse(code);
    toPairing();
  });

  // Losing and regaining the connection, and each state the room sends while connected. A single
  // effect, so that the slide held on the wall is offered before it is compared with the room's.
  $effect(() => {
    const now = phase;
    const at = client?.state ?? null;
    const before = kept;
    untrack(() => {
      if (!client) return;
      const result = followRoom({ link, local }, now, at, before, offline?.stored ?? 0);
      link = result.link;
      local = result.local;
      for (const message of result.messages) client.send(message);
      if (result.reconnected) reconnections += 1;
      if (result.messages.length > 0) keeper?.retry();
    });
  });

  $effect(() => {
    if (phase !== 'live' || !isPending(local)) return;
    const timer = setTimeout(() => (local = initialLocal), PENDING_LIMIT_MS);
    return () => clearTimeout(timer);
  });

  // Asked again with each state while it failed to load.
  $effect(() => {
    if (!room?.poll?.open || untrack(() => score)) return;
    void import('#lib/ui/Placar.svelte').then(
      (module) => (score = module.default),
      () => {},
    );
  });

  // The neighbours are decoded ahead, so the next key shows its slide at once.
  $effect(() => {
    if (!room || !shown) return;
    const id = room.deckId;
    warm(around(room.deckImages, shown.slide).map((image) => imageUrl(id, image.h1920)));
  });

  // Every slide of the talk is stored on this computer as soon as the deck is known.
  $effect(() => {
    const id = deckId;
    // The development server has no service worker to serve them from.
    if (!id || over || import.meta.env.DEV) return;
    return untrack(() => {
      const images = room?.deckImages ?? [];
      const current = createDeckKeeper({
        store: slideStore(id),
        urls: images.map((image) => imageUrl(id, image.h1920)),
        current: () => shown?.slide ?? 1,
        shell: keepScreen,
        onStatus: (status) => {
          offline = status;
          // A load that fails is tried again with the next status.
          void import('#lib/stage/Guardado.svelte').then(
            (module) => (Guardado = module.default),
            () => {},
          );
          // The room hears how it ended. Offline this sends nothing, and reconnecting says it.
          if (status.phase !== 'saving' && link === 'live') {
            client?.send({ type: 'ready', cachedSlides: status.stored });
          }
        },
      });
      keeper = current;
      return () => {
        current.stop();
        keeper = null;
        offline = null;
      };
    });
  });

  // Once the room answers: it is the one this computer keeps from now on.
  const paired = $derived(client?.state?.deckId);
  $effect(() => {
    if (paired && !over) void memory.keepOnly(paired);
  });

  $effect(() => {
    if (!room || over) return;
    void memory.save({ state: room, local, away: link === 'away' });
  });

  $effect(() => {
    if (over) void memory.forget(untrack(() => deckId));
  });

  function toggleFullscreen() {
    const request = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen?.();
    void request?.catch(() => {});
  }

  function keydown(event: KeyboardEvent) {
    const action = keyAction(event);
    if (!action) return;
    if (action === 'fullscreen') return toggleFullscreen();
    if (action === 'theme') {
      chosen = otherTheme(theme);
      chooseTheme(code, chosen);
      return;
    }
    // Off stage the keys stay with the browser, so Space still presses the button shown.
    if (!client || !room || away) return;
    event.preventDefault();
    // A key before the room answers: the screen is on its own, and its slide counts.
    if (phase !== 'live') ({ link, local } = goAway({ link, local }, room));
    const result = press(local, action, room);
    local = result.local;
    // Without a connection this returns false, and the screen has already moved on its own.
    if (result.command) client.send(result.command);
  }

  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  function moved(event: PointerEvent) {
    // A browser can repeat the last position, with no movement, under a pointer nobody touched.
    if (event.type === 'pointermove' && !event.movementX && !event.movementY) return;
    idle = false;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => (idle = true), IDLE_MS);
  }
  $effect(() => () => clearTimeout(idleTimer));

  const title = $derived(
    [t.stageTitle, room?.title ?? code].filter(Boolean).join(' · ') + ' · SlideZap',
  );
  const announcement = $derived.by(() => {
    if (!room || !slide || ended) return '';
    const position = t.position(slide.n, room.totalSlides, slide.title);
    if (shown?.blackout) return `${t.blackout}. ${position}`;
    if (!room.poll) return position;
    return `${position}. ${room.poll.open ? t.pollOpen : t.pollClosed}`;
  });
</script>

<svelte:head>
  <title>{title}</title>
</svelte:head>

<svelte:window onkeydown={keydown} onpointermove={moved} onpointerdown={moved} />
<svelte:document onfullscreenchange={() => (fullscreen = document.fullscreenElement !== null)} />

{#snippet quizArea()}
  {#if game && room}
    <game.ui.View view={game.store.view} code={room.code} publicUrl={room.publicUrl} />
  {/if}
{/snippet}

{#snippet pairAgain()}
  <Botao onclick={toPairing}>{t.pairAgain}</Botao>
{/snippet}

<div class={['telao', { parado: idle }]} data-theme={theme}>
  {#if ended}
    <Mensagem
      titulo={t.endedTitle}
      texto={room?.linksUntil
        ? t.linksUntil(dayAndMonth(room.linksUntil, locale.current))
        : t.endedText}
    />
  {:else if phase === 'replaced'}
    <Mensagem titulo={t.replacedTitle} texto={t.replacedText} children={pairAgain} />
  {:else if phase === 'notFound'}
    <Mensagem titulo={t.missingTitle} texto={t.notFound} children={pairAgain} />
  {:else if phase === 'gone'}
    <Mensagem titulo={t.goneTitle} texto={t.gone} children={pairAgain} />
  {:else if room && slide && shown}
    <main>
      <h1 class="visualmente-oculto">{t.stageTitle}</h1>
      <Palco
        state={room}
        {slide}
        reconnecting={phase !== 'live'}
        reactions={floating.items}
        {lane}
        {score}
        extra={floating.extra}
        onlyCounter={reducedMotion}
        onlanded={(id) => (floating = land(floating, id))}
        attempt={reconnections}
        {pointer}
        quiz={playing ? quizArea : undefined}
      >
        {#snippet stored(onPaper)}
          {#if offline && Guardado}<Guardado status={offline} {idle} claro={onPaper} />{/if}
        {/snippet}
      </Palco>
      {#if shown.blackout}
        <div class="preta"></div>
      {/if}
    </main>
  {:else if phase === 'reconnecting'}
    <Mensagem titulo={t.reconnecting} texto={t.noConnection} />
  {:else}
    <Mensagem titulo={t.connecting} />
  {/if}

  <p class="visualmente-oculto" aria-live="polite">{announcement}</p>

  {#if !idle && !shown?.blackout}
    <button
      type="button"
      class="cheia"
      onclick={(event) => {
        // Otherwise a later Space would press the button again.
        event.currentTarget.blur();
        toggleFullscreen();
      }}
    >
      <Icone nome="tela-cheia" />
      {fullscreen ? t.leaveFullscreen : t.fullscreen}
    </button>
  {/if}
</div>

<style>
  .telao {
    position: fixed;
    inset: 0;
    overflow: hidden;
    background: var(--tinta);
    color: var(--papel);
    container-type: size;
  }

  .parado {
    cursor: none;
  }

  /* Pure black, the one colour outside the palette: nothing may glow on the wall. */
  .preta {
    position: absolute;
    inset: 0;
    background: #000;
  }

  .cheia {
    position: absolute;
    right: 8px;
    bottom: 8px;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: var(--toque);
    padding: 6px 14px;
    border: 0;
    background: var(--leitura-fundo);
    color: var(--leitura-texto);
    font-weight: 700;
  }

  /* Ink on the ink column would not show where the button begins. */
  .telao[data-theme='escura'] .cheia {
    background: var(--tinta-3);
  }
</style>
