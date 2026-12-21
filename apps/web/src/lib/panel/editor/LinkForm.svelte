<!-- Adding or changing one link, in a dialog. -->
<script lang="ts">
  import { LIMITS, type DeckLink } from '@slidezap/protocol';
  import { common } from '#lib/i18n/common/index.ts';
  import { panel } from '#lib/i18n/panel/index.ts';
  import Botao from '#lib/ui/Botao.svelte';
  import Campo from '#lib/ui/Campo.svelte';
  import Dialogo from '#lib/ui/Dialogo.svelte';
  import { linkFrom } from '../links.ts';

  interface Props {
    /** `null` adds a new link. */
    link: DeckLink | null;
    slideCount: number;
    aberto?: boolean;
    onsave: (link: DeckLink) => void;
  }

  let { link, slideCount, aberto = $bindable(false), onsave }: Props = $props();
  const t = $derived(panel().editor);
  const id = $props.id();

  let label = $state('');
  let url = $state('');
  let slide = $state(1);
  let invalid = $state(false);

  // Each opening starts from the link being changed.
  $effect.pre(() => {
    if (!aberto) return;
    label = link?.label ?? '';
    url = link?.url ?? '';
    slide = link?.slide ?? 1;
    invalid = false;
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const result = linkFrom({ label, url, slide }, link);
    if (!result) {
      invalid = true;
      return;
    }
    onsave(result);
    aberto = false;
  }
</script>

<Dialogo titulo={link ? t.changeLink : t.newLink} bind:aberto>
  <form {id} onsubmit={submit} novalidate>
    <Campo
      rotulo={t.url}
      type="url"
      inputmode="url"
      bind:valor={url}
      dica={t.urlHint}
      erro={invalid ? t.badUrl : undefined}
      autocapitalize="off"
      spellcheck="false"
      autocomplete="off"
      maxlength={LIMITS.linkUrl}
    />
    <Campo
      rotulo={t.label}
      bind:valor={label}
      dica={t.labelHint}
      autocomplete="off"
      maxlength={LIMITS.linkLabel}
    />
    <div>
      <label for="{id}-slide">{t.slide}</label>
      <select id="{id}-slide" bind:value={slide}>
        {#each { length: slideCount }, index (index)}
          <option value={index + 1}>{common().slide(index + 1)}</option>
        {/each}
      </select>
    </div>
  </form>
  {#snippet acoes()}
    <Botao type="submit" form={id}>{t.saveLink}</Botao>
  {/snippet}
</Dialogo>

<style>
  form {
    display: grid;
    gap: 14px;
  }

  label {
    display: block;
    margin-bottom: 4px;
    font-size: 16px;
    font-weight: 700;
  }

  select {
    width: 100%;
    min-height: var(--toque);
    padding: 0 10px;
    border: 3px solid var(--tinta);
    background: var(--papel);
    color: var(--tinta);
  }
</style>
