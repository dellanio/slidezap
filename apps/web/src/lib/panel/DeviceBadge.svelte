<!-- Whether the screen or the phone is connected, always in words. -->
<script lang="ts">
  import type { DeviceStatus } from '@slidezap/protocol';
  import { panel } from '#lib/i18n/panel/index.ts';
  import Icone from '#lib/ui/Icone.svelte';

  let { status }: { status: DeviceStatus } = $props();
</script>

<span class="selo" data-status={status}>
  {#if status === 'online'}<Icone nome="check" />{/if}
  {panel().room.status[status]}
</span>

<style>
  .selo {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    background: var(--papel);
    color: var(--tinta);
    font-size: 17px;
    font-weight: 700;
    line-height: 1;
  }
</style>
