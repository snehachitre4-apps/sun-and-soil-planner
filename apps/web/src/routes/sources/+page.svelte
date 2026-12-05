<script lang="ts">
  import { onMount } from 'svelte';
  import type { Source } from '@sun-and-soil/domain';
  import { loadCompanionPlants, loadCompanions, loadCrops, loadPlantingTimes } from '#lib/crops.ts';

  /** Every guide the app's facts come from, in one place, instead of a link after every line. */
  let groups = $state<{ title: string; sources: Source[] }[] | null>(null);
  let problem = $state(false);

  onMount(async () => {
    try {
      const [crops, pairs, helpers, times] = await Promise.all([loadCrops(), loadCompanions(), loadCompanionPlants(), loadPlantingTimes()]);
      groups = [
        { title: 'Crops, spacing, height and trellises', sources: Object.values(crops.sources) },
        { title: 'Vegetables that grow well together', sources: Object.values(pairs.sources) },
        { title: 'Herbs and flowers', sources: Object.values(helpers.sources) },
        { title: 'When to plant, harden off and thin', sources: Object.values(times.sources) }
      ];
    } catch {
      problem = true;
    }
  });

  const CLIMATE = [
    { publisher: 'USDA Agricultural Research Service and Oregon State University PRISM Group', title: '2023 USDA Plant Hardiness Zone Map (by ZIP code)', url: 'https://prism.oregonstate.edu/phzm' },
    { publisher: 'NOAA National Centers for Environmental Information', title: 'U.S. Climate Normals 1991-2020 (freeze dates)', url: 'https://www.ncei.noaa.gov/products/land-based-station/us-climate-normals' },
    { publisher: 'U.S. Census Bureau', title: 'ZIP Code Tabulation Area gazetteer (ZIP centres)', url: 'https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html' }
  ];
</script>

<svelte:head>
  <title>Sources · Sun & Soil Planner</title>
</svelte:head>

<main>
  <h1>Sources</h1>
  <p class="lead">Every gardening fact in this app comes from a university extension guide or a government data set. Plants you add with your own numbers are marked "your numbers".</p>

  <section>
    <h2>Your zone and frost dates</h2>
    <ul>
      {#each CLIMATE as s (s.url)}
        <li><a class="link" href={s.url} target="_blank" rel="noopener">{s.title}</a><span class="muted"> · {s.publisher}</span></li>
      {/each}
    </ul>
  </section>

  {#if problem}
    <p class="error" role="alert">We could not load the guide list. Is the planner running?</p>
  {:else if groups}
    {#each groups as g (g.title)}
      <section>
        <h2>{g.title}</h2>
        <ul>
          {#each g.sources as s (s.url)}
            <li><a class="link" href={s.url} target="_blank" rel="noopener">{s.title}</a><span class="muted"> · {s.publisher}</span></li>
          {/each}
        </ul>
      </section>
    {/each}
  {/if}
</main>

<style>
  main {
    width: 100%;
    max-width: var(--page-max);
    margin: 0 auto;
    padding: 22px var(--gutter) 40px;
  }
  h1 {
    font-size: 28px;
    margin: 0;
  }
  .lead {
    color: var(--muted);
    max-width: 640px;
  }
  section {
    border-top: 1px solid var(--line);
    padding-top: 16px;
    margin-top: 20px;
  }
  h2 {
    font-size: 21px;
    margin: 0 0 8px;
  }
  ul {
    margin: 0;
    padding-left: 20px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  @media (min-width: 900px) {
    main {
      padding-top: 48px;
    }
    h1 {
      font-size: 40px;
    }
  }
</style>
