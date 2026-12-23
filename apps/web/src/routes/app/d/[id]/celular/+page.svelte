<!-- How the phones of the audience show a presentation. The big screen is never changed here. -->
<script lang="ts">
  import {
    PHONE_LAYOUTS,
    PHONE_PALETTES,
    colorsOf,
    type Deck,
    type DeckPhone,
    type PhoneLayout,
    type PhonePalette,
  } from '@slidezap/protocol';
  import { readPdfWords, type WordsResult } from '@slidezap/ingest';
  import { onMount } from 'svelte';
  import { beforeNavigate, goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { ApiError, api, errorMessage } from '#lib/api/index.ts';
  import { common } from '#lib/i18n/common/index.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import { account, loadAccount } from '#lib/panel/account.svelte.ts';
  import { sameTalk, withReading } from '#lib/panel/phoneChoice.ts';
  import Thumb from '#lib/panel/Thumb.svelte';
  import PhonePreview from '#lib/phone/PhonePreview.svelte';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Bloco from '#lib/ui/Bloco.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Chave from '#lib/ui/Chave.svelte';

  type Choice = PhoneLayout | 'slides';
  const CHOICES: readonly Choice[] = [...PHONE_LAYOUTS, 'slides'];

  const id = $derived(page.params['id'] ?? '');
  const t = $derived(panel().phone);

  let deck = $state.raw<Deck | null>(null);
  let stored = $state.raw<DeckPhone | null>(null);
  let rev = 0;
  let loadFailure = $state<unknown>(null);
  let usedLive = $state(false);

  let choice = $state<Choice>('poster');
  let palette = $state<PhonePalette>('slides');
  let pictures = $state<number[]>([]);
  let current = $state(1);

  const contents = $derived(new Map(stored?.slides.map(({ n, content }) => [n, content])));
  const shown = $derived(deck?.slides.find(({ n }) => n === current));
  const content = $derived(contents.get(current) ?? null);
  const kept = $derived(pictures.includes(current));
  const adapted = $derived([...contents.keys()].filter((n) => !pictures.includes(n)).length);
  const layout = $derived(choice === 'slides' ? null : choice);
  function swatch(option: PhonePalette): string[] {
    if (!stored) return [];
    const { dark, strong, second, glow, soft } = colorsOf({ palette: option, own: stored.own });
    return [dark, strong, second, glow, soft];
  }
  const isPicture = (n: number) => !contents.has(n) || pictures.includes(n);

  const changed = $derived(
    stored !== null &&
      stored.slides.length > 0 &&
      (layout !== stored.layout ||
        palette !== stored.palette ||
        [...pictures].sort().join() !== [...stored.pictures].sort().join()),
  );
  /** The model that opens selected was not chosen by anyone: leaving it loses nothing. */
  let touched = $state(false);

  function take(phone: DeckPhone | null, revision: number) {
    stored = phone;
    rev = revision;
    choice = phone?.layout ?? 'poster';
    palette = phone?.palette ?? 'slides';
    pictures = [...(phone?.pictures ?? [])];
    touched = false;
  }

  async function load() {
    loadFailure = null;
    try {
      const [detail, { phone, rev: revision }] = await Promise.all([
        api.getDeck(id),
        api.getPhone(id),
      ]);
      take(phone, revision);
      deck = detail.deck;
      const me = await loadAccount().catch(() => account.me);
      if (me?.usage.liveRoomId) {
        const room = await api.getRoom(me.usage.liveRoomId).catch(() => null);
        usedLive = room?.status === 'live' && room.deckId === id;
      }
    } catch (error) {
      loadFailure = error;
    }
  }
  onMount(load);

  function asPicture(on: boolean) {
    pictures = on ? [...pictures, current] : pictures.filter((n) => n !== current);
    touched = true;
  }

  // ---------------------------------------------------------------- saving

  let saving = $state(false);
  let saveFailure = $state<string | null>(null);
  let saved = false;

  async function write(phone: DeckPhone): Promise<DeckPhone | null> {
    try {
      const answer = await api.putPhone(id, { rev, ...phone });
      rev = answer.rev;
      return answer.phone;
    } catch (error) {
      if (!(error instanceof ApiError && error.code === 'conflict')) throw error;
      // The links or the notes changed elsewhere. They are not touched here: only the reading, if
      // it is newer, has to be the one kept.
      const newer = await api.getPhone(id);
      const { own, slides } = newer.phone ?? phone;
      const answer = await api.putPhone(id, { ...phone, own, slides, rev: newer.rev });
      rev = answer.rev;
      return answer.phone;
    }
  }

  async function save() {
    if (!stored || saving) return;
    saving = true;
    saveFailure = null;
    try {
      const { own, slides } = stored;
      await write({ layout, palette, pictures: $state.snapshot(pictures), own, slides });
      saved = true;
      await goto(resolve('/app/d/[id]', { id }));
    } catch (error) {
      saveFailure = errorMessage(error);
    }
    saving = false;
  }

  beforeNavigate((navigation) => {
    if (saved || !touched || !changed) return;
    if (navigation.willUnload || !confirm(t.leave)) navigation.cancel();
  });

  // ---------------------------------------------------------------- reading the PDF again

  type Words = Extract<WordsResult, { ok: true }>;
  let input = $state<HTMLInputElement>();
  let reading = $state(false);
  let readFailure = $state<string | null>(null);
  let doubtful = $state.raw<Words | null>(null);

  async function keep(words: Words) {
    doubtful = null;
    reading = true;
    try {
      take(await write(withReading(stored, words.phone, { sameFile: true })), rev);
    } catch (error) {
      readFailure = errorMessage(error);
    }
    reading = false;
  }

  async function chosen(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || !deck) return;
    readFailure = null;
    doubtful = null;
    reading = true;
    const upload = panel().upload;
    const words = await readPdfWords(file, {
      assetsBaseUrl: `${location.origin}/pdfjs/`,
      fallbackTitle: (n) => common().slide(n),
    }).catch(() => ({ ok: false, reason: 'corrupt' }) as const);
    reading = false;
    if (!words.ok) readFailure = upload.refusal[words.reason];
    else if (words.slides.length !== deck.slideCount) {
      readFailure = upload.wrongPages(words.slides.length, deck.slideCount);
    } else if (!sameTalk(words.slides, deck.slides)) doubtful = words;
    else await keep(words);
  }
</script>

<svelte:head>
  <title>{t.headTitle} · SlideZap</title>
</svelte:head>

{#snippet back()}
  <Botao variante="secundario" href={resolve('/app/d/[id]', { id })}>{t.back}</Botao>
{/snippet}

{#if loadFailure !== null}
  <Bloco cor="violeta" class="falha">
    <h1>{t.headTitle}</h1>
    <Aviso tipo="erro">
      {loadFailure instanceof ApiError && loadFailure.code === 'not_found'
        ? panel().editor.missing
        : errorMessage(loadFailure)}
    </Aviso>
    <div class="botoes">
      <Botao onclick={load}>{panel().retry}</Botao>
      <Botao variante="claro" href={resolve('/app')}>{panel().nav.presentations}</Botao>
    </div>
  </Bloco>
{:else if !deck}
  <Bloco cor="lilas"><p role="status">{panel().loading}</p></Bloco>
{:else}
  <Bloco cor="violeta" class="cabecalho">
    <p class="nome">{deck.title}</p>
    <h1>{t.title}</h1>
    <p>{t.lead}</p>
  </Bloco>

  {#if usedLive}
    <Aviso tipo="info">{panel().editor.liveWarning}</Aviso>
  {/if}

  {#if !stored}
    <Bloco class="leitura">
      <h2>{t.readTitle}</h2>
      <p>{t.readBody}</p>
      {#if readFailure}<Aviso tipo="erro">{readFailure}</Aviso>{/if}
      {#if doubtful}<Aviso tipo="erro">{t.otherTalk}</Aviso>{/if}
      <div class="botoes">
        <Botao disabled={reading} onclick={() => input?.click()}>
          {reading ? t.reading : t.readPdf}
        </Botao>
        {#if doubtful}
          <Botao variante="secundario" onclick={() => doubtful && keep(doubtful)}>
            {t.otherAnyway}
          </Botao>
        {/if}
        {@render back()}
      </div>
      <input
        bind:this={input}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        aria-label={t.readPdf}
        onchange={chosen}
      />
    </Bloco>
  {:else if stored.slides.length === 0}
    <Bloco class="leitura">
      <h2>{t.nothingTitle}</h2>
      <p>{t.nothing}</p>
      <div class="botoes">{@render back()}</div>
    </Bloco>
  {:else}
    <div class="escolha">
      <fieldset class="modelos">
        <legend>{t.layout}</legend>
        {#each CHOICES as option (option)}
          <label>
            <input
              type="radio"
              name="modelo"
              value={option}
              bind:group={choice}
              onchange={() => (touched = true)}
            />
            <span class="rotulo">
              {t.layouts[option].name}
              {#if (stored.layout ?? 'slides') === option}<small>{t.inUse}</small>{/if}
            </span>
            <span>{t.layouts[option].hint}</span>
          </label>
        {/each}
      </fieldset>

      <fieldset class="cores" disabled={layout === null}>
        <legend>{t.palette}</legend>
        {#if layout === null}<p>{t.noPalette}</p>{/if}
        {#each PHONE_PALETTES as option (option)}
          <label class="paleta">
            <input
              type="radio"
              name="cores"
              value={option}
              bind:group={palette}
              onchange={() => (touched = true)}
            />
            <span class="amostra" aria-hidden="true">
              {#each swatch(option) as color, at (at)}
                <span style:background={color}></span>
              {/each}
            </span>
            <span class="rotulo">{t.palettes[option].name}</span>
            <span>{t.palettes[option].hint}</span>
          </label>
        {/each}
      </fieldset>

      <section class="telao" aria-labelledby="no-telao">
        <h2 id="no-telao">{t.onScreen}</h2>
        <div class="quadro"><Thumb {deck} slide={current} /></div>
        <p>{t.pick}</p>
        <ul class="tiras">
          {#each deck.slides as slide (slide.n)}
            <li>
              <button
                type="button"
                aria-pressed={slide.n === current}
                aria-label="{common().slide(slide.n)}: {slide.title}"
                onclick={() => (current = slide.n)}
              >
                <Thumb {deck} slide={slide.n} />
                <span aria-hidden="true">
                  {slide.n}{layout && isPicture(slide.n) ? `, ${t.pictureMark}` : ''}
                </span>
              </button>
            </li>
          {/each}
        </ul>
        {#if layout}
          <p class="resumo" role="status">{t.adapted(adapted, deck.slideCount)}</p>
        {/if}
      </section>

      <section class="celular" aria-labelledby="no-celular">
        <h2 id="no-celular">{t.onPhone}</h2>
        <PhonePreview
          layout={kept ? null : layout}
          colors={colorsOf({ palette, own: stored.own })}
          {content}
          talk={deck.title}
          number={current}
          name={shown?.title ?? ''}
          src={shown ? `/img/${deck.id}/${shown.h1280}` : null}
          width={shown?.w}
          height={shown?.h}
          label={t.onPhone}
        />
        {#if layout && content}
          <Chave rotulo={t.asPicture} ligada={kept} onchange={asPicture} />
        {:else if layout}
          <p>{t.unread}</p>
        {/if}
      </section>
    </div>

    {#if saveFailure}<Aviso tipo="erro">{saveFailure}</Aviso>{/if}
    <div class="pe">
      <Botao variante="secundario" href={resolve('/app/d/[id]', { id })}>
        {stored.layout ? t.back : t.notNow}
      </Botao>
      <Botao disabled={saving} onclick={save}>
        {saving ? panel().editor.saving : layout ? t.use : t.usePdf}
      </Botao>
    </div>
  {/if}
{/if}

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

  h2 {
    font: 700 19px/1.2 var(--fonte-texto);
    text-transform: none;
    letter-spacing: 0;
  }

  :global(.bloco.falha),
  :global(.bloco.leitura) {
    display: grid;
    gap: 16px;
    max-width: 760px;
  }

  :global(.bloco.falha) {
    max-width: none;
  }

  .botoes {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }

  .escolha {
    display: grid;
    gap: 32px 40px;
    padding: 28px var(--margem);
  }

  .telao,
  .celular {
    display: grid;
    align-content: start;
    gap: 14px;
  }

  fieldset {
    display: grid;
    align-content: start;
    gap: 4px;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    padding: 0;
    margin-bottom: 8px;
    font-size: 19px;
    font-weight: 700;
  }

  label {
    position: relative;
    display: grid;
    align-content: center;
    min-height: 62px;
    padding: 8px 16px;
    background: var(--leitura-leve);
    font-size: 16px;
    line-height: 1.25;
    cursor: pointer;
  }

  label:has(input:checked) {
    background: var(--violeta);
    color: var(--papel);
  }

  fieldset:disabled label {
    opacity: 0.55;
    cursor: default;
  }

  label input {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    opacity: 0;
  }

  label:has(input:focus-visible) {
    z-index: 1;
    outline: 4px solid var(--indigo);
    outline-offset: 3px;
    box-shadow: 0 0 0 3px var(--papel);
  }

  .rotulo {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 20px;
    font-weight: 700;
  }

  small {
    padding: 1px 8px;
    background: var(--azul);
    color: var(--tinta);
    font-size: 15px;
  }

  .paleta {
    grid-template-columns: auto minmax(0, 1fr);
    column-gap: 14px;
    align-items: center;
  }

  .amostra {
    display: flex;
    grid-row: 1 / span 2;
    width: 90px;
    height: 40px;
    box-shadow: 0 0 0 2px var(--papel);
  }

  .amostra span {
    flex: 1;
  }

  .paleta > span:last-child {
    align-self: start;
  }

  .paleta .rotulo {
    align-self: end;
  }

  .quadro {
    border: 6px solid var(--tinta);
  }

  .tiras {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    gap: 10px;
    max-height: 300px;
    padding: 6px;
    margin: 0 -6px;
    overflow-y: auto;
  }

  .tiras button {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: var(--leitura-texto);
    font-size: 15px;
    line-height: 1.5;
    text-align: left;
  }

  .tiras button[aria-pressed='true'] {
    outline: 4px solid var(--destaque);
    font-weight: 700;
  }

  .tiras button:focus-visible {
    outline: 4px solid var(--indigo);
    outline-offset: 2px;
  }

  .tiras button span {
    padding: 0 4px;
  }

  .resumo {
    padding: 14px 18px;
    background: var(--leitura-leve);
  }

  .celular {
    max-width: 280px;
  }

  .pe {
    position: sticky;
    bottom: 0;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 14px;
    padding: 14px var(--margem);
    background: var(--leitura-fundo);
    border-top: var(--linha) solid var(--leitura-texto);
  }

  /* Choosing shows at once on the phone: the phone comes first where there is one column. */
  @media (max-width: 699.98px) {
    .celular {
      order: -1;
    }
  }

  /* No choice pushes the phone out of sight: it stays while the choices scroll by. */
  @media (min-width: 700px) {
    .escolha {
      grid-template-columns: minmax(0, 1fr) 280px;
    }

    .celular {
      position: sticky;
      top: 16px;
      grid-row: 1 / span 3;
      grid-column: 2;
      align-self: start;
    }

    .modelos,
    .cores,
    .telao {
      grid-column: 1;
    }
  }

  @media (min-width: 960px) {
    .escolha {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 280px;
      column-gap: 28px;
    }

    .modelos,
    .cores {
      grid-row: 1;
    }

    .cores {
      grid-column: 2;
    }

    .telao {
      grid-row: 2;
      grid-column: 1 / span 2;
    }

    .celular {
      grid-row: 1 / span 2;
      grid-column: 3;
    }
  }

  @media (min-width: 1240px) {
    .escolha {
      grid-template-columns: minmax(0, 5fr) minmax(0, 6fr) minmax(0, 7fr) 280px;
    }

    .telao {
      grid-row: 1;
      grid-column: 3;
    }

    .celular {
      grid-row: 1;
      grid-column: 4;
    }
  }
</style>
