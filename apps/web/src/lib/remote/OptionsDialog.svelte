<!--
  What is not used on every slide: the letter of the notes, starting over the timer or the vote,
  and ending the room. Anything that cannot be undone asks a second time.
-->
<script lang="ts">
  import type { RemoteMessage } from '@slidezap/protocol';
  import { remote } from '#lib/i18n/remote/index.ts';
  import Botao from '#lib/ui/Botao.svelte';
  import Dialogo from '#lib/ui/Dialogo.svelte';
  import { NOTE_SIZES, stepNoteSize, type NoteSize } from './noteSize.ts';

  interface Props {
    open: boolean;
    live: boolean;
    pollOpen: boolean;
    noteSize: NoteSize;
    /** What the notes of this slide say, to show the letter at the chosen size. */
    sample: string;
    onnotesize: (size: NoteSize) => void;
    /** False when the tap did not count or did not leave the phone. */
    tapped: (control: string, message: RemoteMessage) => boolean;
  }

  let {
    open = $bindable(),
    live,
    pollOpen,
    noteSize,
    sample,
    onnotesize,
    tapped,
  }: Props = $props();

  type Step = 'menu' | 'timer' | 'poll' | 'end';
  let step = $state<Step>('menu');

  const t = $derived(remote());
  const confirm = $derived(
    {
      menu: null,
      timer: {
        title: t.resetTimerTitle,
        action: t.resetTimerConfirm,
        warning: t.resetTimerWarning,
        message: { type: 'timerReset' },
      },
      poll: {
        title: t.resetPollTitle,
        action: t.resetPollConfirm,
        warning: t.resetPollWarning,
        // Opening again is what starts a new count at zero.
        message: { type: 'poll', open: true },
      },
      end: {
        title: t.endTitle,
        action: t.endConfirm,
        warning: t.endWarning,
        message: { type: 'end' },
      },
    }[step] as { title: string; action: string; warning: string; message: RemoteMessage } | null,
  );

  $effect(() => {
    if (!open) step = 'menu';
  });
</script>

<!-- The remote stays dark, its dialog too. -->
<div data-theme="escura">
  <Dialogo titulo={confirm?.title ?? t.optionsTitle} bind:aberto={open}>
    <div class="menu">
      {#if confirm}
        <Botao
          disabled={!live}
          onclick={() => {
            if (tapped(step, confirm.message)) open = false;
          }}
        >
          {confirm.action}
        </Botao>
        <p class="aviso">{confirm.warning}</p>
      {:else}
        <div class="zerar">
          <Botao variante="secundario" disabled={!live} onclick={() => (step = 'timer')}>
            {t.resetTimer}
          </Botao>
          {#if pollOpen}
            <Botao variante="secundario" disabled={!live} onclick={() => (step = 'poll')}>
              {t.resetPoll}
            </Botao>
          {/if}
        </div>
        <div class="letra" role="group" aria-label={t.noteSize}>
          <p>{t.noteSize}</p>
          <div>
            <Botao
              variante="secundario"
              disabled={noteSize === NOTE_SIZES[0]}
              onclick={() => onnotesize(stepNoteSize(noteSize, -1))}
            >
              {t.noteSmaller}
            </Botao>
            <Botao
              variante="secundario"
              disabled={noteSize === NOTE_SIZES.at(-1)}
              onclick={() => onnotesize(stepNoteSize(noteSize, 1))}
            >
              {t.noteLarger}
            </Botao>
          </div>
          {#if open}
            <p class="amostra" style:font-size="{noteSize}px">{sample}</p>
          {/if}
        </div>
        <Botao onclick={() => (step = 'end')}>{t.end}</Botao>
      {/if}
    </div>
  </Dialogo>
</div>

<style>
  .menu {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  /* Side by side: with them stacked the dialog would not fit the smallest phones. */
  .zerar,
  .letra > div {
    display: grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    gap: 8px;
  }

  .zerar :global(.botao),
  .letra :global(.botao) {
    padding: 6px 8px;
  }

  /* The button that opens the confirmation and the one that confirms are far from each other. */
  .menu > :global(.botao:last-child) {
    margin-top: min(48px, 6dvh);
  }

  .aviso {
    margin-bottom: min(80px, 12dvh);
  }

  .letra {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .letra > p:first-child {
    font-weight: 700;
  }

  .amostra {
    display: -webkit-box;
    overflow: hidden;
    line-height: 1.35;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  /* "cronômetro" in a fallback font is wider than half of a 320 px phone at the usual size. */
  @media (max-width: 359px) {
    .zerar :global(.botao),
    .letra :global(.botao) {
      padding: 6px 2px;
      font-size: 16px;
    }
  }

  /* A short phone gives up the example before any button. */
  @media (max-height: 700px) {
    .amostra {
      display: none;
    }
  }
</style>
