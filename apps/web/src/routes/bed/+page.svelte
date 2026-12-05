<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import {
    BED_PRESETS,
    bedAreaSqFt,
    bedOrientation,
    bedSizeLabel,
    compassPoint,
    checkBedSize,
    parseFeetInches,
    type BedOrientation,
    type BedSize
  } from '@sun-and-soil/domain';
  import SetupFrame from '#lib/components/SetupFrame.svelte';
  import BedPreview from '#lib/components/BedPreview.svelte';
  import { loadSetup, saveSetup } from '#lib/setup.ts';
  import { compassAvailable, startCompass } from '#lib/compass.ts';

  type SizeChoice = (typeof BED_PRESETS)[number]['id'] | 'other';

  // Nothing is pre-selected: the user always picks their own bed size.
  let choice = $state<SizeChoice | null>(null);
  let lengthFt = $state('');
  let lengthIn = $state('');
  let widthFt = $state('');
  let widthIn = $state('');
  let orientation = $state<BedOrientation | null>(null);
  let tried = $state(false);
  let hasZip = $state(true);
  /** The long side's heading, when measured with the phone's compass. */
  let headingDeg = $state<number | null>(null);
  let canCompass = $state(false);
  let compass = $state<{ live: number | null; problem: string | null } | null>(null);
  let stopCompass: (() => void) | null = null;

  const other = $derived.by(() => {
    const l = parseFeetInches(lengthFt, lengthIn);
    const w = parseFeetInches(widthFt, widthIn);
    if (!l.ok || !w.ok) return { bed: null, errors: [l.ok ? null : `Length: ${l.error}`, w.ok ? null : `Width: ${w.error}`].filter((e) => e !== null) };
    const c = checkBedSize(l.inches, w.inches);
    return c.ok ? { bed: c.bed, errors: [] } : { bed: null, errors: c.errors };
  });

  const bed = $derived.by((): BedSize | null => {
    if (choice === null) return null;
    if (choice === 'other') return other.bed;
    return BED_PRESETS.find((p) => p.id === choice) ?? null;
  });

  const sizeError = $derived(
    !tried ? null : choice === null ? 'Pick a bed size.' : choice === 'other' && other.errors.length > 0 ? other.errors.join(' ') : null
  );
  /** A square bed has no long side, so the direction question is skipped (tall crops still go north). */
  const square = $derived(bed !== null && bed.lengthIn === bed.widthIn);
  const directionError = $derived(tried && !square && orientation === null ? 'Pick which way the long side runs.' : null);

  onMount(() => {
    canCompass = compassAvailable();
    const s = loadSetup();
    hasZip = Boolean(s.zip);
    if (!s.bed) return;
    const preset = BED_PRESETS.find((p) => p.lengthIn === s.bed!.lengthIn && p.widthIn === s.bed!.widthIn);
    if (preset) choice = preset.id;
    else {
      choice = 'other';
      lengthFt = String(Math.floor(s.bed.lengthIn / 12));
      lengthIn = s.bed.lengthIn % 12 ? String(s.bed.lengthIn % 12) : '';
      widthFt = String(Math.floor(s.bed.widthIn / 12));
      widthIn = s.bed.widthIn % 12 ? String(s.bed.widthIn % 12) : '';
    }
    orientation = s.bed.orientation;
    headingDeg = s.bed.headingDeg ?? null;
    return () => stopCompass?.();
  });

  async function openCompass() {
    compass = { live: null, problem: null };
    stopCompass = await startCompass(
      (deg) => compass && (compass.live = deg),
      (message) => compass && (compass.problem = message)
    );
  }

  function closeCompass() {
    stopCompass?.();
    stopCompass = null;
    compass = null;
  }

  function useReading() {
    if (compass?.live == null) return;
    headingDeg = compass.live;
    orientation = bedOrientation(compass.live);
    closeCompass();
  }

  function pickDirection(d: BedOrientation) {
    orientation = d;
    headingDeg = null; // picked by hand, so drop any measured heading
  }

  const words = (o: BedOrientation) => (o === 'east-west' ? 'east to west' : 'north to south');

  function next() {
    tried = true;
    const facing = square ? (orientation ?? 'east-west') : orientation;
    if (!bed || !facing) return;
    saveSetup({ bed: { lengthIn: bed.lengthIn, widthIn: bed.widthIn, orientation: facing, ...(!square && headingDeg !== null ? { headingDeg } : {}) } });
    goto('/grow');
  }

  const DIRECTIONS: { id: BedOrientation; label: string }[] = [
    { id: 'east-west', label: 'East to west' },
    { id: 'north-south', label: 'North to south' }
  ];
</script>

<svelte:head>
  <title>How big is your bed? · Sun & Soil Planner</title>
</svelte:head>

<SetupFrame step={2}>
  {#snippet question()}
    <h1>How big is your bed?</h1>
    <p class="lead">Pick a common size, or enter your own.</p>

    <fieldset aria-describedby={sizeError ? 'size-error' : undefined}>
      <legend class="visually-hidden">Bed size</legend>
      <div class="sizes">
        {#each BED_PRESETS as p (p.id)}
          <button type="button" class="pick" aria-pressed={choice === p.id} onclick={() => (choice = p.id)}>
            <span class="big">{bedSizeLabel(p)}</span>
            <span class="sub">{bedAreaSqFt(p)} sq ft</span>
          </button>
        {/each}
        <button type="button" class="pick" aria-pressed={choice === 'other'} onclick={() => (choice = 'other')}>
          <span class="big">Other size</span>
          <span class="sub">feet and inches</span>
        </button>
      </div>
    </fieldset>

    {#if choice === 'other'}
      <div class="other">
        <fieldset class="side">
          <legend>Length</legend>
          <div class="ftin">
            <label><input class="field" inputmode="decimal" aria-label="Length, feet" bind:value={lengthFt} /> ft</label>
            <label><input class="field" inputmode="decimal" aria-label="Length, inches" bind:value={lengthIn} /> in</label>
          </div>
        </fieldset>
        <fieldset class="side">
          <legend>Width</legend>
          <div class="ftin">
            <label><input class="field" inputmode="decimal" aria-label="Width, feet" bind:value={widthFt} /> ft</label>
            <label><input class="field" inputmode="decimal" aria-label="Width, inches" bind:value={widthIn} /> in</label>
          </div>
        </fieldset>
      </div>
    {/if}
    {#if sizeError}<p id="size-error" class="error">{sizeError}</p>{/if}

    {#if square}
      <p class="square-note" role="status"><strong>Square bed, so direction doesn't matter.</strong> Tall crops still go on the north side so they don't shade the rest.</p>
    {:else}
      <fieldset aria-describedby={directionError ? 'direction-error' : 'direction-tip'}>
        <legend class="h3">Which way does the long side run?</legend>
        <div class="dirs">
          {#each DIRECTIONS as d (d.id)}
            <button type="button" class="pick dir" aria-pressed={orientation === d.id} onclick={() => pickDirection(d.id)}>
              {d.label}
            </button>
          {/each}
        </div>
      </fieldset>
      {#if directionError}<p id="direction-error" class="error">{directionError}</p>{/if}
      {#if headingDeg !== null && orientation}
        <p class="muted">Measured with your compass: {headingDeg}° ({compassPoint(headingDeg)}), so the long side runs {words(orientation)}.</p>
      {/if}

      {#if canCompass}
        {#if compass}
          <section class="compass" aria-label="Phone compass">
            <p class="how">Hold your phone flat, screen up, with its top pointing along the long side of the bed.</p>
            {#if compass.problem}
              <p class="error" role="alert">{compass.problem}</p>
            {:else if compass.live === null}
              <p class="muted" role="status">Waiting for the compass…</p>
            {:else}
              <div class="reading" role="status" aria-live="off">
                <svg width="56" height="56" viewBox="-28 -28 56 56" aria-hidden="true">
                  <circle r="26" class="dial" />
                  <path d="M0 -20 L6 4 L0 0 L-6 4 Z" class="needle" transform="rotate({compass.live})" />
                </svg>
                <span><strong>{compass.live}° {compassPoint(compass.live)}</strong><br />Long side runs {words(bedOrientation(compass.live))}</span>
              </div>
            {/if}
            <div class="compass-actions">
              <button type="button" class="btn-primary" onclick={useReading} disabled={compass.live === null}>Use this direction</button>
              <button type="button" class="link" onclick={closeCompass}>Cancel</button>
            </div>
          </section>
        {:else}
          <button type="button" class="btn-outline" onclick={openCompass}>Use my phone's compass</button>
        {/if}
        <p id="direction-tip" class="muted">Phone compasses can be off by a few degrees. That's fine here: the plan only needs to know east to west or north to south.</p>
      {:else}
        <p id="direction-tip" class="muted">
          Not sure? Stand at one end of the bed and check your phone's compass app, or open this page on your phone to use its compass.
          The long side is the longer edge.
        </p>
      {/if}
    {/if}

    <div class="actions">
      <a class="back" href="/">Back</a>
      <button type="button" class="btn-primary" onclick={next}>Next: what to grow</button>
    </div>
    {#if !hasZip}
      <p class="muted">You haven't set your ZIP yet. <a href="/">Go to step 1</a> to get your zone and frost dates.</p>
    {/if}
  {/snippet}

  {#snippet answer()}
    <BedPreview {bed} {orientation} />
  {/snippet}
</SetupFrame>

<style>
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
  }
  .h3 {
    margin: 6px 0 10px;
    padding: 0;
    font-family: var(--font-heading);
    font-size: 20px;
    font-weight: 700;
  }
  .sizes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .pick {
    min-height: 72px;
    border-radius: 12px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    background: var(--surface);
    color: var(--text);
    border: 2px solid var(--line);
  }
  .pick[aria-pressed='true'] {
    background: var(--accent);
    color: var(--on-accent);
    border-color: var(--accent);
  }
  .big {
    font-size: 20px;
    font-weight: 700;
  }
  .sub {
    font-size: 14px;
  }
  .other {
    display: flex;
    gap: 16px;
  }
  .side {
    flex: 1;
  }
  .side legend {
    margin-bottom: 6px;
    font-size: 15px;
    font-weight: 600;
  }
  .ftin {
    display: flex;
    gap: 8px;
  }
  .ftin label {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 15px;
    color: var(--muted);
  }
  .ftin .field {
    width: 100%;
    min-height: 48px;
    font-size: 18px;
  }
  .dirs {
    display: flex;
    gap: 10px;
  }
  .dir {
    flex: 1;
    min-height: 60px;
    font-size: 16px;
    font-weight: 600;
  }
  .square-note {
    margin: 0;
    padding: 14px 16px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
  }
  .compass {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 0;
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
  }
  .how {
    margin: 0;
    font-weight: 600;
  }
  .reading {
    display: flex;
    align-items: center;
    gap: 14px;
    font-size: 16px;
  }
  .dial {
    fill: var(--surface);
    stroke: var(--line);
    stroke-width: 2;
  }
  .needle {
    fill: var(--accent);
  }
  .compass-actions {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .btn-primary:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .actions .btn-primary {
    flex: 1;
  }
  .back {
    min-height: 52px;
    display: flex;
    align-items: center;
    padding: 0 8px;
    font-weight: 600;
    color: var(--accent);
  }
  a {
    color: var(--accent);
  }
  @media (min-width: 900px) {
    .actions .btn-primary {
      flex: 0 1 auto;
    }
  }
</style>
