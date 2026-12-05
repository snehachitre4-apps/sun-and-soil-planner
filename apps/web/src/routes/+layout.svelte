<script lang="ts">
  import '@fontsource-variable/source-serif-4';
  import '@fontsource-variable/source-sans-3';
  import '#lib/theme.css';
  import { onMount } from 'svelte';
  import SproutLogo from '#lib/components/SproutLogo.svelte';
  import { account, checkSession } from '#lib/account.svelte.ts';

  let { children } = $props();
  onMount(checkSession);
</script>

<div class="app">
  <header>
    <div class="bar">
      <a class="brand" href="/"><span class="mark"><SproutLogo /></span>Sun &amp; Soil</a>
      {#if account.checked}
        <a class="who" href="/account">{account.user ? 'Account' : 'Sign in'}</a>
      {/if}
    </div>
  </header>
  {@render children()}
</div>

<style>
  /* Phones get one column; computers get the full width (see --page-max and --gutter in theme.css). */
  .app {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }
  header {
    border-bottom: 1px solid var(--line);
  }
  .bar {
    max-width: var(--page-max);
    margin: 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 18px var(--gutter);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
    font-family: var(--font-heading);
    font-size: 20px;
    font-weight: 700;
  }
  .brand {
    color: inherit;
    text-decoration: none;
  }
  .who {
    min-height: var(--tap);
    display: flex;
    align-items: center;
    padding: 0 4px;
    color: var(--accent);
    font-weight: 600;
  }
  .mark {
    display: flex;
    color: var(--accent);
  }
</style>
