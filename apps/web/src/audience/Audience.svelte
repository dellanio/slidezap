<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import type { PublicLink, PublicSlide, ReactionKind, VoteChoice } from '@slidezap/protocol';
  import { audience } from '#lib/i18n/audience/index.ts';
  import { common } from '#lib/i18n/common/index.ts';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import { loadLayout } from '#lib/phone/load.ts';
  import type PhoneSlide from '#lib/phone/PhoneSlide.svelte';
  import type { QuizFeed } from '#lib/quiz/feed.svelte.ts';
  import type { RoomClient } from '#lib/rt/types.ts';
  import { PAGES } from '#lib/site/addresses.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Rodape from '#lib/ui/Rodape.svelte';
  import Selo from '#lib/ui/Selo.svelte';
  import LinksPage from './LinksPage.svelte';
  import LiveView from './LiveView.svelte';
  import MessageScreen from './MessageScreen.svelte';
  import PollView from './PollView.svelte';
  import SlideLinks from './SlideLinks.svelte';
  import TakeLinks from './TakeLinks.svelte';
  import { safeLinks, screenFor, slideImage, step, viewedSlide, zoomNews } from './view.ts';
  import type ZoomView from './Zoom.svelte';

  const REFUSAL_MS = 5000;
  const RETRY_MS = 3000;

  interface Props {
    /** Null when the address holds no valid room code. */
    client: RoomClient<'audience'> | null;
    /** The quiz, which only comes to life in a room that runs one. */
    quiz?: QuizFeed<typeof import('#lib/quiz/phone.ts')> | null;
  }

  let { client, quiz = null }: Props = $props();

  const t = $derived(audience());
  const c = $derived(common());

  const phase = $derived(client?.phase ?? 'notFound');
  const room = $derived(client?.state ?? null);
  const pushed = $derived(client?.pushed);
  const screen = $derived(screenFor(phase, room));
  const connected = $derived(phase === 'live' || phase === 'http');

  /** The slide the person went back to; null follows the presenter. */
  let chosen = $state<number | null>(null);
  const slide = $derived(room ? viewedSlide(room, chosen) : undefined);
  /** A vote is about what the presenter is showing, wherever the person had gone back to. */
  const liveSlide = $derived(room ? viewedSlide(room, null) : undefined);
  $effect(() => {
    // Caught up with the presenter: follow again.
    if (room && chosen === room.slide) chosen = null;
  });

  const myChoice = $derived(
    room?.poll && client?.myVote?.pollId === room.poll.id ? client.myVote.choice : null,
  );

  // ---------------------------------------------------------------- quiz

  const game = $derived(quiz?.ready ?? null);
  // Over plain HTTP nobody plays, and the slides show as always.
  const playing = $derived(
    game !== null &&
      game.store.view.phase !== 'off' &&
      (screen === 'live' || screen === 'poll') &&
      (phase === 'live' || phase === 'reconnecting'),
  );
  /** The person closed the quiz to follow the slides. */
  let aside = $state(false);
  const asked = $derived(game?.store.view.phase === 'question' ? game.store.view.round : null);
  $effect(() => {
    // A new question brings back whoever is playing; the others stay with the slides.
    if (asked !== null && untrack(() => game?.store.view.me)) aside = false;
  });
  $effect(() => {
    if (game?.store.view.phase === 'off') aside = false;
  });

  // ---------------------------------------------------------------- slides drawn for a phone

  /** Wider screens have room for the picture, which is what the presenter made. */
  const narrow = new MediaQuery('max-width: 759.98px', true);
  const layout = $derived(narrow.current ? room?.phone?.layout : undefined);
  let Drawing = $state.raw<typeof PhoneSlide | null>(null);
  $effect(() => {
    const wanted = layout;
    if (!wanted) return;
    let retry: ReturnType<typeof setTimeout>;
    let left = false;
    const load = () =>
      void loadLayout(wanted).then(
        (component) => {
          if (!left) Drawing = component;
        },
        // The network dropped before it arrived; the pictures serve meanwhile.
        () => {
          if (!left) retry = setTimeout(load, RETRY_MS);
        },
      );
    load();
    return () => {
      left = true;
      clearTimeout(retry);
      Drawing = null;
    };
  });

  const slideAnnouncement = $derived(slide ? t.slideTitle(slide.n, slide.title) : '');
  const pollOpen = $derived(room?.poll?.open === true);
  let announcement = $state('');
  let wasOpen = false;
  $effect(() => {
    if (pollOpen !== wasOpen) {
      wasOpen = pollOpen;
      announcement = pollOpen ? t.pollOpen : t.pollClosed;
    }
  });
  $effect(() => {
    if (slideAnnouncement) announcement = slideAnnouncement;
  });

  // The colours of the talk: the dark room theme swaps the reading surfaces.
  $effect(() => {
    if (room) document.documentElement.dataset.theme = room.theme;
  });

  /** The enlarged slide, frozen as it was when opened: it does not change under the finger. */
  let zoomed = $state.raw<{
    slide: PublicSlide;
    small: string;
    large: string;
    live: number;
    poll: number | null;
  } | null>(null);
  let Zoom = $state.raw<typeof ZoomView | null>(null);
  const news = $derived(
    room && zoomed
      ? zoomNews(room, { slide: zoomed.slide.n, live: zoomed.live, poll: zoomed.poll })
      : null,
  );

  async function zoom(of: PublicSlide | undefined): Promise<void> {
    // No picture to enlarge: the slide is being withheld.
    if (!room || !of?.h1280 || !of.h1920) {
      zoomed = null;
      return;
    }
    // Null only while the socket is still bringing it; HTTP has it all the same.
    const small = slideImage(room, of, pushed) ?? `/img/${room.deckId}/${of.h1280}`;
    zoomed = {
      slide: of,
      small,
      large: `/img/${room.deckId}/${of.h1920}`,
      live: room.slide,
      poll: room.poll?.open ? room.poll.id : null,
    };
    try {
      Zoom ??= (await import('./Zoom.svelte')).default;
    } catch {
      // The network dropped before the code arrived: the next tap tries again.
      zoomed = null;
    }
  }

  function goFromZoom(): void {
    chosen = null;
    if (news === 'slide') void zoom(liveSlide);
    else zoomed = null;
  }

  // Nor does it stay over a quiz.
  $effect(() => {
    if (playing && !aside) zoomed = null;
  });

  // The picture goes away with the talk, and when the presenter stops sharing it.
  $effect(() => {
    if (!zoomed) return;
    const n = zoomed.slide.n;
    const withheld = room?.slides.find((each) => each.n === n)?.h1280 === null;
    if (withheld || (screen !== 'live' && screen !== 'poll')) zoomed = null;
  });

  // Someone reading the links below must still see that a vote opened or the talk ended.
  $effect(() => {
    if (screen) window.scrollTo(0, 0);
  });

  let refusal = $state<'vote' | 'react' | null>(null);
  onMount(() => {
    let timer: ReturnType<typeof setTimeout>;
    const off = client?.on('refused', (what) => {
      refusal = what;
      clearTimeout(timer);
      timer = setTimeout(() => (refusal = null), REFUSAL_MS);
    });
    return () => {
      clearTimeout(timer);
      off?.();
    };
  });

  const notice = $derived.by(() => {
    if (phase === 'reconnecting') return t.reconnecting;
    if (phase === 'crowded') return `${t.crowdedTitle}. ${t.crowded}`;
    return phase === 'http' ? t.slowMode : null;
  });

  function vote(choice: VoteChoice): void {
    client?.send({ type: 'vote', choice });
  }

  function react(kind: ReactionKind): void {
    client?.send({ type: 'react', kind });
  }

  function opened(link: PublicLink): void {
    client?.send({ type: 'clickLink', linkId: link.id });
  }
</script>

<svelte:head>
  <title>{room ? room.title : t.title} · SlideZap</title>
</svelte:head>

<p class="visualmente-oculto" aria-live="polite">{announcement}</p>

{#if refusal}
  <div class="recusa">
    <Aviso tipo="erro">{refusal === 'vote' ? t.voteFailed : t.reactFailed}</Aviso>
  </div>
{/if}

<div class="pagina">
  {#if screen === 'live' || screen === 'poll'}
    <header class="ptopo">
      <p>{room?.title}</p>
      {#if connected}
        <Selo>{c.live}</Selo>
      {/if}
    </header>
    {#if notice}
      <Aviso>{notice}</Aviso>
    {/if}
  {/if}

  {#if playing && game}
    <game.ui.View
      view={game.store.view}
      live={phase === 'live'}
      minimised={aside}
      onminimise={(next) => (aside = next)}
      send={(message) => client?.send(message) ?? false}
    />
  {/if}

  <main class={[screen, { coberto: playing && !aside }]}>
    {#if screen === 'live' && room && slide}
      <LiveView
        {room}
        {slide}
        {pushed}
        {connected}
        {Drawing}
        onprevious={() => (chosen = step(room, chosen, -1))}
        onnext={() => (chosen = step(room, chosen, 1))}
        onlive={() => (chosen = null)}
        onreact={react}
        onopen={opened}
        onzoom={() => void zoom(slide)}
      />
    {:else if screen === 'poll' && room && liveSlide}
      <PollView
        {room}
        slide={liveSlide}
        {pushed}
        choice={myChoice}
        disabled={!connected}
        onvote={vote}
      />
    {:else if screen === 'links' && room}
      <LinksPage {room} {pushed} onopen={opened} />
    {:else if screen === 'full'}
      <MessageScreen title={t.fullTitle} text={t.full}>
        {#if room && safeLinks(room.links).length > 0}
          <h2>{t.allLinks}</h2>
          <div class="soltos">
            <SlideLinks {room} onopen={opened} />
            <TakeLinks links={safeLinks(room.links)} title={room.title} />
          </div>
        {/if}
      </MessageScreen>
    {:else if screen === 'notFound'}
      <MessageScreen title={t.notFoundTitle} text={t.notFound}>
        <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- no router here -->
        <a class="acao" href={PAGES.home[locale.current]}>{t.otherCode}</a>
      </MessageScreen>
    {:else if screen === 'gone'}
      <MessageScreen title={t.goneTitle} text={t.gone} />
    {:else if screen === 'crowded'}
      <MessageScreen title={t.crowdedTitle} text={t.crowded} />
    {:else if screen === 'refused'}
      <MessageScreen title={t.refusedTitle} text={t.refused}>
        <button type="button" class="acao" onclick={() => location.reload()}>{t.reload}</button>
      </MessageScreen>
    {:else}
      <MessageScreen title={t.title} text={t.joining}>
        {#if notice}
          <p role="status">{notice}</p>
        {/if}
      </MessageScreen>
    {/if}
  </main>

  {#if room && (screen === 'live' || screen === 'poll' || screen === 'links' || screen === 'full')}
    <p class="denuncia">
      <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- no router here -->
      <a href="/denunciar?c={room.code}">{c.reportRoom}</a>
    </p>
  {/if}

  <Rodape />
</div>

{#if zoomed && Zoom && room}
  <Zoom
    number={zoomed.slide.n}
    title={zoomed.slide.title}
    width={zoomed.slide.w}
    height={zoomed.slide.h}
    small={zoomed.small}
    large={zoomed.large}
    {news}
    live={room.slide}
    onclose={() => (zoomed = null)}
    ongo={goFromZoom}
  />
{/if}

<style>
  .pagina {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
    min-height: 100dvh;
  }

  .ptopo {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 10px 16px;
    background: var(--tinta);
    color: var(--papel);
    font-weight: 700;
  }

  .ptopo p {
    overflow-wrap: anywhere;
  }

  .ptopo :global(.selo) {
    flex: none;
  }

  main {
    display: flex;
    flex: 1;
    flex-direction: column;
  }

  /* The talk takes the whole screen; the footer is one scroll away. */
  main.live,
  main.poll,
  main.links {
    flex: none;
    min-height: calc(100vh - 49px);
    min-height: calc(100dvh - 49px);
  }

  main.links {
    min-height: 100vh;
    min-height: 100dvh;
  }

  /* The quiz has its own `main`; the slides wait, out of sight and out of reach. */
  main.coberto {
    display: none;
  }

  /* The lists bring their own inner margin, which this screen already has. */
  .soltos {
    margin: 0 -16px;
  }

  .denuncia {
    padding: 0 16px;
    background: var(--leitura-fundo);
    color: var(--leitura-texto);
    font-size: 16px;
  }

  .denuncia a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }

  .recusa {
    position: fixed;
    inset: 0 0 auto;
    z-index: 2;
  }

  .acao {
    display: inline-flex;
    align-self: flex-start;
    align-items: center;
    min-height: var(--toque);
    padding: 6px 22px;
    border: 0;
    background: var(--azul);
    color: var(--tinta);
    font-weight: 700;
    text-decoration: none;
  }
</style>
