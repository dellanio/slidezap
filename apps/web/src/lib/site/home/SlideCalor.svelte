<!-- The second sample slide. Like the first one, it stands for a speaker's own. -->
<script lang="ts">
  interface Props {
    lines: readonly string[];
    caption: readonly string[];
    places: readonly string[];
    label: string;
  }

  let { lines, caption, places, label }: Props = $props();

  /** Degrees above the shaded street, from the coolest place to the hottest. */
  const HEAT = [
    { degrees: 2, fill: '#1f7a55' },
    { degrees: 5, fill: '#f6b73c' },
    { degrees: 8, fill: '#ee8a3a' },
    { degrees: 11, fill: '#d9502e' },
  ];
  const bars = $derived(
    HEAT.map(({ degrees, fill }, index) => ({
      degrees,
      fill,
      place: places[index] ?? '',
      x: 690 + index * 140,
      height: 60 + degrees * 38,
    })),
  );
</script>

<svg viewBox="0 0 1280 720" role="img" aria-label={label}>
  <rect width="1280" height="720" fill="#fdf0dc" />
  <rect y="640" width="1280" height="80" fill="#44525c" />
  <g fill="#12302a">
    {#each lines as line, index (index)}
      <text x="70" y={200 + index * 104} class="titulo-slide">{line}</text>
    {/each}
    {#each caption as line, index (index)}
      <text x="74" y={400 + index * 42} font-size="32">{line}</text>
    {/each}
  </g>
  {#each bars as bar (bar.place)}
    <rect x={bar.x} y={640 - bar.height} width="116" height={bar.height} fill={bar.fill} />
    <text x={bar.x + 58} y={622 - bar.height} class="grau" text-anchor="middle">
      +{bar.degrees}°
    </text>
    <text x={bar.x + 58} y="690" font-size="28" fill="#fdf0dc" text-anchor="middle">
      {bar.place}
    </text>
  {/each}
</svg>

<style>
  svg {
    width: 100%;
    height: auto;
  }

  .titulo-slide {
    font-size: 104px;
    font-weight: 700;
    letter-spacing: -2px;
  }

  .grau {
    fill: #12302a;
    font-size: 40px;
    font-weight: 700;
  }
</style>
