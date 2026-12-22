<script lang="ts">
  import { CONTACT_EMAIL } from '$app/env/public';
  import LegalPage from '#lib/site/LegalPage.svelte';
</script>

<LegalPage document="privacy" contact={CONTACT_EMAIL} />
