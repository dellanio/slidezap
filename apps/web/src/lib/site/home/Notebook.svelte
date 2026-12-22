<!--
  A laptop drawn around its content, which is laid out as a 1280×800 screen: `--u` is one of its
  pixels. The only rounded shapes of the site are those of real devices.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

<div class="notebook">
  <div class="tampa">
    <div class="tela">{@render children()}</div>
    <span class="camera"></span>
  </div>
  <div class="base"></div>
</div>

<style>
  .notebook {
    width: 100%;
    container-type: inline-size;
  }

  .tampa {
    position: relative;
    width: 84%;
    margin: 0 auto;
    padding: 1.5cqw 1.3cqw 1.7cqw;
    border: 0.35cqw solid #aeb3be;
    border-bottom: 0;
    border-radius: 2.6cqw 2.6cqw 0 0;
    background: #101014;
  }

  .tela {
    --u: calc(80.7cqw / 1280);
    position: relative;
    aspect-ratio: 16 / 10;
    overflow: hidden;
    border-radius: 0.7cqw 0.7cqw 0 0;
    background: var(--tinta);
  }

  /* The notch, over the middle of the upper edge of the screen. */
  .camera {
    position: absolute;
    top: 1.4cqw;
    left: 50%;
    width: 9cqw;
    height: 1.5cqw;
    border-radius: 0 0 0.8cqw 0.8cqw;
    background: #101014;
    translate: -50% 0;
  }

  .base {
    position: relative;
    height: 2.5cqw;
    border-radius: 0.3cqw 0.3cqw 2.4cqw 2.4cqw;
    background: #d5d8df;
    box-shadow: inset 0 -0.9cqw 0 #9da3af;
  }

  /* Where a finger opens the lid. */
  .base::before {
    position: absolute;
    left: 50%;
    width: 14cqw;
    height: 0.9cqw;
    border-radius: 0 0 0.8cqw 0.8cqw;
    background: #aeb3be;
    content: '';
    translate: -50% 0;
  }
</style>
