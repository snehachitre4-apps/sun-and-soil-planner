<script lang="ts">
  import { onMount } from 'svelte';

  type ApiState =
    | { kind: 'checking' }
    | { kind: 'ok'; time: string }
    | { kind: 'down'; reason: string };

  let api = $state<ApiState>({ kind: 'checking' });

  onMount(async () => {
    try {
      const res = await fetch('/api/health');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body: { status: string; time: string } = await res.json();
      api = { kind: 'ok', time: body.time };
    } catch (error) {
      api = { kind: 'down', reason: error instanceof Error ? error.message : 'unknown error' };
    }
  });
</script>

<svelte:head>
  <title>Sun & Soil Planner</title>
</svelte:head>

<main>
  <h1>Sun & Soil Planner</h1>
  <p>Plan a vegetable bed from your zone, frost dates, sun and seeds on hand.</p>

  <p role="status" data-testid="api-status">
    {#if api.kind === 'checking'}
      Checking the API…
    {:else if api.kind === 'ok'}
      API connected ({new Date(api.time).toLocaleTimeString()}).
    {:else}
      API not reachable: {api.reason}. Is <code>npm run dev</code> running at the repo root?
    {/if}
  </p>
</main>

<style>
  main {
    max-width: 40rem;
    margin: 4rem auto;
    padding: 0 1rem;
    font-family: system-ui, sans-serif;
    line-height: 1.5;
  }
</style>
