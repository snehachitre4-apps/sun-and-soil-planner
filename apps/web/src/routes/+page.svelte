<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { isZip, monthDayLabel, stationPlaceName } from '@sun-and-soil/domain';
  import SetupFrame from '#lib/components/SetupFrame.svelte';
  import SproutLoader from '#lib/components/SproutLoader.svelte';
  import { lookUpClimate, type Lookup } from '#lib/climate.ts';
  import { loadSetup, saveSetup } from '#lib/setup.ts';

  let zip = $state('');
  let touched = $state(false);
  let lookup = $state<Lookup>({ kind: 'idle' });
  let showWhy = $state(false);
  let canUseLocation = $state(false);

  const zipError = $derived(touched && !isZip(zip.trim()) ? 'Type the 5 digits of your ZIP code.' : null);

  // Zone and frost dates are a one-time setup: show what this device already saved.
  onMount(() => {
    canUseLocation = 'geolocation' in navigator;
    const saved = loadSetup();
    if (saved.zip) zip = saved.zip;
    if (saved.climate) lookup = { kind: 'found', result: saved.climate };
  });

  async function byZip(event: SubmitEvent) {
    event.preventDefault();
    touched = true;
    if (!isZip(zip.trim())) return;
    lookup = { kind: 'loading' };
    lookup = await lookUpClimate({ zip: zip.trim() });
  }

  function byLocation() {
    lookup = { kind: 'loading' };
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        lookup = await lookUpClimate({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        if (lookup.kind === 'found') zip = lookup.result.zip;
      },
      () => {
        lookup = { kind: 'problem', message: 'We could not get your location. You can type your ZIP instead.' };
      },
      { timeout: 10000, maximumAge: 600000 }
    );
  }

  function next() {
    if (lookup.kind !== 'found') return;
    saveSetup({ zip: lookup.result.zip, climate: lookup.result });
    goto('/bed');
  }
</script>

<svelte:head>
  <title>Where is your garden? · Sun & Soil Planner</title>
</svelte:head>

<SetupFrame step={1}>
  {#snippet question()}
    <h1>Where is your garden?</h1>
    <p class="lead">Your ZIP code tells us your growing zone and frost dates.</p>

    <form onsubmit={byZip} novalidate>
      <label for="zip">ZIP code</label>
      <div class="row">
        <input
          id="zip"
          class="field"
          name="zip"
          inputmode="numeric"
          autocomplete="postal-code"
          maxlength="5"
          bind:value={zip}
          aria-invalid={zipError ? 'true' : undefined}
          aria-describedby={zipError ? 'zip-error' : undefined}
        />
        <button type="submit" class="btn-outline">Look up</button>
      </div>
      {#if zipError}<p id="zip-error" class="error">{zipError}</p>{/if}
    </form>

    {#if canUseLocation}
      <button type="button" class="link" onclick={byLocation}>Use my location instead</button>
    {/if}
  {/snippet}

  {#snippet answer()}
    {#if lookup.kind === 'loading'}
      <SproutLoader label="Finding your zone and frost dates…" />
    {:else if lookup.kind === 'problem'}
      <p class="error" role="alert">{lookup.message}</p>
    {:else if lookup.kind === 'found'}
      {@const r = lookup.result}
      <section aria-label="Your growing conditions" class="facts">
        <div class="item">
          <span class="label">Near {stationPlaceName(r.station)}</span>
          <span class="zone">{r.zone ? `Zone ${r.zone.label}` : 'Zone unknown'}</span>
        </div>
        {#if r.station.frostFree}
          <div class="item"><span class="label">Frost</span><span class="value">None in a normal year</span></div>
        {:else}
          <div class="item">
            <span class="label">Last spring frost</span><span class="value">{monthDayLabel(r.station.lastSpring32F)}</span>
          </div>
          <div class="item">
            <span class="label">First fall frost</span><span class="value">{monthDayLabel(r.station.firstFall32F)}</span>
          </div>
        {/if}
      </section>
      <p class="muted">
        <strong>Zone</strong> means how cold your winters get. <strong>Frost dates</strong> are when nights usually
        stop, and start, dropping below freezing.
      </p>
      <button type="button" class="link small" aria-expanded={showWhy} aria-controls="why" onclick={() => (showWhy = !showWhy)}>
        {showWhy ? 'Hide where this comes from' : 'Where does this come from?'}
      </button>
      {#if showWhy}
        <p id="why" class="why">
          Zone: USDA 2023 Plant Hardiness Zone map for ZIP {r.zip} (USDA ARS and Oregon State PRISM).
          Frost dates: the dates with a 50% chance of the last and first 32 °F night, from NOAA 1991–2020
          climate normals at the {r.station.name} station, {r.stationDistanceMi} mi from the centre of your ZIP.
        </p>
      {/if}
      <button type="button" class="btn-primary next" onclick={next}>Next: your bed</button>
    {:else}
      <!-- Computers only: a quiet preview of what the lookup fills in, so the right side is not empty. -->
      <section class="facts preview" aria-hidden="true">
        <div class="item"><span class="label">Your growing zone</span><span class="value">—</span></div>
        <div class="item"><span class="label">Last spring frost</span><span class="value">—</span></div>
        <div class="item"><span class="label">First fall frost</span><span class="value">—</span></div>
      </section>
    {/if}
  {/snippet}
</SetupFrame>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  label {
    font-size: 16px;
    font-weight: 600;
  }
  .row {
    display: flex;
    gap: 10px;
  }
  .row .field {
    flex: 1;
  }
  .zone {
    font-family: var(--font-heading);
    font-size: 26px;
    font-weight: 700;
    color: var(--accent);
  }
  .link.small {
    font-size: 15px;
    text-decoration: none;
    margin-top: -10px;
  }
  .why {
    margin: -6px 0 0;
    padding-top: 12px;
    font-size: 14px;
    color: var(--muted);
    border-top: 1px solid var(--line);
  }
  .next {
    align-self: stretch;
  }
  .preview {
    display: none;
  }
  @media (min-width: 900px) {
    .preview {
      display: flex;
    }
    .next {
      align-self: flex-start;
    }
  }
</style>
