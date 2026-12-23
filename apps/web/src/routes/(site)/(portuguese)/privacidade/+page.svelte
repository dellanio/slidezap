<script lang="ts">
  import { APP_ORIGIN, CONTACT_EMAIL, PUBLIC_ANALYTICS_ID } from '$app/env/public';
  import LegalPage from '#lib/site/LegalPage.svelte';
</script>

<LegalPage
  document="privacy"
  contact={CONTACT_EMAIL}
  origin={APP_ORIGIN}
  countsVisits={PUBLIC_ANALYTICS_ID !== ''}
/>
