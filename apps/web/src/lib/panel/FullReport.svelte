<!--
  The detailed report of a finished talk, under its summary: along the talk, slide by slide,
  by kind of reaction, by poll, by link and, when one was played, its quiz.
-->
<script lang="ts">
  import { REACTION_KINDS, type ReportResponse, type RoomReport } from '@slidezap/protocol';
  import { common } from '#lib/i18n/common/index.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import Botao from '#lib/ui/Botao.svelte';
  import BarList from './BarList.svelte';
  import Columns from './Columns.svelte';
  import { downloadJson } from './download.ts';
  import NumberTable from './NumberTable.svelte';
  import QuizResult from './QuizResult.svelte';
  import { barsOf, coarsen, duration, exportName, exportOf, moment } from './report.ts';

  interface Props {
    room: ReportResponse['room'];
    summary: NonNullable<ReportResponse['summary']>;
    full: RoomReport;
  }

  let { room, summary, full }: Props = $props();

  const t = $derived(panel().report.full);
  const number = (value: number) => value.toLocaleString(panel().localeTag);

  const along = $derived(coarsen(full));
  const joined = $derived(along.points.some((point) => point.connected > 0));
  const reacted = $derived(summary.reactionsTotal > 0);
  const slideReactions = $derived(full.slides.some((slide) => slide.reactions > 0));
  const slideClicks = $derived(full.slides.some((slide) => slide.clicks > 0));

  const kinds = $derived(
    barsOf(
      REACTION_KINDS.map((kind) => ({
        label: common().reactions[kind],
        value: summary.reactionsByKind[kind] ?? 0,
      })).filter((entry) => entry.value > 0),
    ),
  );
  const links = $derived(
    barsOf(
      full.links.map((link) => ({ label: t.linkOf(link.slide, link.label), value: link.clicks })),
    ),
  );

  const at = (index: number) => moment(along.points[index]?.t ?? 0);
  const lastMoment = $derived(at(along.points.length - 1));
  const slideName = (index: number) => t.slide(full.slides[index]?.n ?? 1);
  const lastSlide = $derived(slideName(full.slides.length - 1));

  function save() {
    downloadJson(
      exportName(room.deckTitle, full.startedAt),
      exportOf(room, summary, full, Date.now()),
    );
  }
</script>

<div class="relatorio">
  <div class="topo">
    <h2>{t.title}</h2>
    <Botao onclick={save}>{t.export}</Botao>
    <p>{full.quiz ? t.quizExportHint : t.exportHint}</p>
  </div>

  <section aria-labelledby="ao-longo">
    <h2 id="ao-longo">{t.along}</h2>
    <p>{t.windows(duration(along.stepSeconds))}</p>
    <div class="desenhos">
      {#if joined}
        <Columns
          title={t.people}
          values={along.points.map((point) => point.connected)}
          describe={(index) => t.peopleAt(at(index), along.points[index]?.connected ?? 0)}
          first={at(0)}
          last={lastMoment}
        />
      {:else}
        <p>{panel().report.nobody}.</p>
      {/if}
      {#if reacted}
        <Columns
          title={t.reactions}
          values={along.points.map((point) => point.reactions)}
          describe={(index) => t.reactionsAt(at(index), along.points[index]?.reactions ?? 0)}
          first={at(0)}
          last={lastMoment}
        />
      {:else}
        <p>{t.noReactions}</p>
      {/if}
    </div>
    <NumberTable
      summary={t.alongTable}
      caption={t.windows(duration(along.stepSeconds))}
      head={[t.moment, t.people, t.reactions]}
      rows={along.points.map((point) => [
        moment(point.t),
        number(point.connected),
        number(point.reactions),
      ])}
    />
  </section>

  <section aria-labelledby="por-slide">
    <h2 id="por-slide">{t.bySlide}</h2>
    <div class="desenhos">
      <Columns
        title={t.time}
        values={full.slides.map((slide) => slide.seconds)}
        describe={(index) => `${slideName(index)}: ${duration(full.slides[index]?.seconds ?? 0)}`}
        first={slideName(0)}
        last={lastSlide}
      />
      {#if slideReactions}
        <Columns
          title={t.slideReactions}
          values={full.slides.map((slide) => slide.reactions)}
          describe={(index) => t.reactionsAt(slideName(index), full.slides[index]?.reactions ?? 0)}
          first={slideName(0)}
          last={lastSlide}
        />
      {/if}
      {#if slideClicks}
        <Columns
          title={t.slideClicks}
          values={full.slides.map((slide) => slide.clicks)}
          describe={(index) => t.clicksAt(slideName(index), full.slides[index]?.clicks ?? 0)}
          first={slideName(0)}
          last={lastSlide}
        />
      {/if}
    </div>
    <NumberTable
      summary={t.slideTable}
      caption={t.slideCaption}
      head={[t.slideHead, t.timeHead, t.reactions, t.clicks]}
      rows={full.slides.map((slide) => [
        number(slide.n),
        duration(slide.seconds),
        number(slide.reactions),
        number(slide.clicks),
      ])}
    />
  </section>

  <div class="metades">
    <section aria-labelledby="por-tipo">
      <h2 id="por-tipo">{t.byKind}</h2>
      {#if kinds.length}
        <BarList bars={kinds} />
      {:else}
        <p>{t.noReactions}</p>
      {/if}
    </section>

    <section aria-labelledby="por-link">
      <h2 id="por-link">{t.byLink}</h2>
      {#if links.length}
        <BarList bars={links} />
      {:else}
        <p>{t.noLinks}</p>
      {/if}
    </section>
  </div>

  <section aria-labelledby="votacoes">
    <h2 id="votacoes">{t.polls}</h2>
    {#if summary.polls.length}
      <table>
        <thead>
          <tr>
            <th scope="col">{t.pollHead}</th>
            <th scope="col">{t.agreed}</th>
            <th scope="col">{t.disagreed}</th>
          </tr>
        </thead>
        <tbody>
          {#each summary.polls as poll, index (index)}
            <tr>
              <th scope="row">{t.poll(index + 1, poll.slide)}</th>
              <td>{number(poll.up)}</td>
              <td>{number(poll.down)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p>{t.noPolls}</p>
    {/if}
  </section>

  {#if full.quiz}
    <QuizResult quiz={full.quiz} />
  {/if}
</div>

<style>
  .relatorio {
    border-top: var(--linha) solid var(--leitura-texto);
  }

  .topo {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px 24px;
    padding: 20px var(--margem);
    background: var(--leitura-leve);
  }

  .topo h2 {
    font-size: clamp(42px, 6vw, 60px);
  }

  .topo p {
    flex-basis: 100%;
  }

  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 14px;
    padding: 24px var(--margem);
    border-bottom: var(--linha) solid var(--leitura-texto);
  }

  .desenhos {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
  }

  .metades {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  table {
    width: 100%;
    max-width: 40em;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }

  th,
  td {
    padding: 8px 4px;
    border-bottom: 1px solid var(--leitura-texto);
    text-align: right;
  }

  th:first-child {
    text-align: left;
  }

  @media (max-width: 760px) {
    .metades {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
