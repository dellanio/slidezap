<!--
  The sample slide of the opening picture. It stands for a speaker's own slide, so its colours
  are those of the drawing and not of the theme.
-->
<script lang="ts">
  interface Props {
    /** The title, one line per entry. */
    lines: readonly string[];
    caption: readonly string[];
    label: string;
  }

  let { lines, caption, label }: Props = $props();

  const windows = [
    { fill: '#b98f63', xs: [722, 774], ys: [294, 356, 418, 480] },
    { fill: '#a86f4a', xs: [892, 944, 996], ys: [364, 426, 488] },
    { fill: '#c39a6b', xs: [1102, 1154, 1206], ys: [264, 326, 388, 450, 512] },
  ];
  /** x, y, width and height of the trunk, then the crown: cx, cy, r and shade. */
  const trees = [
    {
      trunk: [792, 483, 17, 83],
      crown: [
        [800, 423, 92, '#1f7a55'],
        [743, 460, 57, '#1f7a55'],
        [861, 460, 55, '#176246'],
        [777, 400, 46, '#35996e'],
      ],
    },
    {
      trunk: [1001, 472, 19, 94],
      crown: [
        [1010, 405, 104, '#1f7a55'],
        [946, 446, 64, '#1f7a55'],
        [1079, 446, 62, '#176246'],
        [984, 379, 52, '#35996e'],
      ],
    },
    {
      trunk: [1192, 490, 15, 76],
      crown: [
        [1200, 436, 84, '#1f7a55'],
        [1148, 469, 52, '#1f7a55'],
        [1255, 469, 50, '#176246'],
        [1179, 415, 42, '#35996e'],
      ],
    },
  ] as const;
</script>

<svg viewBox="0 0 1280 720" role="img" aria-label={label}>
  <rect width="1280" height="720" fill="#c7e6e4" />
  <circle cx="1130" cy="120" r="66" fill="#f6b73c" />
  <rect x="700" y="260" width="150" height="300" fill="#efd9b8" />
  <rect x="870" y="330" width="190" height="230" fill="#e6b98d" />
  <rect x="1080" y="230" width="200" height="330" fill="#f3e3c8" />
  {#each windows as block (block.fill)}
    <g fill={block.fill}>
      {#each block.ys as y (y)}
        {#each block.xs as x (x)}
          <rect {x} {y} width="26" height="34" />
        {/each}
      {/each}
    </g>
  {/each}
  <rect y="560" width="1280" height="34" fill="#e8dcc6" />
  <rect y="594" width="1280" height="126" fill="#44525c" />
  <path
    d="M0 654h150M230 654h150M460 654h150M690 654h150M920 654h150M1150 654h130"
    stroke="#f3e7c9"
    stroke-width="7"
  />
  <path d="M690 594h560l-70 60H640z" fill="#2e3a42" />
  {#each trees as tree (tree.trunk[0])}
    <rect
      x={tree.trunk[0]}
      y={tree.trunk[1]}
      width={tree.trunk[2]}
      height={tree.trunk[3]}
      fill="#6b4a34"
    />
    {#each tree.crown as [cx, cy, r, fill] (cx)}
      <circle {cx} {cy} {r} {fill} />
    {/each}
  {/each}
  <circle cx="900" cy="528" r="11" fill="#7a4b33" />
  <path d="M886 544h28l5 46h-38z" fill="#d9502e" />
  <circle cx="935" cy="528" r="11" fill="#7a4b33" />
  <path d="M921 544h28l5 46h-38z" fill="#2b5f9e" />
  <g fill="#12302a">
    {#each lines as line, index (index)}
      <text x="70" y={200 + index * 104} class="titulo-slide">{line}</text>
    {/each}
    {#each caption as line, index (index)}
      <text x="74" y={480 + index * 40} font-size="30">{line}</text>
    {/each}
  </g>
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
</style>
