<script lang="ts">
  import { CONTACT_EMAIL } from '$app/env/public';
  import { site } from '#lib/i18n/site/index.ts';
  import PaginaMinima from '#lib/ui/PaginaMinima.svelte';

  const t = $derived(site());
</script>

<PaginaMinima titulo={t.privacyTitle}>
  <p>{t.maintainer(CONTACT_EMAIL)}</p>
</PaginaMinima>
