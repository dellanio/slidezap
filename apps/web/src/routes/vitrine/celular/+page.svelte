<script lang="ts">
  // The condition is replaced at build time, so the gallery never reaches the production output.
  const gallery = import.meta.env.DEV ? import('#lib/vitrine/Celular.svelte') : null;
</script>

{#await gallery then module}
  {#if module}
    <module.default />
  {/if}
{/await}
