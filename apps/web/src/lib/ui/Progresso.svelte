<script lang="ts">
  interface Props {
    rotulo: string;
    valor: number;
    max?: number;
  }

  let { rotulo, valor, max = 100 }: Props = $props();
  const uid = $props.id();
  const percent = $derived(
    max > 0 ? Math.round((Math.min(Math.max(valor, 0), max) / max) * 100) : 0,
  );
</script>

<div class="progresso">
  <label for={uid}><span>{rotulo}</span> <span>{percent}%</span></label>
  <progress id={uid} value={valor} {max}></progress>
</div>

<style>
  label {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 4px;
    font-weight: 700;
  }

  progress {
    display: block;
    width: 100%;
    height: 16px;
    border: 0;
    appearance: none;
    background: var(--leitura-leve);
  }

  progress::-webkit-progress-bar {
    background: var(--leitura-leve);
  }

  progress::-webkit-progress-value {
    background: var(--destaque);
  }

  progress::-moz-progress-bar {
    background: var(--destaque);
  }
</style>
