<script lang="ts">
  import { onMount } from 'svelte';
  import type { PublicLink, ReactionKind, VoteChoice } from '@slidezap/protocol';
  import { audience } from '#lib/i18n/audience/index.ts';
  import { common } from '#lib/i18n/common/index.ts';
  import type { RoomClient } from '#lib/rt/types.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Rodape from '#lib/ui/Rodape.svelte';
  import Selo from '#lib/ui/Selo.svelte';
  import LinkList from './LinkList.svelte';
  import LinksPage from './LinksPage.svelte';
  import LiveView from './LiveView.svelte';
  import MessageScreen from './MessageScreen.svelte';
  import PollView from './PollView.svelte';
  import { safeLinks, screenFor, step, viewedSlide } from './view.ts';

  const REFUSAL_MS = 5000;

  /** Null when the address holds no valid room code. */
  let { client }: { client: RoomClient<'audience'> | null } = $props();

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
  $effect(() => {
    // Caught up with the presenter: follow again.
    if (room && chosen === room.slide) chosen = null;
  });

  const myChoice = $derived(
    room?.poll && client?.myVote?.pollId === room.poll.id ? client.myVote.choice : null,
  );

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

  <main class={screen}>
    {#if screen === 'live' && room && slide}
      <LiveView
        {room}
        {slide}
        {pushed}
        {connected}
        onprevious={() => (chosen = step(room, chosen, -1))}
        onnext={() => (chosen = step(room, chosen, 1))}
        onlive={() => (chosen = null)}
        onreact={react}
        onopen={opened}
      />
    {:else if screen === 'poll' && room && slide}
      <PollView {room} {slide} {pushed} choice={myChoice} disabled={!connected} onvote={vote} />
    {:else if screen === 'links' && room}
      <LinksPage {room} {pushed} onopen={opened} />
    {:else if screen === 'full'}
      <MessageScreen title={t.fullTitle} text={t.full}>
        {#if room}
          <h2>{t.allLinks}</h2>
          <LinkList links={safeLinks(room.links)} onopen={opened} />
        {/if}
      </MessageScreen>
    {:else if screen === 'notFound'}
      <MessageScreen title={t.notFoundTitle} text={t.notFound}>
        <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- no router here -->
        <a class="acao" href="/">{t.otherCode}</a>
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

  <Rodape />
</div>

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
