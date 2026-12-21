<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';
  import Icone from './Icone.svelte';

  interface Props extends Omit<HTMLInputAttributes, 'value'> {
    rotulo: string;
    valor?: string;
    dica?: string;
    erro?: string;
  }

  let {
    rotulo,
    valor = $bindable(''),
    dica,
    erro,
    id,
    oninput,
    class: extra,
    'aria-describedby': outerDescribedBy,
    'aria-invalid': outerInvalid,
    ...rest
  }: Props = $props();

  const uid = $props.id();
  const inputId = $derived(id ?? uid);
  const describedBy = $derived(
    [outerDescribedBy, dica && `${inputId}-dica`, erro && `${inputId}-erro`]
      .filter(Boolean)
      .join(' ') || undefined,
  );
</script>

<div class={['campo', extra]}>
  <label for={inputId}>{rotulo}</label>
  <input
    {...rest}
    id={inputId}
    value={valor}
    aria-invalid={erro ? 'true' : outerInvalid}
    aria-describedby={describedBy}
    oninput={(event) => {
      valor = event.currentTarget.value;
      oninput?.(event);
    }}
  />
  {#if dica}
    <p id="{inputId}-dica">{dica}</p>
  {/if}
  {#if erro}
    <p class="erro" id="{inputId}-erro" role="alert"><Icone nome="alerta" />{erro}</p>
  {/if}
</div>

<style>
  label {
    display: block;
    margin-bottom: 4px;
    font-size: 16px;
    font-weight: 700;
  }

  input {
    width: 100%;
    min-height: var(--toque);
    padding: 0 14px;
    border: 0;
    background: var(--papel);
    color: var(--tinta);
    box-shadow: inset 0 0 0 3px var(--tinta);
  }

  input::placeholder {
    color: var(--apoio);
  }

  input:focus-visible {
    box-shadow:
      inset 0 0 0 3px var(--tinta),
      0 0 0 3px var(--papel);
  }

  input:disabled {
    background: var(--lilas);
    color: var(--apoio);
  }

  p {
    margin-top: 6px;
    font-size: 16px;
  }

  .erro {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    font-weight: 700;
  }
</style>
