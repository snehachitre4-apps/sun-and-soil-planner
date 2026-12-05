<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { page } from '$app/state';
  import { replaceState } from '$app/navigation';
  import {
    allPlantings,
    bedSizeLabel,
    buildCountdown,
    frostDateFor,
    checkCapacity,
    everydayName,
    placeCrops,
    placeHelpers,
    helperCrop,
    helperTargets,
    smallestFix,
    suggestHelpers,
    underplantTips,
    type BedSetup,
    type GardenSetup,
    type CompanionFile,
    type CompanionPlantFile,
    type Crop,
    type CropFile,
    type CustomCrop,
    type HelperEvidence,
    type HelperSpacing
  } from '@sun-and-soil/domain';
  import Countdown from '#lib/components/Countdown.svelte';
  import BedPlan, { type PlanBand } from '#lib/components/BedPlan.svelte';
  import FitMeter from '#lib/components/FitMeter.svelte';
  import SproutLoader from '#lib/components/SproutLoader.svelte';
  import StepNav from '#lib/components/StepNav.svelte';
  import BedPicker from '#lib/components/BedPicker.svelte';
  import MonthCalendar from '#lib/components/MonthCalendar.svelte';
  import PreparingPlan from '#lib/components/PreparingPlan.svelte';
  import { downloadPlantingCalendar } from '#lib/plan-calendar.ts';
  import { loadCompanionPlants, loadCompanions, loadCrops, loadPlantingTimes } from '#lib/crops.ts';
  import { account } from '#lib/account.svelte.ts';
  import { loadSetup, saveSetup, type SavedHelper, type SavedPlanting } from '#lib/setup.ts';
  import type { ClimateResult, PlantingTimeFile } from '@sun-and-soil/domain';

  type AnyCrop = Crop | CustomCrop;

  let setup = $state<GardenSetup>({});
  let bed = $state<BedSetup | null>(null);
  let saved = $state<SavedPlanting[]>([]);
  let custom = $state<CustomCrop[]>([]);
  let added = $state<SavedHelper[]>([]);
  /** Spacing typed for a plant no guide gives a spacing for, by plant id. */
  let ownSpacing = $state<Record<string, string>>({});
  let cropFile = $state<CropFile | null>(null);
  let pairs = $state<CompanionFile | null>(null);
  let helpers = $state<CompanionPlantFile | null>(null);
  let times = $state<PlantingTimeFile | null>(null);
  let climate = $state<ClimateResult | null>(null);
  let problem = $state<string | null>(null);
  /** Today in the user's own time zone, as YYYY-MM-DD. */
  const today = new Date().toLocaleDateString('en-CA');

  function readSetup() {
    const s = loadSetup();
    setup = s;
    bed = s.bed ?? null;
    saved = s.plantings ?? [];
    custom = s.customCrops ?? [];
    added = s.helpers ?? [];
    climate = s.climate ?? null;
  }

  // Read again when a signed-in user's garden arrives from their account.
  $effect(() => {
    if (account.version) readSetup();
  });

  /** Just came from picking crops: show "Preparing your plan" for a moment, then the bed layout. */
  let preparing = $state(false);
  type Tab = 'bed' | 'calendar';
  let tab = $state<Tab>('bed');

  function pickTab(next: Tab, focus = false) {
    tab = next;
    const url = new URL(location.href);
    if (next === 'calendar') url.searchParams.set('tab', 'calendar');
    else url.searchParams.delete('tab');
    replaceState(url, page.state);
    if (focus) tick().then(() => document.getElementById(`tab-${next}`)?.focus());
  }
  function tabKeys(e: KeyboardEvent) {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const next: Tab = e.key === 'Home' ? 'bed' : e.key === 'End' ? 'calendar' : tab === 'bed' ? 'calendar' : 'bed';
      pickTab(next, true);
    }
  }

  onMount(async () => {
    readSetup();
    tab = page.url.searchParams.get('tab') === 'calendar' ? 'calendar' : 'bed';
    if (page.url.searchParams.has('fresh')) {
      preparing = true;
      const url = new URL(location.href);
      url.searchParams.delete('fresh');
      replaceState(url, page.state);
      setTimeout(() => (preparing = false), 1300);
    }
    try {
      [cropFile, pairs, helpers, times] = await Promise.all([loadCrops(), loadCompanions(), loadCompanionPlants(), loadPlantingTimes()]);
    } catch {
      problem = 'We could not load the garden guides. Is the planner running? Try again in a moment.';
    }
  });

  const byId = $derived(new Map<string, AnyCrop>([...(cropFile?.crops ?? []), ...custom].map((c) => [c.id, c])));
  const plantings = $derived(
    saved.filter((p) => byId.has(p.cropId)).map((p) => ({ crop: byId.get(p.cropId)!, quantity: p.quantity, trellised: p.trellised }))
  );
  /** Herbs and flowers the user added, as plantings the space math can use. */
  const helperPlantings = $derived(
    added.flatMap((h) => {
      const plant = helpers?.plants.find((p) => p.id === h.plantId);
      const crop = plant ? helperCrop(plant, h.spacingIn) : null;
      return crop ? [{ crop, quantity: h.quantity, trellised: false }] : [];
    })
  );
  const helperNames = $derived(new Map(helperPlantings.map((p) => [p.crop.id, p.crop.name])));
  const nameOf = (id: string) => helperNames.get(id) ?? everydayName(byId.get(id)?.name ?? id);
  const everything = $derived([...plantings, ...helperPlantings]);
  const report = $derived(bed && plantings.length ? checkCapacity(bed, everything, 'block') : null);
  const fix = $derived(bed ? smallestFix(bed, everything, 'block') : null);

  const items = $derived(plantings.map((p) => ({ cropId: p.crop.id, height: p.crop.height.class, trellised: p.trellised })));
  const placement = $derived.by(() => {
    if (!bed || !pairs || !helpers) return null;
    const crops = placeCrops(bed.headingDeg ?? (bed.orientation === 'east-west' ? 90 : 0), items, pairs.pairs);
    const cropIds = items.map((i) => i.cropId);
    return placeHelpers(
      crops,
      helperPlantings.map((p) => ({ id: p.crop.id, targets: helperTargets(helpers!, p.crop.id.slice('helper-'.length), cropIds) }))
    );
  });

  const bands = $derived.by((): PlanBand[] => {
    if (!placement || !report) return [];
    return placement.bands.map((b) => ({
      height: b.height,
      cells: b.cropIds.map((id) => {
        const p = everything.find((x) => x.crop.id === id)!;
        const use = report.plantings.find((u) => u.cropId === id);
        return { cropId: id, name: nameOf(id), quantity: p.quantity, trellised: p.trellised, areaSqIn: use?.areaSqIn ?? 0 };
      })
    }));
  });

  const sideWord = $derived(bed?.orientation === 'north-south' ? 'end' : 'side');
  const bandTitle = (i: number, n: number) =>
    n === 1 ? 'Whole bed' : i === 0 ? `North ${sideWord}` : i === n - 1 ? `South ${sideWord}` : 'Middle';

  /** Every crop in every bed, once: the calendar is shared, since all beds have the same frost date. */
  const gardenCrops = $derived(
    [...new Set(allPlantings(setup).map((p) => p.cropId))].flatMap((id) => {
      const c = byId.get(id);
      return c ? [{ id: c.id, spacingInRowIn: c.spacingInRowIn }] : [];
    })
  );
  const bedNames = $derived((setup.beds ?? []).map((b) => b.name));
  const activeName = $derived(setup.beds?.find((b) => b.id === setup.activeBedId)?.name ?? null);
  const countdown = $derived(
    times && climate?.station.lastSpring32F
      ? buildCountdown(
          frostDateFor(climate.station.lastSpring32F, today),
          gardenCrops,
          times
        )
      : null
  );
  const download = () => countdown && times && downloadPlantingCalendar(countdown, nameOf, times);

  const underplant = $derived(underplantTips(items));
  const helperReport = $derived(helpers ? suggestHelpers(helpers, items.map((i) => i.cropId)) : null);

  const addedOf = (plantId: string) => added.find((h) => h.plantId === plantId);
  function setHelpers(next: SavedHelper[]) {
    added = next;
    saveSetup({ helpers: next });
  }
  function addHelper(plantId: string, needsSpacing: boolean) {
    const spacingIn = needsSpacing ? Number(ownSpacing[plantId]) : undefined;
    if (needsSpacing && !(Number.isFinite(spacingIn) && spacingIn! >= 1 && spacingIn! <= 60)) return;
    setHelpers([...added, { plantId, quantity: 1, ...(needsSpacing ? { spacingIn } : {}) }]);
  }
  function changeHelper(plantId: string, by: 1 | -1) {
    setHelpers(
      added.flatMap((h) => (h.plantId !== plantId ? [h] : h.quantity + by < 1 ? [] : [{ ...h, quantity: Math.min(100, h.quantity + by) }]))
    );
  }


  const EVIDENCE: Record<HelperEvidence, string> = {
    research: 'Studies show',
    guidance: 'Traditional advice',
    'no-effect': 'Studies say no'
  };

  function spacingText(s: HelperSpacing): string {
    const range = s.minIn === s.maxIn ? `${s.minIn}` : `${s.minIn} to ${s.maxIn}`;
    return `${s.label ? `${s.label}: ` : ''}${range} in apart${s.rule === 'half-height' ? ' (half its grown height, a common rule for flowers)' : ''}`;
  }
</script>

<svelte:head>
  <title>Your plan · Sun & Soil Planner</title>
</svelte:head>

<main>
  {#if problem}
    <p class="error" role="alert">{problem}</p>
  {:else if !bed || saved.length === 0}
    <h1>Your plan</h1>
    {#if (setup.beds?.length ?? 0) > 1}<BedPicker {setup} onchange={readSetup} />{/if}
    <p class="lead">{activeName && (setup.beds?.length ?? 0) > 1 ? `${activeName} needs` : 'Tell us'} {bed ? 'what you want to grow' : 'its size and what you want to grow'} first.</p>
    <a class="btn-primary" href={bed ? '/grow' : setup.climate ? '/bed' : '/'}>{bed ? 'Pick crops' : setup.climate ? 'Set up this bed' : 'Start setup'}</a>
  {:else if preparing}
    <PreparingPlan crops={saved.length + added.length} bedLabel={bedSizeLabel(bed)} />
  {:else if !placement || !report}
    <SproutLoader label="Laying out your bed" />
  {:else}
    {#key setup.activeBedId}<StepNav current={4} />{/key}
    <header class="top">
      <div>
        <h1 id="plan-title">Your plan</h1>
        <p class="lead">{activeName && tab === 'bed' ? `${activeName} · ` : ''}{bedSizeLabel(bed)} bed{bed.lengthIn === bed.widthIn ? '' : `, long side running ${bed.orientation === 'east-west' ? 'east to west' : 'north to south'}`}.</p>
      </div>
      {#if tab === 'calendar' && countdown?.tasks.length}
        <div class="cta">
          <button type="button" class="btn-primary" onclick={download}>Add dates to my calendar</button>
          <p class="muted small">Works with Google, Apple and Outlook calendars.</p>
        </div>
      {/if}
    </header>

    {#if tab === 'bed'}
      <BedPicker {setup} onchange={readSetup} />
    {:else if bedNames.length > 1}
      <p class="all-beds">Dates for all your beds: {bedNames.join(', ')}.</p>
    {/if}

    <div class="tabs" role="tablist" aria-label="Your plan">
      {#each ([['bed', 'Bed layout'], ['calendar', 'Calendar']] as const) as [id, label] (id)}
        <button
          type="button"
          role="tab"
          id="tab-{id}"
          aria-selected={tab === id}
          aria-controls="panel-{id}"
          tabindex={tab === id ? 0 : -1}
          onclick={() => pickTab(id)}
          onkeydown={tabKeys}>{label}</button>
      {/each}
    </div>

    {#if tab === 'bed'}
      <div class="layout" role="tabpanel" id="panel-bed" aria-labelledby="tab-bed">
        <section class="drawing" aria-label="Bed drawing">
          <BedPlan {bed} orientation={bed.orientation} {bands} />
          <FitMeter {report} {fix} fixCropName={fix?.kind === 'fewer' ? (byId.get(fix.cropId)?.name ?? null) : null} />
          <div class="actions">
            <a class="btn-outline" href="/grow">Change crops</a>
            <a class="btn-outline" href="/bed">Change bed</a>
          </div>
          <p class="muted keep">
            {#if account.user}
              {account.sync === 'saving' ? 'Saving to your account…' : account.sync === 'failed' ? 'Not saved to your account yet. We will try again.' : 'Saved to your account.'}
            {:else if account.checked}
              Saved in this browser. <a class="link" href="/account">Sign in</a> to keep it on all your devices.
            {/if}
          </p>
        </section>

        <div class="explain">
        {#if placement.notes.length > 0 || underplant.length > 0}
          <section aria-labelledby="neighbours">
            <h2 id="neighbours">Neighbours</h2>
            <ul class="notes">
              {#each placement.notes as note (note.kind === 'helper-beside' ? note.helperId : note.pair.a + note.pair.b)}
                <li class:warn={note.kind === 'apart' && !note.separated}>
                  {#if note.kind === 'helper-beside'}
                    <strong>{nameOf(note.helperId)} beside your {nameOf(note.cropId).toLowerCase()}</strong>, where it can help.
                  {:else if note.kind === 'side-by-side'}
                    <strong>{nameOf(note.pair.a)} next to {nameOf(note.pair.b)}.</strong>
                  {:else if note.separated}
                    <strong>{nameOf(note.pair.a)} and {nameOf(note.pair.b)} kept apart.</strong>
                  {:else}
                    <strong>{nameOf(note.pair.a)} and {nameOf(note.pair.b)} are close in this bed.</strong> Think about growing one in another bed.
                  {/if}
                  {#if note.kind !== 'helper-beside'}{note.pair.reason}{/if}
                </li>
              {/each}
              {#each underplant as tip (tip.under)}
                <li>
                  <strong>{nameOf(tip.under)} can grow beneath your {nameOf(tip.over).toLowerCase()}</strong>, in the shade they cast.
                </li>
              {/each}
            </ul>
          </section>
        {/if}

        {#if helperReport}
          <section aria-labelledby="helpers">
            <h2 id="helpers">Herbs and flowers that help</h2>
            {#if helperReport.suggested.length === 0}
              <p class="muted">Our guides name no herb or flower for these exact crops. These help any garden:</p>
            {/if}
            <ul class="helpers">
              {#each helperReport.suggested.length ? helperReport.suggested : helperReport.general as s (s.plant.id)}
                {@const mine = addedOf(s.plant.id)}
                <li>
                  <h3>{s.plant.name}</h3>
                  {#each (['research', 'guidance'] as const) as level (level)}
                    {@const list = [...s.forYourCrops, ...(helperReport.suggested.length ? [] : s.general)].filter((e) => e.evidence === level)}
                    {#if list.length}
                      <p class="level" class:research={level === 'research'}>{EVIDENCE[level]}</p>
                      <ul>
                        {#each list as e (e.effect + e.source)}
                          <li>
                            {e.effect}{#if e.crops !== 'any'}{' '}({e.crops.filter((c) => byId.has(c) && items.some((i) => i.cropId === c)).map(nameOf).join(', ')}){/if}.
                          </li>
                        {/each}
                      </ul>
                    {/if}
                  {/each}
                  <p class="spacing">
                    {#if s.plant.spacing.length}
                      {s.plant.spacing.map(spacingText).join('; ')}.
                    {:else}
                      Our guides give no spacing. Add your own to put it in the bed.
                    {/if}
                  </p>
                  {#if mine}
                    <div class="qty" role="group" aria-label="{s.plant.name} plants">
                      <button type="button" class="btn-outline" onclick={() => changeHelper(s.plant.id, -1)} aria-label="One fewer {s.plant.name}">−</button>
                      <span>{mine.quantity} in your bed{mine.spacingIn ? ` · ${mine.spacingIn} in apart (your numbers)` : ''}</span>
                      <button type="button" class="btn-outline" onclick={() => changeHelper(s.plant.id, 1)} aria-label="One more {s.plant.name}">+</button>
                    </div>
                  {:else if s.plant.spacing.length}
                    <button type="button" class="btn-outline add" onclick={() => addHelper(s.plant.id, false)}>Add to bed</button>
                  {:else}
                    <form class="own" onsubmit={(e) => { e.preventDefault(); addHelper(s.plant.id, true); }}>
                      <label>
                        Inches apart <span class="muted">(your numbers)</span>
                        <input type="number" inputmode="numeric" min="1" max="60" required bind:value={ownSpacing[s.plant.id]} />
                      </label>
                      <button type="submit" class="btn-outline add">Add to bed</button>
                    </form>
                  {/if}
                </li>
              {/each}
            </ul>
            {#each helperReport.doesNotWork as e (e.effect)}
              <p class="myth">
                <strong>Doesn't work:</strong> {helpers?.plants.find((p) => p.id === e.plant)?.name} for {e.effect.toLowerCase()}. Studies found no help.
              </p>
            {/each}
            <p class="muted caution">Few studies test companion planting, so treat traditional advice as worth a try, not a promise.</p>
          </section>
        {/if}
        <section aria-labelledby="words">
          <h2 id="words">Your plan in words</h2>
          <ol class="bands">
            {#each bands as band, i (band.height)}
              <li>
                <strong>{bandTitle(i, bands.length)}:</strong>
                {band.cells.map((c) => `${c.name} (${c.quantity}${c.trellised ? ', on a trellis' : ''})`).join(', ')}
              </li>
            {/each}
          </ol>
        </section>

        <details>
          <summary>How this plan works</summary>
          <ul class="rules">
            <li>
              Tall and trellised crops go on the north side so they don't shade shorter ones.
            </li>
            <li>Crops that guides say grow well together sit side by side. Crops to keep apart go to opposite ends.</li>
            <li>Each crop gets room for the space its plants need at normal spacing. Small plantings are drawn a little bigger so you can see them.</li>
          </ul>
        </details>

        <p class="muted fine"><a class="link" href="/sources">Sources</a> for every fact in this plan.</p>
        </div>
      </div>
    {:else}
      <div class="layout calendar" class:with-cta={countdown?.tasks.length} role="tabpanel" id="panel-calendar" aria-labelledby="tab-calendar">
        {#if !climate}
          <section><h2>When to plant</h2><p>Add your ZIP code in <a class="link" href="/">step 1</a> to see your planting dates.</p></section>
        {:else if times}
          <MonthCalendar tasks={countdown?.tasks ?? []} {nameOf} {today} />
          <div class="explain">
            <Countdown
              lastSpring={climate.station.lastSpring32F}
              stationName={climate.station.name}
              crops={gardenCrops}
              {nameOf}
              file={times}
              {today}
            />
          </div>
        {/if}
      </div>
    {/if}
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
  h2 {
    font-size: 21px;
    margin: 0 0 8px;
  }
  h3 {
    font-family: var(--font-body);
    font-size: 17px;
    margin: 0 0 4px;
  }
  .lead {
    margin: 4px 0 12px;
    color: var(--muted);
  }
  .top {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 14px;
  }
  .small {
    font-size: 14px;
    margin: 6px 0 0;
  }
  .cta {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 5;
    padding: 12px var(--gutter) calc(12px + env(safe-area-inset-bottom));
    background: var(--bg);
    border-top: 1px solid var(--line);
    text-align: center;
  }
  .cta .btn-primary {
    width: 100%;
  }
  .with-cta {
    padding-bottom: 96px;
  }
  .all-beds {
    margin: 16px 0 0;
    color: var(--muted);
  }
  .tabs {
    display: flex;
    gap: 4px;
    margin: 14px 0 20px;
    border-bottom: 1px solid var(--line);
  }
  [role='tab'] {
    flex: 1;
    min-height: var(--tap);
    padding: 0 16px;
    border: 0;
    border-bottom: 3px solid transparent;
    margin-bottom: -1px;
    background: none;
    color: var(--muted);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  [role='tab'][aria-selected='true'] {
    color: var(--text);
    border-bottom-color: var(--accent);
  }
  [role='tab']:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .layout,
  .drawing,
  .explain {
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  .drawing {
    gap: 14px;
  }
  .explain section + section,
  .explain > details {
    border-top: 1px solid var(--line);
    padding-top: 16px;
  }
  .actions {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .actions a {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    text-decoration: none;
  }
  ol,
  ul {
    margin: 0;
    padding-left: 20px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .notes .warn {
    color: var(--danger);
  }
  summary {
    cursor: pointer;
    font-weight: 600;
    min-height: var(--tap);
    display: flex;
    align-items: center;
  }
  .rules {
    margin-top: 4px;
  }
  .helpers {
    list-style: none;
    padding: 0;
    gap: 16px;
  }
  .helpers ul {
    padding-left: 18px;
    gap: 4px;
  }
  .level {
    margin: 6px 0 2px;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .level.research {
    color: var(--accent);
  }
  .spacing {
    margin: 6px 0 0;
    font-size: 15px;
    color: var(--muted);
  }
  .keep {
    margin: 0;
    font-size: 15px;
  }
  .fine {
    margin: 8px 0 0;
    font-size: 14px;
  }
  .add {
    margin-top: 8px;
    min-height: var(--tap);
    padding: 0 18px;
  }
  .qty {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 8px;
  }
  .qty button {
    width: var(--tap);
    height: var(--tap);
    padding: 0;
    font-size: 20px;
  }
  .own {
    display: flex;
    align-items: end;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 8px;
  }
  .own label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 15px;
  }
  .own input {
    width: 110px;
    min-height: var(--tap);
    font: inherit;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
  }
  .myth {
    margin: 16px 0 0;
    padding: 10px 12px;
    border-left: 3px solid var(--accent-2);
    background: var(--soft);
  }
  .caution {
    margin: 14px 0 0;
    font-size: 15px;
  }
  @media (min-width: 900px) {
    main {
      padding-top: 48px;
    }
    h1 {
      font-size: 40px;
    }
    .top {
      flex-direction: row;
      justify-content: space-between;
      align-items: end;
      margin-top: 24px;
    }
    .cta {
      position: static;
      padding: 0;
      border: 0;
      background: none;
      text-align: right;
    }
    .cta .btn-primary {
      width: auto;
    }
    .with-cta {
      padding-bottom: 0;
    }
    .tabs {
      max-width: 420px;
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
      gap: 56px;
      align-items: start;
    }
    .layout.calendar {
      grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
      gap: 40px;
    }
    .drawing {
      position: sticky;
      top: 24px;
    }
  }
</style>
