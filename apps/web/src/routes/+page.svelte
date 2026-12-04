<script lang="ts">
  import { isZip, monthDayLabel, stationPlaceName } from '@sun-and-soil/domain';
  import SproutLoader from '#lib/components/SproutLoader.svelte';
  import { lookUpClimate, type Lookup } from '#lib/climate.ts';

  let zip = $state('');
  let touched = $state(false);
  let lookup = $state<Lookup>({ kind: 'idle' });
  let showWhy = $state(false);

  const zipError = $derived(touched && !isZip(zip.trim()) ? 'Type the 5 digits of your ZIP code.' : null);
  const canUseLocation = typeof navigator !== 'undefined' && 'geolocation' in navigator;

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
</script>

<svelte:head>
  <title>Where is your garden? · Sun & Soil Planner</title>
</svelte:head>

<main>
  <div class="steps" aria-hidden="true"><span class="on"></span><span></span><span></span></div>

  <div class="layout">
  <div class="intro">
  <p class="step">Step 1 of 3</p>
  <h1>Where is your garden?</h1>
  <p class="lead">Your ZIP code tells us your growing zone and frost dates.</p>

  <form onsubmit={byZip} novalidate>
    <label for="zip">ZIP code</label>
    <div class="row">
      <input
        id="zip"
        name="zip"
        inputmode="numeric"
        autocomplete="postal-code"
        maxlength="5"
        bind:value={zip}
        aria-invalid={zipError ? 'true' : undefined}
        aria-describedby={zipError ? 'zip-error' : undefined}
      />
      <button type="submit" class="secondary">Look up</button>
    </div>
    {#if zipError}<p id="zip-error" class="error">{zipError}</p>{/if}
  </form>

  {#if canUseLocation}
    <button type="button" class="link" onclick={byLocation}>Use my location instead</button>
  {/if}
  </div>

  <div class="panel" aria-live="polite">
    {#if lookup.kind === 'loading'}
      <SproutLoader label="Finding your zone and frost dates…" />
    {:else if lookup.kind === 'problem'}
      <p class="error" role="alert">{lookup.message}</p>
    {:else if lookup.kind === 'found'}
      {@const r = lookup.result}
      <section aria-label="Your growing conditions" class="result">
        <div class="item first">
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
        <p class="tip">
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
      </section>
    {:else}
      <!-- Computers only: a quiet preview of what the lookup fills in, so the right side is not empty. -->
      <section class="preview" aria-hidden="true">
        <div class="item first"><span class="label">Your growing zone</span><span class="value">—</span></div>
        <div class="item"><span class="label">Last spring frost</span><span class="value">—</span></div>
        <div class="item"><span class="label">First fall frost</span><span class="value">—</span></div>
      </section>
    {/if}
  </div>
  </div>
</main>

<style>
  main {
    width: 100%;
    max-width: var(--page-max);
    margin: 0 auto;
    padding: 14px var(--gutter) 32px;
  }
  .steps {
    display: flex;
    gap: 6px;
  }
  .steps span {
    flex: 1;
    height: 6px;
    border-radius: 3px;
    background: var(--line);
  }
  .steps .on {
    background: var(--accent);
  }
  .layout,
  .intro {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .layout {
    padding-top: 22px;
  }
  .preview {
    display: none;
  }
  .step {
    margin: 0 0 -10px;
    font-size: 15px;
    color: var(--muted);
  }
  h1 {
    font-size: 28px;
  }
  .lead {
    margin: 0;
    color: var(--muted);
  }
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
  input {
    flex: 1;
    min-width: 0;
    min-height: 52px;
    padding: 0 14px;
    font: inherit;
    font-size: 20px;
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--line);
  }
  input[aria-invalid='true'] {
    border-color: var(--danger);
  }
  button {
    font: inherit;
    cursor: pointer;
  }
  .secondary {
    min-height: 52px;
    padding: 0 18px;
    border-radius: var(--radius);
    font-size: 17px;
    font-weight: 600;
    background: var(--surface);
    color: var(--accent);
    border: 2px solid var(--accent);
  }
  .link {
    align-self: flex-start;
    min-height: 44px;
    padding: 0;
    font-size: 16px;
    font-weight: 600;
    background: transparent;
    border: 0;
    color: var(--accent);
    text-decoration: underline;
  }
  .link.small {
    font-size: 15px;
    text-decoration: none;
  }
  .error {
    margin: 0;
    color: var(--danger);
    font-weight: 600;
  }
  .result {
    display: flex;
    flex-direction: column;
  }
  .item {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 0;
    border-bottom: 1px solid var(--line);
  }
  .item.first {
    padding: 14px 0;
    border-top: 1px solid var(--line);
  }
  .label {
    font-size: 16px;
    color: var(--muted);
  }
  .zone {
    font-family: var(--font-heading);
    font-size: 26px;
    font-weight: 700;
    color: var(--accent);
  }
  .value {
    font-size: 18px;
    font-weight: 700;
  }
  .tip {
    margin: 12px 0 0;
    font-size: 15px;
    line-height: 1.45;
    color: var(--muted);
  }
  .tip strong {
    color: var(--text);
  }
  .why {
    margin: 0;
    padding-top: 12px;
    font-size: 14px;
    color: var(--muted);
    border-top: 1px solid var(--line);
  }
  /* Computers: the question on the left, the answer on the right. */
  @media (min-width: 900px) {
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 72px;
      padding-top: 48px;
      align-items: start;
    }
    h1 {
      font-size: 40px;
    }
    .lead {
      font-size: 19px;
    }
    .preview {
      display: flex;
      flex-direction: column;
    }
  }
</style>
