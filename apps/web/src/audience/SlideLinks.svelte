<!-- The links released so far: those of the slide in hand first, the rest slide by slide. -->
<script lang="ts">
  import type { PublicLink, PublicState } from '@slidezap/protocol';
  import { audience } from '#lib/i18n/audience/index.ts';
  import LinkList from './LinkList.svelte';
  import { groupLinks } from './view.ts';

  interface Props {
    room: PublicState;
    /** The slide whose links come first; null when no slide is in hand. */
    current?: number | null;
    onopen: (link: PublicLink) => void;
  }

  let { room, current = null, onopen }: Props = $props();
  const t = $derived(audience());
  const groups = $derived(groupLinks(room, current));
</script>

{#if groups.here.length > 0}
  <section class="aqui">
    <h2>{t.slideLinks}</h2>
    <LinkList links={groups.here} {onopen} />
  </section>
{/if}
{#if groups.others.length > 0}
  <section>
    {#if current !== null}
      <h2>{t.otherLinks}</h2>
    {/if}
    {#each groups.others as group (group.slide)}
      <h3>{t.slideTitle(group.slide, group.title)}</h3>
      <LinkList links={group.links} {onopen} />
    {/each}
  </section>
{/if}

<style>
  section {
    padding: 16px 16px 6px;
  }

  /* A link that has just arrived slides into its place. */
  .aqui :global(li) {
    animation: chegar 180ms linear;
  }

  @keyframes chegar {
    from {
      translate: -40px 0;
    }
  }

  h2 {
    font-size: 30px;
  }

  h3 {
    margin-top: 14px;
    font-size: 16px;
    overflow-wrap: anywhere;
  }
</style>
