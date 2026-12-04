<script lang="ts">
  import { onMount } from 'svelte';
  import {
    POPULAR_PICKS,
    bedSizeLabel,
    checkCapacity,
    everydayName,
    howToPlant,
    makeCustomCrop,
    quantityStep,
    searchCrops,
    smallestFix,
    type BedSetup,
    type Crop,
    type CustomCrop,
    type HeightClass
  } from '@sun-and-soil/domain';
  import SetupFrame from '#lib/components/SetupFrame.svelte';
  import SproutLoader from '#lib/components/SproutLoader.svelte';
  import FitMeter from '#lib/components/FitMeter.svelte';
  import CropIcon from '#lib/components/CropIcon.svelte';
  import { loadCrops } from '#lib/crops.ts';
  import { loadSetup, saveSetup } from '#lib/setup.ts';

  type AnyCrop = Crop | CustomCrop;
  const MAX_QTY = 500;

  let crops = $state<Crop[] | null>(null);
  let loadProblem = $state<string | null>(null);
  let custom = $state<CustomCrop[]>([]);
  let bed = $state<BedSetup | null>(null);
  let counts = $state<Record<string, number>>({});
  let trellis = $state<Record<string, boolean>>({});
  let query = $state('');
  let saved = $state(false);

  // "Add your own crop" form
  let adding = $state(false);
  let newName = $state('');
  let newSpacing = $state('');
  let newHeight = $state<HeightClass>('medium');
  let newErrors = $state<string[]>([]);

  onMount(async () => {
    const s = loadSetup();
    bed = s.bed ?? null;
    custom = s.customCrops ?? [];
    for (const p of s.plantings ?? []) {
      counts[p.cropId] = p.quantity;
      trellis[p.cropId] = p.trellised;
    }
    try {
      crops = (await loadCrops()).crops;
    } catch {
      loadProblem = 'We could not load the crop list. Is the planner running? Try again in a moment.';
    }
  });

  const all = $derived<AnyCrop[]>([...(crops ?? []), ...custom]);
  const byId = $derived(new Map(all.map((c) => [c.id, c])));

  /** Pole beans must climb, so they always count as trellised. */
  const onTrellis = (c: AnyCrop) => ('support' in c && c.support?.need === 'needed') || trellis[c.id] === true;

  const plantings = $derived(
    Object.entries(counts)
      .filter(([id, n]) => n > 0 && byId.has(id))
      .map(([id, n]) => ({ crop: byId.get(id)!, quantity: n, trellised: onTrellis(byId.get(id)!) }))
  );

  const report = $derived(bed ? checkCapacity(bed, plantings, 'block') : null);
  const fix = $derived(bed ? smallestFix(bed, plantings, 'block') : null);
  const fixCropName = $derived(fix?.kind === 'fewer' ? (byId.get(fix.cropId)?.name ?? null) : null);

  /** Before a search: popular picks, then anything already chosen, then the user's own crops. */
  const list = $derived.by((): AnyCrop[] => {
    if (query.trim()) return searchCrops(all, query);
    const popular = POPULAR_PICKS.map((id) => byId.get(id)).filter((c) => c !== undefined);
    const chosen = all.filter((c) => (counts[c.id] ?? 0) > 0 && !popular.includes(c) && !('custom' in c));
    return [...popular, ...chosen, ...custom];
  });

  function change(c: AnyCrop, direction: 1 | -1) {
    const step = quantityStep(c);
    const now = counts[c.id] ?? 0;
    counts[c.id] = Math.max(0, Math.min(MAX_QTY, direction === 1 ? now + step : now - step));
    saved = false;
  }

  function supportNote(c: AnyCrop): string | null {
    if (!('support' in c) || !c.support) return null;
    if (c.support.need === 'needed') return 'Needs a trellis or poles';
    return null;
  }

  function trellisLabel(c: Crop): string {
    if (c.trellis) return 'Grow on a trellis (uses less space)';
    if (c.support?.fruitSling) return 'Grow on a trellis (each fruit needs a sling)';
    return 'Grow on a trellis';
  }

  function addCrop(event: SubmitEvent) {
    event.preventDefault();
    const r = makeCustomCrop({ name: newName, spacingIn: Number(newSpacing), height: newHeight }, new Set(all.map((c) => c.id)));
    if (!r.ok) {
      newErrors = r.errors;
      return;
    }
    custom = [...custom, r.crop];
    counts[r.crop.id] = 1;
    saveSetup({ customCrops: custom });
    adding = false;
    newName = '';
    newSpacing = '';
    newErrors = [];
    query = '';
  }

  function next() {
    saveSetup({
      plantings: plantings.map((p) => ({ cropId: p.crop.id, quantity: p.quantity, trellised: p.trellised })),
      customCrops: custom
    });
    saved = true;
  }
</script>

<svelte:head>
  <title>What do you want to grow? · Sun & Soil Planner</title>
</svelte:head>

<SetupFrame step={3}>
  {#snippet question()}
    <h1>What do you want to grow?</h1>
    {#if !bed}
      <p class="lead">First tell us your bed size, so we can check what fits.</p>
      <a class="btn-primary as-link" href="/bed">Go to step 2</a>
    {:else if loadProblem}
      <p class="error" role="alert">{loadProblem}</p>
    {:else if !crops}
      <SproutLoader label="Getting the crop list…" />
    {:else}
      <p class="lead">Tap + for each plant. We check it fits your {bedSizeLabel(bed)} bed as you go.</p>

      {#if report}
        <div class="phone-meter"><FitMeter {report} {fix} {fixCropName} compact /></div>
      {/if}

      <label for="crop-search" class="search-label">Search all {crops.length} crops</label>
      <input id="crop-search" class="field search" type="search" placeholder="Try okra, garlic, melon…" bind:value={query} autocomplete="off" />

      <h2 class="list-title">{query.trim() ? `Matches for “${query.trim()}”` : 'Popular picks'}</h2>
      {#if query.trim() && list.length === 0}
        <p class="muted">No crop called “{query.trim()}” yet. You can add it as your own crop below.</p>
      {/if}

      <ul class="crops">
        {#each list as c (c.id)}
          {@const n = counts[c.id] ?? 0}
          {@const name = everydayName(c.name)}
          <li>
            <span class="info">
              <span class="name"><span class="icon"><CropIcon cropId={c.id} /></span>{name}</span>
              <span class="note">
                {#if 'custom' in c}
                  Your numbers · {c.spacingInRowIn.min} in apart
                {:else}
                  {howToPlant(c)} · {c.spacingInRowIn.min === c.spacingInRowIn.max ? c.spacingInRowIn.min : `${c.spacingInRowIn.min} to ${c.spacingInRowIn.max}`} in apart
                {/if}
              </span>
              {#if supportNote(c)}<span class="note strong">{supportNote(c)}</span>{/if}
              {#if !('custom' in c) && c.support?.need === 'optional'}
                <label class="check">
                  <input type="checkbox" bind:checked={trellis[c.id]} onchange={() => (saved = false)} />
                  {trellisLabel(c)}
                </label>
              {/if}
            </span>
            <button type="button" class="qty minus" aria-label="Remove {quantityStep(c)} {name}" onclick={() => change(c, -1)} disabled={n === 0}>−</button>
            <span class="count" aria-live="polite" aria-label="{n} {name}">{n}</span>
            <button type="button" class="qty plus" aria-label="Add {quantityStep(c)} {name}" onclick={() => change(c, 1)}>+</button>
          </li>
        {/each}
      </ul>

      {#if adding}
        <form class="add" onsubmit={addCrop} novalidate>
          <h2 class="list-title">Add your own crop</h2>
          <label>Name <input class="field" bind:value={newName} maxlength="40" /></label>
          <label>Space between plants (inches) <input class="field" inputmode="numeric" bind:value={newSpacing} /></label>
          <fieldset>
            <legend>How tall does it grow?</legend>
            <div class="heights">
              {#each ['tall', 'medium', 'short'] as const as h (h)}
                <button type="button" class="pick" aria-pressed={newHeight === h} onclick={() => (newHeight = h)}>{h[0]!.toUpperCase() + h.slice(1)}</button>
              {/each}
            </div>
          </fieldset>
          {#each newErrors as e (e)}<p class="error">{e}</p>{/each}
          <div class="row">
            <button type="submit" class="btn-primary">Add crop</button>
            <button type="button" class="link" onclick={() => ((adding = false), (newErrors = []))}>Cancel</button>
          </div>
        </form>
      {:else}
        <button type="button" class="link add-link" onclick={() => ((adding = true), (newName = query.trim()))}>+ Add your own crop</button>
        <p class="muted">Your own crops use the spacing you enter and are marked “your numbers”.</p>
      {/if}
    {/if}
  {/snippet}

  {#snippet answer()}
    {#if bed && crops && report}
      <div class="side">
        <FitMeter {report} {fix} {fixCropName} />
        <section aria-label="In your bed" class="facts">
          {#each plantings as p (p.crop.id)}
            <div class="item">
              <span class="label chosen"><CropIcon cropId={p.crop.id} size={18} />{everydayName(p.crop.name)}{p.trellised ? ' · trellis' : ''}</span>
              <span class="value">{p.quantity}</span>
            </div>
          {:else}
            <p class="muted">Nothing picked yet.</p>
          {/each}
        </section>
        <div class="actions">
          <a class="back" href="/bed">Back</a>
          <button type="button" class="btn-primary" onclick={next} disabled={plantings.length === 0}>Next: see your plan</button>
        </div>
        {#if saved}
          <p class="saved" role="status">Saved on this device. Your bed plan comes next.</p>
        {/if}
      </div>
    {/if}
  {/snippet}
</SetupFrame>

<style>
  .as-link {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    text-decoration: none;
  }
  .phone-meter {
    position: sticky;
    top: 0;
    z-index: 1;
    margin: 0 calc(-1 * var(--gutter));
    padding: 10px var(--gutter);
    background: var(--bg);
    border-bottom: 1px solid var(--line);
  }
  .search-label {
    font-size: 15px;
    font-weight: 600;
    margin-bottom: -10px;
  }
  .search {
    font-size: 17px;
    min-height: 48px;
  }
  .list-title {
    margin: 0;
    font-family: var(--font-body);
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .crops {
    list-style: none;
    margin: -8px 0 0;
    padding: 0;
  }
  .crops li {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 64px;
    padding: 8px 0;
    border-bottom: 1px solid var(--line);
  }
  .info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .name {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 17px;
    font-weight: 600;
  }
  .icon {
    display: flex;
    color: var(--accent);
  }
  .note {
    font-size: 14px;
    color: var(--muted);
  }
  .note.strong {
    font-weight: 600;
    color: var(--accent-2);
  }
  .check {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    font-size: 14px;
    font-weight: 600;
    color: var(--accent);
  }
  .check input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  .qty {
    flex-shrink: 0;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    font-size: 22px;
    line-height: 1;
  }
  .minus {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--line);
  }
  .minus:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .plus {
    background: var(--accent);
    color: var(--on-accent);
    border: 0;
  }
  .count {
    width: 32px;
    text-align: center;
    font-size: 18px;
    font-weight: 700;
  }
  .add {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 0;
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
  }
  .add label {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 15px;
    font-weight: 600;
  }
  .add .field {
    min-height: 48px;
    font-size: 18px;
  }
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend {
    font-size: 15px;
    font-weight: 600;
    margin-bottom: 6px;
  }
  .heights {
    display: flex;
    gap: 8px;
  }
  .pick {
    flex: 1;
    min-height: 48px;
    border-radius: 10px;
    font-weight: 600;
    background: var(--surface);
    color: var(--text);
    border: 2px solid var(--line);
  }
  .pick[aria-pressed='true'] {
    background: var(--accent);
    color: var(--on-accent);
    border-color: var(--accent);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .add-link {
    text-decoration: none;
    margin-bottom: -12px;
  }
  .side {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .chosen {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .chosen :global(svg) {
    color: var(--accent);
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .actions .btn-primary {
    flex: 1;
  }
  .btn-primary:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
  .back {
    min-height: 52px;
    display: flex;
    align-items: center;
    padding: 0 8px;
    font-weight: 600;
    color: var(--accent);
  }
  .saved {
    margin: 0;
    padding: 12px 0;
    border-top: 2px solid var(--accent);
    border-bottom: 1px solid var(--line);
    font-weight: 600;
  }
  @media (min-width: 900px) {
    .phone-meter {
      display: none;
    }
    .side {
      position: sticky;
      top: 24px;
    }
    .actions .btn-primary {
      flex: 0 1 auto;
    }
  }
</style>
