<script lang="ts">
  import { iconFor } from '#lib/icons.ts';
  let { cropId, size = 22 }: { cropId: string; size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={iconFor(cropId)} /></svg>
