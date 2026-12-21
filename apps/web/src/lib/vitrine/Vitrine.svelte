<!-- Development gallery of every component in both themes. Sample content is made up. -->
<script lang="ts">
  import { REACTION_KINDS, THEMES } from '@slidezap/protocol';
  import '#lib/styles/fonts-500.css';
  import Aviso from '#lib/ui/Aviso.svelte';
  import Bloco from '#lib/ui/Bloco.svelte';
  import Botao from '#lib/ui/Botao.svelte';
  import Campo from '#lib/ui/Campo.svelte';
  import Chave from '#lib/ui/Chave.svelte';
  import Cronometro from '#lib/ui/Cronometro.svelte';
  import Dialogo from '#lib/ui/Dialogo.svelte';
  import Icone from '#lib/ui/Icone.svelte';
  import { ICONS, type IconName } from '#lib/ui/icons.ts';
  import Placar from '#lib/ui/Placar.svelte';
  import Progresso from '#lib/ui/Progresso.svelte';
  import Qr from '#lib/ui/Qr.svelte';
  import Reacoes from '#lib/ui/Reacoes.svelte';
  import Selo from '#lib/ui/Selo.svelte';
  import Slide from '#lib/ui/Slide.svelte';
  import Topo from '#lib/ui/Topo.svelte';
  import { common } from '#lib/i18n/common/index.ts';

  const icons = Object.keys(ICONS) as IconName[];
  const start = Date.now() - 18 * 60_000 - 24_000;
  const image = `data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#c7e6e4"/><circle cx="1130" cy="120" r="66" fill="#f6b73c"/><text x="70" y="220" font-family="sans-serif" font-size="110" font-weight="800" fill="#12302a">Sombra</text></svg>',
  )}`;

  let dialogOpen = $state(false);
  let chosen = $state(true);
</script>

<svelte:head>
  <title>Vitrine · SlideZap</title>
</svelte:head>

{#each THEMES as theme (theme)}
  <section data-theme={theme}>
    <Topo href={null}>
      <Selo>{common().live}</Selo>
    </Topo>
    <Bloco cor="violeta">
      <h1>Vitrine: {theme}</h1>
    </Bloco>

    <Bloco>
      <h2>Botões</h2>
      <div class="linha">
        <Botao>Criar apresentação</Botao>
        <Botao variante="secundario">Entrar na sala</Botao>
        <Botao disabled>Desligado</Botao>
        <Botao href="#topo">Botão que é link</Botao>
        <Botao href="#topo" disabled>Link desligado</Botao>
      </div>
    </Bloco>
    <Bloco cor="indigo">
      <div class="linha">
        <Botao>Principal no índigo</Botao>
        <Botao variante="claro"><Icone nome="copiar" />Copiar link</Botao>
        <Botao variante="secundario">Secundário</Botao>
      </div>
    </Bloco>
    <Bloco cor="azul">
      <div class="linha"><Botao>Principal no azul</Botao></div>
    </Bloco>

    <Bloco cor="leve">
      <h2>Campos e chaves</h2>
      <div class="coluna">
        <Campo rotulo="Título" placeholder="Cidades que esfriam" />
        <Campo rotulo="Código" valor="K7Q0" erro="O código não usa 0. Confira no telão." />
        <Campo rotulo="Desligado" valor="Não editável" disabled />
        <Chave rotulo="Mostrar o link" bind:ligada={chosen} />
        <Chave rotulo="Reações" />
        <Chave rotulo="Indisponível" disabled />
      </div>
    </Bloco>

    <Bloco>
      <h2>Avisos e progresso</h2>
      <div class="coluna">
        <Aviso>O telão caiu. Use o teclado ou o passador.</Aviso>
        <Aviso tipo="sucesso">Seu voto foi enviado.</Aviso>
        <Aviso tipo="erro">Não achamos essa sala. Confira o código no telão.</Aviso>
        <Progresso rotulo="Enviando slides" valor={14} max={24} />
        <Botao onclick={() => (dialogOpen = true)}>Abrir diálogo</Botao>
      </div>
    </Bloco>

    <Placar concordo={86} discordo={31} />
    <Placar concordo={200} discordo={1} />

    <Bloco cor="tinta">
      <h2>Cronômetro e QR</h2>
      <div class="linha">
        <Cronometro inicio={start} planejado={40} slide={13} total={24} />
        <div class="qr"><Qr texto="https://slidezap.example/j/K7QM" /></div>
      </div>
    </Bloco>

    <Bloco>
      <h2>Slides</h2>
      <div class="linha slides">
        <div><Slide numero={7} titulo="Sombra é infraestrutura" src={image} /></div>
        <div><Slide numero={8} titulo="Onde plantar primeiro" /></div>
        <div><Slide numero={9} titulo="Quatro por três" largura={1024} altura={768} /></div>
      </div>
    </Bloco>

    <div class="reacoes-demo"><Reacoes tipos={REACTION_KINDS} /></div>
    <Reacoes tipos={REACTION_KINDS.slice(0, 3)} disabled />

    <Bloco cor="leve">
      <h2>Ícones</h2>
      <ul class="icones">
        {#each icons as name (name)}
          <li><Icone nome={name} tamanho="28px" /><span>{name}</span></li>
        {/each}
      </ul>
    </Bloco>
  </section>
{/each}

<Dialogo titulo="Encerrar a palestra?" bind:aberto={dialogOpen}>
  <p>A plateia passa a ver só os links.</p>
  {#snippet acoes()}
    <Botao onclick={() => (dialogOpen = false)}>Encerrar</Botao>
  {/snippet}
</Dialogo>

<style>
  h1 {
    font-size: 52px;
  }

  h2 {
    margin-bottom: 12px;
  }

  .linha {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 16px;
  }

  .coluna {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
    max-width: 520px;
  }

  .coluna > :global(*) {
    width: 100%;
  }

  .qr {
    width: 180px;
  }

  .slides > div {
    width: min(360px, 100%);
  }

  .reacoes-demo {
    padding-block: var(--margem);
  }

  .icones {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
    gap: 16px;
  }

  .icones li {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    font-size: 15px;
  }
</style>
