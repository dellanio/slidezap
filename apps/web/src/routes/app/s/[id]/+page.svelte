<script lang="ts">
  import type { PairKind, RoomStatusResponse } from '@slidezap/protocol';
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { ApiError, api, errorMessage } from '#lib/api/index.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import Confirm from '#lib/panel/Confirm.svelte';
  import DeviceBadge from '#lib/panel/DeviceBadge.svelte';
  import { spacedPin, withoutScheme } from '#lib/panel/format.ts';
  import { startPolling } from '#lib/panel/poll.ts';
  import {
    PHONE_QUERY,
    issuedFrom,
    minutesLeft,
    pairMemory,
    roomHeadline,
    type Issued,
  } from '#lib/panel/room.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Bloco from '#lib/ui/Bloco.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Icone from '#lib/ui/Icone.svelte';
  import Qr from '#lib/ui/Qr.svelte';

  /** With the request itself, the summary shows up within 5 s of the end of the talk. */
  const POLL_MS = 4000;
  /** How long the button says that it copied. */
  const COPIED_MS = 2500;

  const id = page.params['id'] ?? '';
  const t = $derived(panel().room);
  const memory = pairMemory(() => sessionStorage);

  let room = $state.raw<RoomStatusResponse | null>(null);
  let missing = $state(false);
  let pollFailed = $state(false);
  let issued = $state.raw<Record<PairKind, Issued | null>>({ screen: null, remote: null });
  let failure = $state<string | null>(null);
  let working = $state(false);
  let now = $state(Date.now());
  let phone = $state(false);
  let host = $state('');
  let copied = $state<'copied' | 'copyFailed' | null>(null);
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;
  let seen = false;
  let stop = () => {};

  const keep = (kind: PairKind, value: Issued | null) => (issued = { ...issued, [kind]: value });

  function forget(kind: PairKind) {
    memory.forget(id, kind);
    keep(kind, null);
  }

  async function issue(kind: PairKind) {
    failure = null;
    try {
      const value = issuedFrom(await api.pair(id, kind));
      memory.set(id, kind, value);
      now = Date.now();
      keep(kind, value);
      // Known already, without waiting for the next look at the room.
      if (room?.[kind] === 'offline') room = { ...room, [kind]: 'waiting' };
    } catch (error) {
      failure = errorMessage(error);
    }
  }

  function ended() {
    stop();
    forget('screen');
    forget('remote');
    return goto(resolve('/app/r/[id]', { id }), { replaceState: true });
  }

  async function refresh() {
    let status: RoomStatusResponse;
    try {
      status = await api.getRoom(id);
    } catch (error) {
      if (error instanceof ApiError && ['not_found', 'gone'].includes(error.code)) {
        missing = true;
        stop();
      } else pollFailed = true;
      return;
    }
    pollFailed = false;
    if (status.status === 'ended') return void ended();
    room = status;
    // A PIN or QR that was used is worth nothing: the device is in.
    for (const kind of ['screen', 'remote'] as const) {
      if (status[kind] === 'online') forget(kind);
    }
    if (seen) return;
    seen = true;
    for (const kind of ['screen', 'remote'] as const) {
      if (status[kind] === 'online') continue;
      // What this tab already issued stays: somebody may be typing it right now.
      const stored = memory.get(id, kind, Date.now());
      if (stored) keep(kind, stored);
      else await issue(kind);
    }
  }

  onMount(() => {
    host = location.host;
    phone = matchMedia(PHONE_QUERY).matches;
    const clock = setInterval(() => (now = Date.now()), 5000);
    stop = startPolling(refresh, POLL_MS, document);
    return () => {
      clearInterval(clock);
      clearTimeout(copiedTimer);
      stop();
    };
  });

  async function disconnect(kind: PairKind) {
    working = true;
    failure = null;
    try {
      await api.revoke(id, kind);
      forget(kind);
      await refresh();
    } catch (error) {
      failure = errorMessage(error);
    }
    working = false;
  }

  /** On a phone, "start" turns this very device into the remote. */
  async function useThisPhone() {
    working = true;
    failure = null;
    try {
      const answer = await api.pair(id, 'remote');
      if ('url' in answer) location.assign(answer.url);
    } catch (error) {
      failure = errorMessage(error);
    }
    working = false;
  }

  async function copy() {
    if (!room) return;
    // Each click starts the wait again, so that a hurried one does not blink.
    clearTimeout(copiedTimer);
    try {
      await navigator.clipboard.writeText(room.audienceUrl);
      copied = 'copied';
      copiedTimer = setTimeout(() => (copied = null), COPIED_MS);
    } catch {
      copied = 'copyFailed';
    }
  }

  let resetting = $state(false);
  let clearing = $state(false);
  let resetFailure = $state<string | null>(null);
  let cleared = $state(false);

  async function reset() {
    clearing = true;
    resetFailure = null;
    try {
      await api.resetMetrics(id);
      resetting = false;
      cleared = true;
    } catch (error) {
      resetFailure = errorMessage(error);
    }
    clearing = false;
  }

  let asking = $state(false);
  let ending = $state(false);
  let endFailure = $state<string | null>(null);

  async function end() {
    ending = true;
    endFailure = null;
    try {
      await api.endRoom(id);
      asking = false;
      await ended();
    } catch (error) {
      endFailure = errorMessage(error);
    }
    ending = false;
  }

  const headline = $derived(room ? t[roomHeadline(room.screen, room.remote)] : t.headTitle);
  const usable = (value: Issued | null) => (value && value.expiresAt > now ? value : null);
  const pin = $derived(usable(issued.screen));
  const link = $derived(usable(issued.remote));
  /** Opens the app, or its site, with the message written and nobody chosen yet. */
  const whatsapp = $derived(
    room
      ? `https://wa.me/?text=${encodeURIComponent(t.whatsappText(room.deckTitle, room.audienceUrl))}`
      : '',
  );
</script>

<svelte:head>
  <title>{headline} · SlideZap</title>
</svelte:head>

{#if missing}
  <Bloco cor="violeta" class="ausente">
    <h1>{t.missing}</h1>
    <Botao href={resolve('/app')}>{panel().nav.presentations}</Botao>
  </Bloco>
{:else if !room}
  <Bloco cor="lilas">
    <p role="status">{pollFailed ? t.poll : panel().loading}</p>
  </Bloco>
{:else}
  <div class="cabecalho">
    <div class="titulo-sala">
      <h1 aria-live="polite">{headline}</h1>
      <p class="apresentacao">{room.deckTitle}</p>
    </div>
    <p class="codigo">
      <span>{t.code}</span>
      <b class="titulo">{room.code}</b>
    </p>
  </div>

  {#if pollFailed}
    <Aviso tipo="info">{t.poll}</Aviso>
  {/if}
  {#if failure}
    <Aviso tipo="erro">{failure}</Aviso>
  {/if}

  <div class="tres">
    <section class="telao" aria-labelledby="sec-telao">
      <div class="nome">
        <h2 id="sec-telao">{t.screen}</h2>
        <DeviceBadge status={room.screen} />
      </div>
      {#if room.screen === 'online'}
        <p>{t.screenOn}</p>
      {:else}
        <p>
          {t.screenBefore} <b class="endereco">{host}/screen</b>
          {t.screenAfter}
        </p>
        {#if pin}
          <p class="visualmente-oculto">{t.pin}</p>
          <p class="pin titulo">{spacedPin(pin.secret)}</p>
          <p>{t.pinValid(minutesLeft(pin.expiresAt, now))}</p>
        {:else if issued.screen}
          <p><b>{t.pinExpired}</b></p>
        {/if}
      {/if}
      <div class="acoes">
        {#if room.screen !== 'online'}
          <Botao variante="secundario" onclick={() => issue('screen')}>{t.newPin}</Botao>
        {/if}
        {#if room.screen !== 'offline'}
          <Botao variante="claro" disabled={working} onclick={() => disconnect('screen')}>
            {t.disconnectScreen}
          </Botao>
        {/if}
      </div>
    </section>

    <section class="celular" aria-labelledby="sec-celular">
      <h2 id="sec-celular">{t.phone}</h2>
      <div><DeviceBadge status={room.remote} /></div>
      {#if link}
        <div class="qr"><Qr texto={link.secret} rotulo={t.qrLabel} /></div>
        <p>{t.qrHint}</p>
      {:else if room.remote === 'online'}
        <p>{t.phoneOn}</p>
      {:else if issued.remote}
        <p><b>{t.qrExpired}</b></p>
      {/if}
      <div class="acoes">
        <Botao variante="claro" onclick={() => issue('remote')}>
          {link ? t.newQr : t.showQr}
        </Botao>
        {#if room.remote !== 'offline'}
          <Botao variante="claro" disabled={working} onclick={() => disconnect('remote')}>
            {t.disconnectPhone}
          </Botao>
        {/if}
      </div>
    </section>

    <section class="plateia" aria-labelledby="sec-plateia">
      <h2 id="sec-plateia">{t.audience}</h2>
      <p class="url">{withoutScheme(room.audienceUrl)}</p>
      <div class="pe-bloco">
        <p role="status">{copied ? t[copied] : ''}</p>
        <Botao variante="claro" onclick={copy}>
          <Icone nome={copied === 'copied' ? 'check' : 'copiar'} />
          {copied === 'copied' ? t.copyDone : t.copy}
        </Botao>
        <Botao href={whatsapp} target="_blank" rel="noopener noreferrer">
          <Icone nome="compartilhar" />{t.whatsapp}
        </Botao>
      </div>
    </section>
  </div>

  {#if cleared}
    <Aviso tipo="sucesso">{t.resetDone}</Aviso>
  {/if}

  <div class="pe">
    <Botao
      variante="secundario"
      class="zerar"
      onclick={() => {
        resetFailure = null;
        cleared = false;
        resetting = true;
      }}
    >
      {t.reset}
    </Botao>
    <Botao
      variante="secundario"
      onclick={() => {
        endFailure = null;
        asking = true;
      }}
    >
      {t.end}
    </Botao>
    {#if phone}
      <Botao disabled={working} onclick={useThisPhone}>
        {t.startPhone}<Icone nome="seta-direita" />
      </Botao>
    {:else}
      <!-- The screen has its own content policy and keeps this page open behind it. -->
      <Botao href={resolve('/screen')} target="_blank" rel="noopener">
        {t.start}<Icone nome="seta-direita" />
      </Botao>
    {/if}
  </div>
{/if}

<Confirm
  titulo={t.resetTitle}
  texto={t.resetBody}
  acao={t.resetConfirm}
  bind:aberto={resetting}
  ocupado={clearing}
  erro={resetFailure}
  onconfirm={reset}
/>

<Confirm
  titulo={t.endTitle}
  texto={t.endBody}
  acao={t.endConfirm}
  bind:aberto={asking}
  ocupado={ending}
  erro={endFailure}
  onconfirm={end}
/>

<style>
  :global(.bloco.ausente) {
    display: grid;
    gap: 20px;
    justify-items: start;
    padding-block: 48px;
  }

  .cabecalho {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 16px 32px;
    padding: 16px var(--margem) 8px;
    background: var(--violeta);
    color: var(--papel);
  }

  h1 {
    max-width: 6.6em;
    font-size: clamp(44px, 7.2vw, 92px);
  }

  .titulo-sala {
    flex: 1 1 0;
    min-width: min(100%, 300px);
  }

  .apresentacao {
    display: -webkit-box;
    overflow: hidden;
    margin-top: 8px;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .codigo span {
    display: block;
    font-weight: 700;
  }

  .codigo b {
    display: block;
    font-size: clamp(100px, 21vw, 270px);
    line-height: 0.88;
  }

  .tres {
    display: grid;
    grid-template-columns: 1.2fr 1fr 1fr;
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 324px;
    padding: 22px 28px 26px var(--margem);
    color: var(--papel);
    --botao-secundario-fundo: var(--tinta);
  }

  .telao {
    background: var(--azul);
    color: var(--tinta);
  }

  .celular {
    background: var(--tinta);
  }

  .plateia {
    background: var(--indigo);
    --botao-fundo: var(--azul);
    --botao-texto: var(--tinta);
  }

  h2 {
    font-size: 52px;
  }

  .nome {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }

  .endereco {
    overflow-wrap: anywhere;
  }

  .pin {
    font-size: clamp(80px, 9.2vw, 118px);
    line-height: 0.9;
    white-space: nowrap;
  }

  .qr {
    width: 174px;
    background: var(--papel);
  }

  .url {
    font-size: 28px;
    font-weight: 700;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }

  .acoes {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: auto;
    padding-top: 8px;
  }

  .acoes:empty {
    display: none;
  }

  .acoes :global(.botao) {
    min-height: 44px;
    padding-inline: 16px;
    font-size: 17px;
  }

  .pe-bloco {
    display: grid;
    gap: 8px;
    margin-top: auto;
  }

  .pe {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 14px;
    padding: 18px var(--margem);
  }

  /* Apart from the buttons of the talk itself. */
  .pe :global(.zerar) {
    margin-right: auto;
  }

  /* Two columns until the address of the audience fits in a third one. */
  @media (max-width: 1020px) {
    .tres {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .plateia {
      grid-column: 1 / -1;
      min-height: 0;
    }
  }

  @media (max-width: 760px) {
    .tres {
      grid-template-columns: minmax(0, 1fr);
    }

    section {
      min-height: 0;
      padding-right: var(--margem);
    }

    .codigo b {
      font-size: clamp(100px, 37vw, 150px);
    }

    .pin {
      font-size: clamp(72px, 27vw, 108px);
    }
  }
</style>
