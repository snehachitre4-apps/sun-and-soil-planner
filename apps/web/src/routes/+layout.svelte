<script lang="ts">
  import '@fontsource-variable/source-serif-4';
  import '@fontsource-variable/source-sans-3';
  import '#lib/theme.css';
  import SproutLogo from '#lib/components/SproutLogo.svelte';

  let { children } = $props();
</script>

<div class="app">
  <header>
    <div class="bar">
      <span class="brand"><span class="mark"><SproutLogo /></span>Sun &amp; Soil</span>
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
  .mark {
    display: flex;
    color: var(--accent);
  }
</style>
