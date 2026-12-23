<!-- Development gallery of the phone layouts: one row for each, with every kind of slide. -->
<script lang="ts">
  import {
    PALETTES,
    PHONE_LAYOUTS,
    PLAIN_COLORS,
    type PaletteName,
    type PhoneColors,
  } from '@slidezap/protocol';
  import { loadLayout } from '#lib/phone/load.ts';
  import { PHONE_SAMPLES, SAMPLE_IMAGE } from './phone-samples.ts';

  const own: PhoneColors = {
    strong: '#c05020',
    second: '#156082',
    glow: '#f39a6c',
    soft: '#f5e3db',
    dark: '#1a2233',
    night: '#0b0d12',
  };
  const query = new URLSearchParams(location.search);
  const palettes: Record<string, PhoneColors> = { own, plain: PLAIN_COLORS, ...PALETTES };
  const colors = palettes[(query.get('cores') ?? 'own') as PaletteName] ?? own;
  const only = query.get('modelo');
  const width = Number(query.get('largura') ?? 390);
</script>

<div class="galeria">
  {#each PHONE_LAYOUTS.filter((layout) => !only || layout === only) as layout (layout)}
    <section>
      {#await loadLayout(layout) then PhoneSlide}
        {#each PHONE_SAMPLES as content, at (at)}
          <div class="celular" style:width="{width}px">
            <PhoneSlide
              {layout}
              {colors}
              {content}
              number={at + 1}
              name="Slide de exemplo"
              src={SAMPLE_IMAGE}
              heading="h3"
            />
          </div>
        {/each}
      {/await}
    </section>
  {/each}
</div>

<style>
  section {
    display: flex;
    align-items: flex-start;
    gap: 16px;
    width: max-content;
    padding: 16px;
    background: #888;
  }

  .celular {
    display: flex;
    flex: none;
    flex-direction: column;
    min-height: 655px;
  }
</style>
