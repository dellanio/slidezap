<script lang="ts">
  import { common } from '#lib/i18n/common/index.ts';

  interface Props {
    rotulo: string;
    ligada?: boolean;
    disabled?: boolean;
    /** For rows where the context already says what the switch is about. */
    ocultarRotulo?: boolean;
    onchange?: (ligada: boolean) => void;
  }

  let {
    rotulo,
    ligada = $bindable(false),
    disabled = false,
    ocultarRotulo = false,
    onchange,
  }: Props = $props();
  const t = $derived(common());
</script>

<label class={['chave', { desligada: disabled }]}>
  <input
    type="checkbox"
    role="switch"
    checked={ligada}
    {disabled}
    onchange={(event) => {
      ligada = event.currentTarget.checked;
      onchange?.(ligada);
    }}
  />
  <span class="trilho" aria-hidden="true"></span>
  <span class={{ 'visualmente-oculto': ocultarRotulo }}>{rotulo}</span>
  <!-- The switch role already announces the state; the word is for the eyes. -->
  <span class="estado" aria-hidden="true">{ligada ? t.on : t.off}</span>
</label>

<style>
  .chave {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    cursor: pointer;
  }

  .desligada {
    cursor: default;
    opacity: 0.6;
  }

  input {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    opacity: 0;
  }

  .trilho {
    position: relative;
    flex: none;
    width: 58px;
    height: 32px;
    background: var(--papel);
    box-shadow: inset 0 0 0 3px var(--tinta);
  }

  .trilho::after {
    content: '';
    position: absolute;
    top: 7px;
    bottom: 7px;
    left: 7px;
    width: 18px;
    background: var(--tinta);
  }

  input:checked + .trilho {
    background: var(--violeta);
    box-shadow: inset 0 0 0 3px var(--papel);
  }

  input:checked + .trilho::after {
    left: 33px;
    background: var(--papel);
  }

  input:focus-visible + .trilho {
    outline: 4px solid var(--indigo);
    outline-offset: 3px;
    box-shadow: 0 0 0 3px var(--papel);
  }

  .estado {
    flex: none;
    font-weight: 700;
  }
</style>
