<!-- The two sample slides; the second one wipes over the first. -->
<script lang="ts">
  import { site } from '#lib/i18n/site/index.ts';
  import Illustration from '../Illustration.svelte';
  import SlideCalor from './SlideCalor.svelte';

  let { segundo }: { segundo: boolean } = $props();
  const t = $derived(site().example);
</script>

<div class={['slides', segundo && 'segundo']}>
  <Illustration lines={t.lines} caption={t.caption} label={t.title} />
  <div class="proximo">
    <SlideCalor {...t.next} label={t.next.title} />
  </div>
</div>

<style>
  .slides {
    position: relative;
    flex: none;
  }

  /* The phones follow the big screen: they set a delay. */
  .proximo {
    position: absolute;
    inset: 0;
    clip-path: inset(0 0 0 100%);
    transition: clip-path 200ms linear var(--atraso, 0s);
  }

  .segundo .proximo {
    clip-path: inset(0);
  }
</style>
