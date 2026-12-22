<!--
  The name as the product signs it: SLIDE, and ZAP cut out of a block of light. It takes the size of
  the text around it. On a light background, `--logo-*` swap the colours.
-->
<!-- prettier-ignore -->
<span class="logo titulo">Slide<span class="zap">Zap</span></span>

<style>
  .logo {
    color: var(--logo-letra, var(--papel));
    white-space: nowrap;
  }

  /* The block is a little taller than the capitals, which sit above the middle of the line. */
  .zap {
    margin-left: 0.035em;
    padding: 0 0.055em 0 0.07em;
    background: linear-gradient(var(--logo-bloco, var(--azul)), var(--logo-bloco, var(--azul)))
      no-repeat 0 43% / 100% 0.805em;
    color: var(--logo-zap, var(--tinta));
  }
</style>
