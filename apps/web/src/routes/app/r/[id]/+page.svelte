<script lang="ts">
  import type { ReportResponse } from '@slidezap/protocol';
  import { onDestroy, onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { ApiError, api, errorMessage } from '#lib/api/index.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import { account, loadAccount } from '#lib/panel/account.svelte.ts';
  import Confirm from '#lib/panel/Confirm.svelte';
  import { shortDate } from '#lib/panel/format.ts';
  import { openRoom, type OpenRoomResult } from '#lib/panel/openRoom.ts';
  import OpenRoomNotice from '#lib/panel/OpenRoomNotice.svelte';
  import { lastPoll, linkBars } from '#lib/panel/report.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Bloco from '#lib/ui/Bloco.svelte';
  import Botao from '#lib/ui/Botao.svelte';

  /** The summary is written moments after the room ends. */
  const RETRY_MS = 2000;
  const RETRIES = 10;

  const id = page.params['id'] ?? '';
  const t = $derived(panel().report);
  const tag = $derived(panel().localeTag);
  const number = (value: number) => value.toLocaleString(tag);

  let report = $state.raw<ReportResponse | null>(null);
  let failure = $state<unknown>(null);
  let removed = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let tries = 0;

  async function load() {
    clearTimeout(timer);
    failure = null;
    try {
      report = await api.report(id);
      const pending = report.room.status === 'ended' && !report.summary;
      if (pending && ++tries <= RETRIES) timer = setTimeout(load, RETRY_MS);
    } catch (error) {
      if (error instanceof ApiError && ['not_found', 'gone'].includes(error.code)) removed = true;
      else failure = error;
    }
  }
  onMount(load);
  onDestroy(() => clearTimeout(timer));

  const room = $derived(report?.room ?? null);
  const summary = $derived(report?.summary ?? null);
  const poll = $derived(summary ? lastPoll(summary.polls) : null);
  const bars = $derived(summary ? linkBars(summary.topLinks) : []);
  const title = $derived.by(() => {
    if (removed) return t.removedTitle;
    if (!report) return t.headTitle;
    if (report.room.status === 'live') return t.stillLiveTitle;
    if (!summary) return t.pendingTitle;
    return summary.uniqueDevices === 0 ? t.nobody : t.phones(summary.uniqueDevices);
  });
  // Evaluated on load only: a summary is not a live page.
  const linksOnline = $derived((room?.linksUntil ?? 0) > Date.now());

  let asking = $state(false);
  let deleting = $state(false);
  let deleteFailure = $state<string | null>(null);

  async function remove() {
    deleting = true;
    deleteFailure = null;
    try {
      await api.deleteRoom(id);
      clearTimeout(timer);
      asking = false;
      removed = true;
    } catch (error) {
      deleteFailure = errorMessage(error);
    }
    deleting = false;
  }

  let opening = $state(false);
  let opened = $state.raw<OpenRoomResult | null>(null);

  async function openAnother() {
    if (!room) return;
    if (account.me && !account.me.emailVerified) {
      opened = { kind: 'email' };
      return;
    }
    opening = true;
    const result = await openRoom(api, room.deckId);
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
    await openAnother();
  }
</script>

<svelte:head>
  <title>{t.headTitle} · SlideZap</title>
</svelte:head>

<div class={['cabecalho', { grande: summary && !removed }]}>
  <h1>{title}</h1>
  {#if room && summary && !removed}
    <p>
      {room.deckTitle} ·
      <span class="quando">
        {shortDate(room.endedAt ?? room.createdAt, tag)} · {t.minutes(summary.durationMin)}
      </span>
    </p>
  {/if}
</div>

{#if removed}
  <Bloco cor="lilas" class="estado">
    <p>{t.removedBody}</p>
    <Botao href={resolve('/app')}>{t.back}</Botao>
  </Bloco>
{:else if failure !== null}
  <Bloco class="estado">
    <Aviso tipo="erro">{errorMessage(failure)}</Aviso>
    <Botao onclick={load}>{panel().retry}</Botao>
  </Bloco>
{:else if !report || !room}
  <Bloco cor="lilas"><p role="status">{panel().loading}</p></Bloco>
{:else if room.status === 'live'}
  <Bloco cor="lilas" class="estado">
    <p>{t.stillLiveBody}</p>
    <Botao href={resolve('/app/s/[id]', { id })}>{panel().dashboard.backToRoom}</Botao>
  </Bloco>
{:else if !summary}
  <Bloco cor="lilas" class="estado">
    <p role="status">{t.pendingBody}</p>
    <Botao
      onclick={() => {
        tries = 0;
        load();
      }}
    >
      {panel().retry}
    </Botao>
  </Bloco>
{:else}
  {#if summary.uniqueDevices === 0}
    <Bloco cor="lilas"><p>{t.nobodyBody}</p></Bloco>
  {:else}
    <div class="corpo">
      <dl>
        <div class="pico">
          <dt>{t.peak}</dt>
          <dd class="titulo">{number(summary.peak)}</dd>
        </div>
        <div class="abriu">
          <dt>{t.opened}</dt>
          <dd class="titulo">{Math.round(summary.openedLinkPct)}%</dd>
        </div>
        <div class="reagiu">
          <dt>{t.reactions}</dt>
          <dd class="titulo">{number(summary.reactionsTotal)}</dd>
        </div>
        <div class="votou">
          <dt>{poll && poll.count > 1 ? t.pollLast(poll.count) : t.poll}</dt>
          <dd class="titulo">
            {#if poll}
              <span aria-hidden="true">{t.score(poll.up, poll.down)}</span>
              <span class="visualmente-oculto">{t.scoreLabel(poll.up, poll.down)}</span>
            {:else}
              <span class="sem">{t.noPoll}</span>
            {/if}
          </dd>
        </div>
      </dl>
      <section aria-labelledby="mais-abertos">
        <h2 id="mais-abertos">{t.topLinks}</h2>
        {#if bars.length === 0}
          <p>{t.noClicks}</p>
        {:else}
          <ol>
            {#each bars as bar, index (index)}
              <li>
                <span class="rotulo">{bar.label}</span>
                <b>{number(bar.clicks)}</b>
                <i aria-hidden="true" style:width="{bar.share * 100}%"></i>
              </li>
            {/each}
          </ol>
        {/if}
      </section>
    </div>
  {/if}

  <div class="pe">
    <p>
      {#if room.linksUntil}
        {linksOnline ? t.until(shortDate(room.linksUntil, tag)) : t.expired}
      {/if}
    </p>
    <Botao
      variante="secundario"
      onclick={() => {
        deleteFailure = null;
        asking = true;
      }}
    >
      {t.remove}
    </Botao>
    <Botao disabled={opening} onclick={openAnother}>
      {opening ? panel().dashboard.opening : t.openAnother}
    </Botao>
  </div>
{/if}

<OpenRoomNotice
  result={opened}
  liveRoomId={account.me?.usage.liveRoomId ?? null}
  onclose={() => (opened = null)}
  onconfirmed={confirmed}
/>

<Confirm
  titulo={t.removeTitle}
  texto={t.removeBody}
  acao={t.removeConfirm}
  bind:aberto={asking}
  ocupado={deleting}
  erro={deleteFailure}
  onconfirm={remove}
/>

<style>
  .cabecalho {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-end;
    gap: 12px 24px;
    padding: 16px var(--margem) 14px;
    background: var(--violeta);
    color: var(--papel);
    container-type: inline-size;
  }

  h1 {
    max-width: 8.4em;
    font-size: clamp(40px, 9cqi, 104px);
    line-height: 0.82;
  }

  /* Beside the title when there is room, under it otherwise. */
  .cabecalho p {
    flex: 1 1 200px;
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .quando {
    display: inline-block;
  }

  :global(.bloco.estado) {
    display: grid;
    gap: 16px;
    justify-items: start;
    padding-block: 32px;
  }

  .corpo {
    display: grid;
    grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.3fr);
  }

  dl {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin: 0;
    color: var(--papel);
  }

  dl div {
    display: flex;
    flex-direction: column-reverse;
    justify-content: flex-end;
    padding: 16px 20px 14px var(--margem);
  }

  .pico {
    background: var(--indigo);
  }

  .abriu {
    background: var(--azul);
    color: var(--tinta);
  }

  .reagiu {
    background: var(--tinta);
  }

  .votou {
    background: var(--tinta-2);
  }

  dt {
    font-size: 17px;
    font-weight: 500;
    line-height: 1.2;
  }

  dd {
    font-size: clamp(48px, 6vw, 70px);
    line-height: 0.9;
    overflow-wrap: anywhere;
  }

  .sem {
    font-size: 34px;
  }

  section {
    padding: 14px var(--margem) 10px 32px;
  }

  h2 {
    margin-bottom: 8px;
  }

  ol {
    display: grid;
    gap: 7px;
  }

  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 2px 12px;
    font-weight: 700;
  }

  .rotulo {
    overflow-wrap: anywhere;
  }

  li b {
    font-size: 22px;
  }

  i {
    grid-column: 1 / -1;
    height: 28px;
    background: var(--leitura-texto);
  }

  li:first-child i {
    background: var(--destaque);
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
    margin-right: auto;
    font-weight: 700;
  }

  @media (min-width: 761px) {
    .cabecalho p {
      text-align: right;
    }
  }

  @media (max-width: 760px) {
    .corpo {
      grid-template-columns: minmax(0, 1fr);
    }

    section {
      padding-inline: var(--margem);
    }

    dl {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
