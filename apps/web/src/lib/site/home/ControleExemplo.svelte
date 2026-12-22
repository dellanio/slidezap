<!-- The remote on the speaker's own phone, as in the real page: notes, timer and a huge "next". -->
<script lang="ts">
  import { common } from '#lib/i18n/common/index.ts';
  import { remote } from '#lib/i18n/remote/index.ts';
  import { site } from '#lib/i18n/site/index.ts';
  import Icone from '#lib/ui/Icone.svelte';
  import Illustration from '../Illustration.svelte';
  import Telefone from './Telefone.svelte';

  const t = $derived(site().example);
  const c = $derived(common());
  const r = $derived(remote());
</script>

<div aria-hidden="true">
  <Telefone>
    <div class="topo">
      <span><b class="selo">{c.live}</b><br />{c.timer.onTime}</span>
      <span class="tempo"><b class="titulo">12:40</b><br />{c.timer.planned(40)}</span>
    </div>
    <Illustration lines={t.lines} caption={t.caption} label={t.title} />
    <p class="seguir">{r.next}<b>{t.next.title}</b></p>
    <p class="notas">{t.notes}</p>
    <div class="botoes">
      <span><Icone nome="tela" tamanho="1.5em" />{r.blackout}</span>
      <span><Icone nome="barras" tamanho="1.5em" />{r.poll}</span>
      <span><Icone nome="laser" tamanho="1.5em" />{r.laser}</span>
    </div>
    <div class="passar">
      <span class="titulo"><Icone nome="seta-esquerda" tamanho="1.3em" />{r.back}</span>
      <span class="titulo">{r.forward}<Icone nome="seta-direita" tamanho="0.8em" /></span>
    </div>
  </Telefone>
</div>

<style>
  .topo {
    display: flex;
    justify-content: space-between;
    padding: calc(10 * var(--u)) calc(16 * var(--u)) calc(12 * var(--u));
    font-weight: 700;
  }

  .selo {
    padding: calc(2 * var(--u)) calc(10 * var(--u));
    background: var(--azul);
    color: var(--tinta);
  }

  .tempo {
    text-align: right;
  }

  .tempo b {
    color: var(--azul);
    font-size: calc(58 * var(--u));
    line-height: 0.85;
  }

  .seguir {
    display: flex;
    gap: calc(12 * var(--u));
    padding: calc(12 * var(--u)) calc(16 * var(--u));
    background: var(--tinta-2);
  }

  .notas {
    flex: 1;
    padding: calc(16 * var(--u));
    font-size: calc(22 * var(--u));
    line-height: 1.35;
  }

  .botoes {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    height: calc(78 * var(--u));
    font-size: calc(16 * var(--u));
    font-weight: 700;
  }

  .botoes span {
    display: grid;
    place-content: center;
    justify-items: center;
    gap: calc(4 * var(--u));
    background: var(--tinta-3);
  }

  .botoes span:nth-child(2) {
    background: var(--tinta-2);
  }

  .passar {
    display: grid;
    grid-template-columns: 1fr 2fr;
    height: calc(176 * var(--u));
    color: var(--tinta);
  }

  .passar span {
    display: grid;
    place-content: center;
    justify-items: center;
    background: var(--papel);
    font-size: calc(34 * var(--u));
    line-height: 1;
  }

  .passar span + span {
    background: var(--azul);
    font-size: calc(72 * var(--u));
  }
</style>
