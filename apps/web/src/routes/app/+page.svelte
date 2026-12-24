<script lang="ts">
  import { LIMITS, type Deck, type RoomListItem } from '@slidezap/protocol';
  import { onDestroy, onMount, tick } from 'svelte';
  import { beforeNavigate, goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { fingerprint, inspectPdf, readPdf } from '@slidezap/ingest';
  import { api, errorMessage } from '#lib/api/index.ts';
  import { common } from '#lib/i18n/common/index.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import { account, loadAccount } from '#lib/panel/account.svelte.ts';
  import Confirm from '#lib/panel/Confirm.svelte';
  import ConfirmEmail from '#lib/panel/ConfirmEmail.svelte';
  import { deckStatus, lastTalk } from '#lib/panel/decks.ts';
  import { shortDate } from '#lib/panel/format.ts';
  import { openRoom, type OpenRoomResult } from '#lib/panel/openRoom.ts';
  import OpenRoomNotice from '#lib/panel/OpenRoomNotice.svelte';
  import { browserStore } from '#lib/panel/resume.ts';
  import Thumb from '#lib/panel/Thumb.svelte';
  import { UploadJob, type UploadState } from '#lib/panel/upload.ts';
  import UploadPanel from '#lib/panel/UploadPanel.svelte';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Bloco from '#lib/ui/Bloco.svelte';
  import Botao from '#lib/ui/Botao.svelte';

  /** Characters from which a title takes the smaller letter. */
  const LONG_TITLE = 40;

  const t = $derived(panel().dashboard);
  const tag = $derived(panel().localeTag);
  const me = $derived(account.me);

  let decks = $state.raw<Deck[] | null>(null);
  let rooms = $state.raw<RoomListItem[]>([]);
  let listFailure = $state<unknown>(null);

  async function load() {
    listFailure = null;
    try {
      const [list, talks] = await Promise.all([
        api.listDecks(),
        // Only the history: the presentations show without it.
        api.listRooms().catch(() => ({ rooms: [] })),
      ]);
      decks = list.decks;
      rooms = talks.rooms;
      await loadAccount();
    } catch (error) {
      listFailure = error;
    }
  }
  onMount(load);

  const limit = $derived(me?.limits.decks ?? LIMITS.decksPerAccount);
  const used = $derived(decks?.length ?? me?.usage.decks ?? 0);
  const full = $derived(used >= limit);
  const uploadsOpen = $derived(account.config?.uploadsOpen !== false);
  const confirmed = $derived(me?.emailVerified === true);
  const megabytesLimit = $derived(Math.round((me?.limits.deckBytes ?? LIMITS.deckBytes) / 2 ** 20));
  const liveRoom = $derived(rooms.find((room) => room.id === me?.usage.liveRoomId) ?? null);
  const talk = $derived(lastTalk(rooms));

  // ------------------------------------------------------------- sending a PDF

  let job: UploadJob | null = null;
  let upload = $state.raw<UploadState | null>(null);
  let fileName = $state('');
  let input = $state<HTMLInputElement>();
  /** The presentation the file being chosen is meant to complete. */
  let completing: Deck | null = null;
  let dragging = $state(false);
  /** Whether the audience may take the slides of the next presentation away. */
  let download = $state(true);

  const busy = $derived(
    upload !== null &&
      ['checking', 'reading', 'creating', 'sending', 'finishing'].includes(upload.phase),
  );
  const canChoose = $derived(!busy && uploadsOpen && confirmed);

  async function send(file: File, target: Deck | null) {
    if (!canChoose || (!target && full)) return;
    fileName = file.name;
    const current: UploadJob = new UploadJob(
      {
        api,
        ingest: { inspectPdf, readPdf, fingerprint },
        store: browserStore(),
        assetsBaseUrl: `${location.origin}/pdfjs/`,
        fallbackTitle: (n) => common().slide(n),
        defaultTitle: () => panel().upload.defaultTitle,
        download,
      },
      file,
      decks ?? [],
      target,
      (state) => {
        if (job !== current) return;
        upload = state;
        if (state.phase === 'done') {
          // Choosing how the phones show it comes first, when there is anything to choose.
          const next = state.readable ? '/app/d/[id]/celular' : '/app/d/[id]';
          goto(resolve(next, { id: state.deckId }));
        }
        if (state.phase === 'cancelled') close();
      },
    );
    job = current;
    const started = current.start();
    await tick();
    document.getElementById('envio-titulo')?.focus();
    await started;
  }

  function close() {
    job = null;
    upload = null;
    load();
  }

  function choose(target: Deck | null) {
    completing = target;
    input?.click();
  }

  function chosen(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) send(file, completing);
  }

  const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

  function drag(event: DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragging = canChoose && !full;
  }

  // A file dropped anywhere on the page counts, and never replaces the page with the PDF.
  function drop(event: DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragging = false;
    const file = event.dataTransfer?.files[0];
    if (file) send(file, null);
  }

  beforeNavigate((navigation) => {
    if (!busy) return;
    if (navigation.willUnload) {
      // The browser asks in its own words.
      navigation.cancel();
      return;
    }
    if (!confirm(panel().upload.leave)) {
      navigation.cancel();
      return;
    }
    job?.cancel();
  });
  onDestroy(() => {
    if (busy) job?.cancel();
  });

  // ------------------------------------------------------------- opening and deleting

  let opening = $state<string | null>(null);
  let opened = $state.raw<OpenRoomResult | null>(null);
  let wanted = '';

  async function open(deckId: string) {
    wanted = deckId;
    if (!confirmed) {
      opened = { kind: 'email' };
      return;
    }
    opening = deckId;
    const result = await openRoom(api, deckId);
    opening = null;
    if (result.kind === 'opened') {
      await goto(resolve('/app/s/[id]', { id: result.id }));
      return;
    }
    if (result.kind === 'alreadyLive' || result.kind === 'deckMissing') await load();
    opened = result;
  }

  async function openAfterAll() {
    opened = null;
    await loadAccount();
    if (wanted) await open(wanted);
  }

  let doomed = $state.raw<Deck | null>(null);
  let asking = $state(false);
  let deleting = $state(false);
  let deleteFailure = $state<string | null>(null);

  function askDelete(deck: Deck) {
    doomed = deck;
    deleteFailure = null;
    asking = true;
  }

  async function remove() {
    if (!doomed) return;
    deleting = true;
    deleteFailure = null;
    try {
      await api.deleteDeck(doomed.id);
      asking = false;
      await load();
    } catch (error) {
      const conflict = (error as { code?: string }).code === 'conflict';
      deleteFailure = conflict ? t.deleteLive : errorMessage(error);
    }
    deleting = false;
  }
</script>

<svelte:head>
  <title>{t.title} · SlideZap</title>
</svelte:head>

<svelte:window
  ondragover={drag}
  ondrop={drop}
  ondragleave={(event) => {
    if (!event.relatedTarget) dragging = false;
  }}
/>

<input
  bind:this={input}
  type="file"
  accept="application/pdf,.pdf"
  class="visualmente-oculto"
  tabindex="-1"
  aria-hidden="true"
  onchange={chosen}
/>

<div class="cabecalho">
  <div class="linha">
    <h1>{t.title}</h1>
    {#if decks}
      <p>{t.spaces(used, limit)}</p>
    {/if}
  </div>
</div>

{#if liveRoom || me?.usage.liveRoomId}
  <Bloco cor="azul" class="faixa">
    <p>{liveRoom ? t.liveNow(liveRoom.code) : ''}</p>
    <Botao href={resolve('/app/s/[id]', { id: me?.usage.liveRoomId ?? '' })}>{t.backToRoom}</Botao>
  </Bloco>
{/if}

{#if me && !confirmed}
  <Bloco cor="lilas" class="email">
    <p>{t.unverified}</p>
    <ConfirmEmail onconfirmed={loadAccount} />
  </Bloco>
{/if}

{#if upload}
  <UploadPanel
    state={upload}
    {fileName}
    oncancel={() => job?.cancel()}
    onclose={close}
    onretry={() => job?.retry()}
    onconfirm={() => job?.confirmDifferent()}
  />
{/if}

{#if listFailure !== null}
  <Bloco class="falha">
    <Aviso tipo="erro">{t.listFailed} {errorMessage(listFailure)}</Aviso>
    <Botao onclick={load}>{panel().retry}</Botao>
  </Bloco>
{:else if decks === null}
  <Bloco cor="lilas"><p role="status">{panel().loading}</p></Bloco>
{:else}
  <ul>
    {#each decks as deck, index (deck.id)}
      {const status = $derived(deckStatus(deck, rooms))}
      {const live = $derived(liveRoom?.deckId === deck.id ? liveRoom : null)}
      <li class={['deck', index % 2 === 0 ? 'par' : 'impar', { primeiro: index === 0 }]}>
        <div class="capa"><Thumb {deck} slide={1} /></div>
        <div class="texto">
          <h2 class={{ longo: deck.title.length > LONG_TITLE }}>{deck.title}</h2>
          <!-- The links are only saved when the upload finishes. -->
          {#if status.kind !== 'incomplete'}
            <p>{t.meta(deck.slideCount, deck.linkCount)}</p>
          {/if}
          <p class={{ estado: status.kind !== 'used' }}>
            {#if status.kind === 'used'}{t.usedOn(shortDate(status.at, tag))}
            {:else if status.kind === 'incomplete'}{t.incomplete}
            {:else if status.kind === 'purged'}{t.purged}
            {:else}{t.neverUsed}{/if}
          </p>
          {#if status.kind === 'purged'}
            <p>{t.purgedDetail}</p>
          {/if}
        </div>
        <div class="acoes" role="group" aria-label={deck.title}>
          {#if status.kind === 'incomplete' || status.kind === 'purged'}
            <Botao class="abrir" disabled={!canChoose} onclick={() => choose(deck)}>
              {t.choosePdf}
            </Botao>
          {:else if live}
            <Botao class="abrir" href={resolve('/app/s/[id]', { id: live.id })}>
              {t.backToRoom}
            </Botao>
          {:else}
            <Botao class="abrir" disabled={opening !== null} onclick={() => open(deck.id)}>
              {opening === deck.id ? t.opening : t.openRoom}
            </Botao>
          {/if}
          {#if status.kind !== 'incomplete'}
            <Botao variante="secundario" href={resolve('/app/d/[id]', { id: deck.id })}>
              {t.edit}
            </Botao>
          {/if}
          {#if status.kind === 'incomplete' || full}
            <Botao variante="claro" class="apagar" onclick={() => askDelete(deck)}>
              {t.remove}
            </Botao>
          {/if}
        </div>
      </li>
    {/each}
  </ul>

  {#snippet permission()}
    <label class="permissao">
      <input type="checkbox" bind:checked={download} disabled={busy} />
      {t.download}
    </label>
  {/snippet}

  <!-- While the first file is going up, its progress is the whole story. -->
  {#if decks.length === 0 && !upload}
    <Bloco cor="violeta" elemento="section" class={['primeira', { alvo: dragging }]}>
      <h2>{t.firstTitle}</h2>
      <p>{t.firstBody}</p>
      {#if !uploadsOpen}
        <Aviso>{t.uploadsClosed}</Aviso>
      {:else if !confirmed}
        <p>{t.confirmFirst}</p>
      {:else}
        <p>{t.dropHint(megabytesLimit)}</p>
        {@render permission()}
        <Botao disabled={!canChoose} onclick={() => choose(null)}>{t.chooseFile}</Botao>
        <p class="nota">{t.staysHere}</p>
      {/if}
    </Bloco>
  {:else if decks.length > 0}
    <Bloco cor="lilas" elemento="section" class={['nova', { alvo: dragging }]}>
      <h2>{t.newTitle}</h2>
      {#if !uploadsOpen}
        <p>{t.uploadsClosed}</p>
      {:else if full}
        <p>{t.full(limit)}</p>
      {:else if !confirmed}
        <p>{t.confirmFirst}</p>
      {:else}
        <div class="dica">
          <p>{t.dropHint(megabytesLimit)}</p>
          {@render permission()}
          <p class="nota">{t.staysHere}</p>
        </div>
        <Botao variante="secundario" disabled={!canChoose} onclick={() => choose(null)}>
          {t.chooseFile}
        </Botao>
      {/if}
    </Bloco>
  {/if}

  {#if talk}
    <div class="ultima">
      <p><b>{t.lastTalk}</b></p>
      <p>
        {t.lastTalkLine(
          talk.deckTitle,
          shortDate(talk.endedAt ?? talk.createdAt, tag),
          talk.summary.uniqueDevices,
        )}
      </p>
      <a href={resolve('/app/r/[id]', { id: talk.id })}>{t.seeSummary}</a>
    </div>
  {/if}
{/if}

<OpenRoomNotice
  result={opened}
  liveRoomId={me?.usage.liveRoomId ?? null}
  onclose={() => (opened = null)}
  onconfirmed={openAfterAll}
/>

<Confirm
  titulo={t.deleteTitle}
  texto={t.deleteBody(doomed?.title ?? '')}
  acao={t.deleteConfirm}
  bind:aberto={asking}
  ocupado={deleting}
  erro={deleteFailure}
  onconfirm={remove}
/>

<style>
  .cabecalho {
    padding: 22px var(--margem) 18px;
    container-type: inline-size;
  }

  .linha {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-end;
    gap: 8px 24px;
  }

  .linha p {
    font-weight: 700;
  }

  /* The longest word must fit a narrow phone: the size follows the width of the block. */
  h1 {
    font-size: clamp(40px, 16cqi, 84px);
  }

  :global(.bloco.faixa) {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 12px 24px;
    padding-block: 16px;
    font-weight: 700;
  }

  :global(.bloco.email),
  :global(.bloco.falha) {
    display: grid;
    gap: 12px;
    justify-items: start;
    padding-block: 16px;
  }

  .deck {
    display: grid;
    grid-template-columns: 256px minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 28px;
    padding-right: var(--margem);
  }

  .primeiro {
    grid-template-columns: 336px minmax(0, 1fr) auto;
  }

  .par {
    background: var(--violeta);
    color: var(--papel);
    --botao-fundo: var(--azul);
    --botao-texto: var(--tinta);
  }

  .impar {
    background: var(--indigo);
    color: var(--papel);
    --botao-fundo: var(--papel);
    --botao-texto: var(--tinta);
  }

  .texto {
    padding-block: 14px;
  }

  .texto h2 {
    font-size: 56px;
    line-height: 0.9;
    overflow-wrap: anywhere;
  }

  .primeiro .texto h2 {
    font-size: 72px;
  }

  /* Three lines at most, whatever the title. */
  .texto h2.longo,
  .primeiro .texto h2.longo {
    display: -webkit-box;
    overflow: hidden;
    padding-top: 0.12em;
    font-size: 40px;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .estado {
    font-weight: 700;
  }

  .acoes {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .acoes :global(.apagar) {
    background: var(--lilas);
  }

  :global(.bloco.nova) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px 24px;
    padding-block: 20px;
  }

  :global(.bloco.nova) h2 {
    font-size: clamp(38px, 6vw, 52px);
  }

  .dica {
    flex: 1 1 240px;
  }

  .nota {
    font-size: 16px;
  }

  .permissao {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    font-weight: 700;
    cursor: pointer;
  }

  .permissao input {
    flex: none;
    width: 24px;
    height: 24px;
    margin: 0;
    accent-color: var(--azul);
  }

  :global(.bloco.primeira) {
    display: grid;
    gap: 18px;
    justify-items: start;
    padding-block: 48px;
  }

  :global(.bloco.primeira) h2 {
    font-size: clamp(48px, 9vw, 104px);
    line-height: 0.86;
  }

  :global(.bloco.primeira) p {
    max-width: 34em;
  }

  /* Where a dragged file will land. */
  :global(.bloco.alvo) {
    outline: var(--linha) dashed var(--destaque);
    outline-offset: -12px;
  }

  .ultima {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 18px;
    padding: 18px var(--margem);
  }

  .ultima a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    font-weight: 700;
  }

  /* The buttons go under the words before the words run out of room. */
  @media (max-width: 1020px) {
    .deck,
    .primeiro {
      grid-template-columns: 240px minmax(0, 1fr);
    }

    .capa {
      grid-row: span 2;
    }

    .acoes {
      justify-content: flex-start;
      padding-bottom: 16px;
    }
  }

  @media (max-width: 760px) {
    .deck,
    .primeiro {
      grid-template-columns: minmax(0, 1fr);
      padding-right: 0;
    }

    .capa {
      grid-row: auto;
    }

    .texto {
      padding-inline: var(--margem);
    }

    .texto h2,
    .primeiro .texto h2 {
      font-size: clamp(38px, 13vw, 64px);
    }

    .texto h2.longo,
    .primeiro .texto h2.longo {
      font-size: 34px;
    }

    .acoes {
      justify-content: flex-start;
      padding: 0 var(--margem) 16px;
    }

    :global(.bloco.nova) {
      flex-direction: column;
      align-items: stretch;
    }

    .dica {
      flex-basis: auto;
    }
  }
</style>
