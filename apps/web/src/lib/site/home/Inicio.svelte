<!-- The home page, in the language of its address. -->
<script lang="ts">
  import { parseCode, type SignupMode } from '@slidezap/protocol';
  import { onMount } from 'svelte';
  import { APP_ORIGIN } from '$app/env/public';
  import { resolve } from '$app/paths';
  import { common } from '#lib/i18n/common/index.ts';
  import { locale } from '#lib/i18n/locale.svelte.ts';
  import { site } from '#lib/i18n/site/index.ts';
  import { PAGES } from '#lib/site/addresses.ts';
  import { questionsOf, speakerLines, stepsOf } from '#lib/site/content.ts';
  import { GUIDE_LINKS, GUIDES_TITLE } from '#lib/site/guides/links.ts';
  import Aparelhos from '#lib/site/home/Aparelhos.svelte';
  import BotaoSeta from '#lib/site/home/BotaoSeta.svelte';
  import CodigoSala from '#lib/site/home/CodigoSala.svelte';
  import ControleExemplo from '#lib/site/home/ControleExemplo.svelte';
  import Conversa from '#lib/site/home/Conversa.svelte';
  import { entrada } from '#lib/site/home/entrada.ts';
  import Momentos from '#lib/site/home/Momentos.svelte';
  import { publicApi } from '#lib/site/publicApi.ts';
  import Seo from '#lib/site/Seo.svelte';
  import { structuredData } from '#lib/site/structured.ts';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Logo from '#lib/ui/Logo.svelte';
  import Topo from '#lib/ui/Topo.svelte';

  const t = $derived(site());
  /** A sentence cut in two where its last words get a colour of their own. */
  const split = (text: string, mark: string) =>
    text.endsWith(mark) ? [text.slice(0, -mark.length), mark] : [text, ''];
  const punch = $derived(split(t.headline.punch, t.headline.mark));
  const pitch = $derived(split(t.pitch, t.pitchMark));

  // Unknown until the server answers: the page then reads as it was built.
  let signup = $state<SignupMode | null>(null);
  onMount(() => {
    publicApi.config().then(
      (config) => (signup = config.signupMode),
      () => {},
    );
  });
  const createHref = $derived(
    signup === 'open' ? `${resolve('/entrar')}?modo=criar` : resolve('/entrar'),
  );

  let code = $state('');
  let submitted = $state(false);
  const parsed = $derived(parseCode(code));
  // A look-alike is reported as soon as it is typed; a short code only on submit.
  const problem = $derived.by(() => {
    if (parsed.ok || (parsed.reason === 'length' && !submitted)) return null;
    if (parsed.reason === 'ambiguous') return t.codeAmbiguous;
    return parsed.reason === 'invalid' ? t.codeInvalid : t.codeLength;
  });

  function join(event: SubmitEvent) {
    event.preventDefault();
    submitted = true;
    // The audience page is a document of its own, outside the router.
    if (parsed.ok) location.assign(`/j/${parsed.code}`);
  }
</script>

<Seo
  page="home"
  title={t.headTitle}
  description={t.description}
  origin={APP_ORIGIN}
  data={structuredData(APP_ORIGIN, t, locale.current)}
/>

<Topo>
  <nav class="menu" aria-label={common().mainMenu}>
    <a href="#passos">{t.howItWorks}</a>
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path here -->
    <a href={PAGES.privacy[locale.current]}>{common().privacy}</a>
    <Botao href={resolve('/entrar')}>{t.signIn}</Botao>
  </nav>
</Topo>

<main>
  <div class="abertura">
    <h1>
      <span class="frase">{t.headline.lead}</span>
      <span class="frase">{punch[0]}<span class="fim">{punch[1]}</span></span>
    </h1>
    <div class="entrada">
      <p class="chamada">{t.lead}</p>
      <div class="acoes">
        <BotaoSeta href={createHref} brilha>{t.create}</BotaoSeta>
        <!-- Typing again takes back the complaint about a code that was sent too short. -->
        <form onsubmit={join} oninput={() => (submitted = false)} novalidate>
          <CodigoSala
            rotulo={t.codeLabel}
            bind:valor={code}
            estado={problem ? 'errado' : parsed.ok ? 'pronto' : null}
            problema={problem ? 'code-problem' : undefined}
          />
          <BotaoSeta variante="entrar" aceso={parsed.ok}>{t.codeSubmit}</BotaoSeta>
        </form>
        <div class="problema" id="code-problem">
          {#if problem}
            <Aviso tipo="erro">{problem}</Aviso>
          {/if}
        </div>
      </div>
      {#if signup === 'invite'}
        <p class="convite">{t.inviteOnly}</p>
      {/if}
    </div>
    <Aparelhos />
  </div>

  <section class="virada" {@attach entrada()}>
    <h2>{pitch[0]}<mark>{pitch[1]}</mark></h2>
  </section>

  <Momentos />

  <Conversa />

  <ol class="passos" id="passos">
    {#each stepsOf(t) as step (step.title)}
      <li>
        <h2>{step.title}</h2>
        <p>{step.text}</p>
      </li>
    {/each}
    <li class="gratis">
      <p class="titulo">{t.free}</p>
    </li>
  </ol>

  <section class="apresentadores" aria-labelledby="apresentadores">
    <div class="celular"><ControleExemplo /></div>
    <h2 id="apresentadores">{t.speakers.title}</h2>
    <ul>
      {#each speakerLines(t) as line (line)}
        <li>{line}</li>
      {/each}
    </ul>
  </section>

  <!-- The guides exist in Portuguese only. -->
  {#if locale.current === 'pt-BR'}
    <nav class="guias" aria-labelledby="guias">
      <h2 id="guias">{GUIDES_TITLE}</h2>
      <ul>
        {#each GUIDE_LINKS as { path, name, teaser } (path)}
          <li>
            <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path here -->
            <a href={path}>{name}</a>
            <span>{teaser}</span>
          </li>
        {/each}
      </ul>
    </nav>
  {/if}

  <section class="perguntas" aria-labelledby="perguntas">
    <h2 id="perguntas">{t.questions.title}</h2>
    <div class="respostas">
      {#each questionsOf(t) as item (item.question)}
        <div>
          <h3>{item.question}</h3>
          <p>{item.answer}</p>
        </div>
      {/each}
    </div>
  </section>

  <section class="fecho" aria-labelledby="fecho" {@attach entrada()}>
    <h2 id="fecho">{t.closing.title}</h2>
    <BotaoSeta href={createHref} brilha>{t.create}</BotaoSeta>
    <p class="marca" aria-hidden="true"><Logo /></p>
  </section>
</main>

<style>
  .menu {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 28px;
  }

  .menu a:not(:global(.botao)) {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    text-decoration: none;
  }

  .abertura {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  }

  h1 {
    grid-column: 1 / -1;
    padding: 32px var(--margem) 28px;
    background: var(--violeta);
    color: var(--papel);
    font-size: min(7vw, 131px);
    line-height: 0.92;
  }

  /* One sentence to a line; where it does not fit, the sentence breaks in even lines. */
  .frase {
    display: block;
    text-wrap: balance;
  }

  .fim {
    color: var(--azul);
  }

  .entrada {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 28px;
    padding: 26px var(--margem) 30px;
    background: var(--indigo);
    color: var(--papel);
  }

  .chamada {
    max-width: 32em;
    font-size: clamp(20px, 1.7vw, 25px);
    line-height: 1.4;
  }

  .acoes {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 24px;
  }

  /* The boxes and the button share a line, or take one each where they do not fit. */
  form {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 10px 8px;
    width: 100%;
    max-width: 500px;
  }

  .problema:empty {
    display: none;
  }

  .convite {
    font-size: 16px;
  }

  /* ---------------------------------------------------------------- the turn */
  .virada {
    padding: clamp(40px, 7vw, 100px) var(--margem);
  }

  .virada h2 {
    font-size: clamp(44px, 8.4vw, 131px);
    line-height: 0.88;
    text-wrap: balance;
  }

  /* A marker drawn over the last words, no taller than the capitals: the line above is close. */
  mark {
    padding-inline: 0.06em;
    background: linear-gradient(var(--azul), var(--azul)) no-repeat 0 52% / 100% 0.86em;
    color: var(--tinta);
    transition: background-size 420ms linear 250ms;
  }

  .virada:global([data-espera]) mark {
    background-size: 0 0.86em;
    transition: none;
  }

  .passos {
    display: grid;
    grid-template-columns: 1fr 1.15fr 1.35fr 0.8fr;
    background: var(--tinta);
    color: var(--papel);
  }

  .passos li {
    padding: 22px 20px 24px var(--margem);
  }

  .passos h2 {
    color: var(--azul);
    font-size: 44px;
  }

  .passos p {
    margin-top: 4px;
  }

  .passos .gratis {
    display: flex;
    align-items: center;
    padding-left: 28px;
    background: var(--papel);
    color: var(--tinta);
  }

  .gratis p {
    margin-top: 0;
    font-size: 36px;
    line-height: 0.95;
  }

  .apresentadores {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr);
    grid-template-rows: auto 1fr;
    gap: 20px 56px;
    align-items: center;
    padding: 48px var(--margem);
    background: var(--leitura-leve);
  }

  .celular {
    grid-row: 1 / 3;
    justify-self: center;
    width: min(100%, 320px);
  }

  .guias {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr);
    gap: 20px 56px;
    padding: 48px var(--margem);
    background: var(--tinta);
    color: var(--papel);
  }

  .guias h2 {
    color: var(--azul);
    font-size: clamp(44px, 6vw, 72px);
    line-height: 0.92;
    text-wrap: balance;
  }

  .guias li {
    padding-block: 8px 12px;
  }

  .guias li + li {
    border-top: var(--linha) solid var(--papel);
  }

  .guias a {
    display: flex;
    align-items: center;
    min-height: 44px;
    font-size: clamp(20px, 1.7vw, 25px);
    font-weight: 700;
  }

  .guias span {
    display: block;
  }

  .apresentadores h2,
  .perguntas h2 {
    color: var(--destaque);
    font-size: clamp(44px, 6vw, 72px);
  }

  .apresentadores ul {
    align-self: start;
  }

  .apresentadores li {
    padding-block: 14px;
    font-size: clamp(18px, 1.5vw, 23px);
    border-bottom: var(--linha) solid var(--leitura-texto);
  }

  .perguntas {
    display: grid;
    gap: 20px;
    padding: 32px var(--margem) 44px;
  }

  .respostas {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 28px 40px;
  }

  .respostas h3 {
    font-size: 21px;
    font-weight: 700;
    line-height: 1.25;
  }

  .respostas p {
    max-width: 36em;
    margin-top: 6px;
  }

  .fecho {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 28px;
    padding: 48px var(--margem) 0;
    overflow: hidden;
    background: var(--violeta);
    color: var(--papel);
  }

  .fecho h2 {
    max-width: 14em;
    font-size: clamp(56px, 8vw, 131px);
    line-height: 0.86;
    text-wrap: balance;
  }

  /* The name rises from the foot of the page, as wide as the window, and its block rests there. */
  .marca {
    align-self: stretch;
    margin: 0.04em calc(-1 * var(--margem)) -0.028em;
    font-size: 29.8vw;
    line-height: 0.805;
    text-align: center;
    white-space: nowrap;
    transition: translate 420ms linear 200ms;
  }

  .fecho:global([data-espera]) .marca {
    translate: 0 100%;
    transition: none;
  }

  /* The two devices need the whole width before they get too small to read. */
  @media (max-width: 1000px) {
    .abertura {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (max-width: 760px) {
    .menu {
      column-gap: 20px;
    }

    .acoes {
      align-items: stretch;
    }

    .abertura,
    .passos,
    .apresentadores,
    .guias,
    .respostas {
      display: flex;
      flex-direction: column;
    }

    h1 {
      font-size: clamp(38px, 11.8vw, 80px);
    }

    .celular {
      width: min(74%, 300px);
      align-self: center;
      order: 1;
      margin-top: 16px;
    }
  }
</style>
