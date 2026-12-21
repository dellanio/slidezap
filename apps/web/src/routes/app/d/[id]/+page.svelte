<script lang="ts">
  import type { Deck } from '@slidezap/protocol';
  import { onMount, tick } from 'svelte';
  import { beforeNavigate, goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { ApiError, api, errorMessage } from '#lib/api/index.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import { account, loadAccount } from '#lib/panel/account.svelte.ts';
  import Confirm from '#lib/panel/Confirm.svelte';
  import {
    draftOf,
    draftProblems,
    patchOf,
    rebase,
    type DeckDraft,
    type DraftProblem,
  } from '#lib/panel/draft.ts';
  import LinksTab from '#lib/panel/editor/LinksTab.svelte';
  import NotesTab from '#lib/panel/editor/NotesTab.svelte';
  import SettingsTab from '#lib/panel/editor/SettingsTab.svelte';
  import Tabs from '#lib/panel/editor/Tabs.svelte';
  import { megabytes } from '#lib/panel/format.ts';
  import { openRoom, type OpenRoomResult } from '#lib/panel/openRoom.ts';
  import OpenRoomNotice from '#lib/panel/OpenRoomNotice.svelte';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Bloco from '#lib/ui/Bloco.svelte';
  import Botao from '#lib/ui/Botao.svelte';

  type Tab = 'links' | 'notes' | 'settings';

  const id = $derived(page.params['id'] ?? '');
  const t = $derived(panel().editor);
  const tag = $derived(panel().localeTag);

  let deck = $state.raw<Deck | null>(null);
  let base = $state.raw<DeckDraft | null>(null);
  let draft = $state<DeckDraft | null>(null);
  let loadFailure = $state<unknown>(null);
  let tab = $state<Tab>('links');
  /** The presentation of the room on air, to say that changes do not reach it. */
  let liveDeck = $state<string | null>(null);

  let saving = $state(false);
  let saveFailure = $state<string | null>(null);
  let conflict = $state(false);
  let notice = $state<'saved' | 'rebased' | null>(null);
  let problems = $state<DraftProblem[]>([]);
  let linksTab = $state<ReturnType<typeof LinksTab>>();

  const patch = $derived(base && draft ? patchOf(base, $state.snapshot(draft)) : null);
  const dirty = $derived(patch !== null);
  const liveRoomId = $derived(account.me?.usage.liveRoomId ?? null);
  const usedLive = $derived(liveRoomId !== null && liveDeck === id);
  const active = $derived(draft?.links.filter((link) => link.active).length ?? 0);

  const title = $derived.by(() => {
    if (tab === 'notes') return t.notesTitle;
    if (tab === 'settings') return t.settingsTitle;
    return draft && draft.links.length === 0 ? t.noLinksTitle : t.linksTitle;
  });

  async function load() {
    loadFailure = null;
    try {
      const detail = await api.getDeck(id);
      deck = detail.deck;
      base = draftOf(detail.deck, detail.links, detail.notes);
      draft = draftOf(detail.deck, detail.links, detail.notes);
      const me = await loadAccount();
      if (me.usage.liveRoomId) {
        const room = await api.getRoom(me.usage.liveRoomId).catch(() => null);
        liveDeck = room?.status === 'live' ? room.deckId : null;
      }
    } catch (error) {
      loadFailure = error;
    }
  }
  onMount(load);

  /** True when there is nothing left to save. */
  async function save(): Promise<boolean> {
    if (!deck || !draft || saving) return false;
    saveFailure = null;
    notice = null;
    const sent = $state.snapshot(draft) as DeckDraft;
    problems = draftProblems(sent);
    if (problems.length > 0) {
      saveFailure = t.fixFirst;
      tab = 'settings';
      await tick();
      document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return false;
    }
    const changes = base ? patchOf(base, sent) : null;
    if (!changes) return true;

    saving = true;
    let done = false;
    try {
      const answer = await api.patchDeck(deck.id, { rev: deck.rev, ...changes });
      deck = answer.deck;
      base = { ...sent, title: sent.title.trim(), minutes: sent.minutes.trim() };
      // What was typed while saving stays, and stays marked as not saved.
      if (draft.title === sent.title) draft.title = base.title;
      if (draft.minutes === sent.minutes) draft.minutes = base.minutes;
      conflict = false;
      notice = 'saved';
      done = true;
    } catch (error) {
      if (error instanceof ApiError && error.code === 'conflict') conflict = true;
      else if (error instanceof ApiError && error.code === 'too_large') saveFailure = t.tooLarge;
      else saveFailure = errorMessage(error);
    }
    saving = false;
    return done;
  }

  /** Takes the newer version and puts what was typed back on top of it. */
  async function takeNewer() {
    if (!base || !draft) return;
    saving = true;
    saveFailure = null;
    try {
      const detail = await api.getDeck(id);
      const next = draftOf(detail.deck, detail.links, detail.notes);
      draft = rebase(base, $state.snapshot(draft) as DeckDraft, next);
      base = next;
      deck = detail.deck;
      conflict = false;
      notice = 'rebased';
    } catch (error) {
      saveFailure = errorMessage(error);
    }
    saving = false;
  }

  let opening = $state(false);
  let opened = $state.raw<OpenRoomResult | null>(null);

  async function saveAndContinue() {
    if (!(await save())) return;
    if (usedLive && liveRoomId) {
      await goto(resolve('/app/s/[id]', { id: liveRoomId }));
      return;
    }
    await open();
  }

  async function open() {
    if (deck?.imagesState !== 'ready') {
      opened = { kind: 'notReady' };
      return;
    }
    if (account.me && !account.me.emailVerified) {
      opened = { kind: 'email' };
      return;
    }
    opening = true;
    const result = await openRoom(api, id);
    opening = false;
    if (result.kind === 'opened') {
      await goto(resolve('/app/s/[id]', { id: result.id }));
      return;
    }
    if (result.kind === 'alreadyLive') await loadAccount().catch(() => {});
    opened = result;
  }

  async function confirmed() {
    opened = null;
    await loadAccount();
    await open();
  }

  let asking = $state(false);
  let deleting = $state(false);
  let deleteFailure = $state<string | null>(null);
  let deleted = false;

  async function remove() {
    deleting = true;
    deleteFailure = null;
    try {
      await api.deleteDeck(id);
      deleted = true;
      asking = false;
      await goto(resolve('/app'));
    } catch (error) {
      const conflicting = error instanceof ApiError && error.code === 'conflict';
      deleteFailure = conflicting ? panel().dashboard.deleteLive : errorMessage(error);
    }
    deleting = false;
  }

  beforeNavigate((navigation) => {
    if (!dirty || deleted) return;
    // Closing the tab: the browser asks in its own words.
    if (navigation.willUnload || !confirm(t.leave)) navigation.cancel();
  });
</script>

<svelte:head>
  <title>{deck?.title ?? t.headTitle} · SlideZap</title>
</svelte:head>

{#if loadFailure !== null}
  <Bloco cor="violeta" class="falha">
    <h1>{t.headTitle}</h1>
    <Aviso tipo="erro">
      {loadFailure instanceof ApiError && loadFailure.code === 'not_found'
        ? t.missing
        : errorMessage(loadFailure)}
    </Aviso>
    <div class="botoes">
      <Botao onclick={load}>{panel().retry}</Botao>
      <Botao variante="claro" href={resolve('/app')}>{panel().nav.presentations}</Botao>
    </div>
  </Bloco>
{:else if !deck || !draft}
  <Bloco cor="lilas"><p role="status">{panel().loading}</p></Bloco>
{:else}
  <Bloco cor="violeta" class="cabecalho">
    <p class="nome">{deck.title}</p>
    <h1>{title}</h1>
    <div class="linha">
      <p>{tab === 'notes' ? t.notesLead : tab === 'links' ? t.linksLead : ''}</p>
      {#if deck.imagesState === 'ready'}
        <p class="prontos">{t.ready(deck.slideCount, megabytes(deck.bytes, tag))}</p>
      {/if}
    </div>
  </Bloco>

  {#if deck.imagesState !== 'ready'}
    <Aviso tipo="erro">{t.notReady}</Aviso>
  {/if}
  {#if usedLive}
    <Aviso tipo="info">{t.liveWarning}</Aviso>
  {/if}

  <Tabs
    label={t.sections}
    tabs={[
      { id: 'links', name: t.tabs.links },
      { id: 'notes', name: t.tabs.notes },
      { id: 'settings', name: t.tabs.settings },
    ]}
    bind:current={tab}
  />

  <div role="tabpanel" id="painel-{tab}" aria-labelledby="aba-{tab}">
    {#if tab === 'links'}
      <LinksTab bind:this={linksTab} {deck} bind:links={draft.links} />
    {:else if tab === 'notes'}
      <NotesTab {deck} bind:notes={draft.notes} />
    {:else}
      <SettingsTab
        bind:draft
        {problems}
        ondelete={() => {
          deleteFailure = null;
          asking = true;
        }}
      />
    {/if}
  </div>

  <div class="avisos">
    {#if conflict}
      <Aviso tipo="erro">{t.conflictBody}</Aviso>
      <div class="botoes">
        <Botao disabled={saving} onclick={takeNewer}>{t.conflictAction}</Botao>
      </div>
    {/if}
    {#if saveFailure}
      <Aviso tipo="erro">{saveFailure}</Aviso>
    {/if}
    <div role="status">
      {#if notice === 'rebased'}
        <Aviso tipo="info">{t.conflictDone}</Aviso>
      {:else if notice === 'saved' && !dirty}
        <Aviso tipo="sucesso">{t.saved}</Aviso>
      {/if}
    </div>
  </div>

  <div class="pe">
    <p>
      {#if tab === 'links'}<span>{t.count(active, draft.links.length)}</span>{/if}
      {#if dirty}<span class="pendente">{t.unsaved}</span>{/if}
    </p>
    {#if tab === 'links'}
      <Botao variante="secundario" onclick={() => linksTab?.add()}>{t.add}</Botao>
    {/if}
    <Botao variante="secundario" disabled={!dirty || saving} onclick={save}>
      {saving ? t.saving : t.save}
    </Botao>
    <Botao disabled={saving || opening} onclick={saveAndContinue}>
      {opening ? panel().dashboard.opening : usedLive ? t.saveAndReturn : t.saveAndContinue}
    </Botao>
  </div>
{/if}

<OpenRoomNotice
  result={opened}
  {liveRoomId}
  onclose={() => (opened = null)}
  onconfirmed={confirmed}
/>

<Confirm
  titulo={panel().dashboard.deleteTitle}
  texto={panel().dashboard.deleteBody(deck?.title ?? '')}
  acao={panel().dashboard.deleteConfirm}
  bind:aberto={asking}
  ocupado={deleting}
  erro={deleteFailure}
  onconfirm={remove}
/>

<style>
  :global(.bloco.cabecalho) {
    padding-block: 22px 18px;
  }

  .nome {
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  h1 {
    margin-block: 4px 8px;
    font-size: clamp(40px, 6vw, 74px);
  }

  .linha {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px 24px;
  }

  .prontos {
    font-weight: 700;
  }

  :global(.bloco.falha) {
    display: grid;
    gap: 16px;
  }

  .botoes {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }

  .avisos .botoes {
    padding: 12px var(--margem);
  }

  .pe {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 14px;
    padding: 18px var(--margem);
  }

  .pe p {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 20px;
    margin-right: auto;
    font-weight: 700;
  }

  .pendente {
    padding-inline: 8px;
    background: var(--azul);
    color: var(--tinta);
  }
</style>
