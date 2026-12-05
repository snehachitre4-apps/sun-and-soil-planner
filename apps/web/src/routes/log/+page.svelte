<script lang="ts">
  import { onMount } from 'svelte';
  import {
    allPlantings,
    CARE_KINDS,
    CARE_LABELS,
    CARE_LIMITS,
    checkCareEntry,
    everydayName,
    harvestTotals,
    matchCrop,
    monthDayLabel,
    type CareEntry,
    type CareKind,
    type Crop,
    type HarvestUnit
  } from '@sun-and-soil/domain';
  import CropIcon from '#lib/components/CropIcon.svelte';
  import { loadCrops } from '#lib/crops.ts';
  import { account } from '#lib/account.svelte.ts';
  import { loadSetup } from '#lib/setup.ts';
  import { addEntry, careLog, loadCareLog, localToday, removeEntry, updateEntry } from '#lib/care-log.svelte.ts';

  const today = localToday();
  let crops = $state<Crop[]>([]);
  /** Crops in the user's bed, offered as one-tap picks. */
  let bedCrops = $state<{ id: string | null; name: string }[]>([]);

  // Filters
  let year = $state(today.slice(0, 4));
  let kindFilter = $state<CareKind | 'all'>('all');
  let cropFilter = $state('all');

  // The form: adding, or editing (holds the entry's id).
  let editing = $state<string | null>(null);
  let kind = $state<CareKind>('watered');
  let cropText = $state('');
  let date = $state(today);
  let amount = $state<number | string | null>('');
  let unit = $state<HarvestUnit>('lb');
  let note = $state('');
  let errors = $state<string[]>([]);
  let busy = $state(false);
  let saved = $state<string | null>(null);

  const years = $derived([...new Set([today.slice(0, 4), ...careLog.list.map((e) => e.date.slice(0, 4))])].sort().reverse());
  const inYear = $derived(careLog.list.filter((e) => e.date.startsWith(year)));
  const cropNames = $derived([...new Set(inYear.filter((e) => e.cropName).map((e) => e.cropName))].sort());
  const shown = $derived(
    inYear.filter((e) => (kindFilter === 'all' || e.kind === kindFilter) && (cropFilter === 'all' || e.cropName === cropFilter))
  );
  const totals = $derived(harvestTotals(inYear));
  const matched = $derived(cropText.trim() ? matchCrop(crops, cropText) : null);

  onMount(() => {
    loadCrops()
      .then((f) => {
        crops = f.crops;
        const setup = loadSetup();
        const custom = new Map((setup.customCrops ?? []).map((c) => [c.id, c.name]));
        bedCrops = [...new Map(allPlantings(setup).map((p) => [p.cropId, p])).values()].flatMap((p): { id: string | null; name: string }[] => {
          const c = f.crops.find((x) => x.id === p.cropId);
          if (c) return [{ id: c.id, name: everydayName(c.name) }];
          const n = custom.get(p.cropId);
          return n ? [{ id: null, name: n }] : [];
        });
      })
      .catch(() => {});
  });
  $effect(() => {
    if (account.checked) {
      void account.user;
      loadCareLog();
    }
  });

  function clearForm() {
    editing = null;
    cropText = note = '';
    amount = '';
    date = today;
    errors = [];
  }

  function edit(e: CareEntry) {
    editing = e.id;
    kind = e.kind;
    cropText = e.cropName;
    date = e.date;
    amount = e.amount === null ? '' : e.amount;
    unit = e.unit ?? 'lb';
    note = e.note;
    errors = [];
    saved = null;
    document.getElementById('log-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    saved = null;
    const crop = matched;
    const check = checkCareEntry(
      {
        date,
        kind,
        cropId: crop?.id ?? null,
        cropName: crop ? everydayName(crop.name) : cropText.trim(),
        amount: kind === 'harvested' ? amount : null,
        unit: kind === 'harvested' ? unit : null,
        note
      },
      today
    );
    if (!check.ok) {
      errors = check.errors;
      return;
    }
    busy = true;
    try {
      if (editing) await updateEntry(editing, check.entry);
      else await addEntry(check.entry);
      saved = `${CARE_LABELS[check.entry.kind]}${check.entry.cropName ? `: ${check.entry.cropName}` : ''} saved.`;
      year = check.entry.date.slice(0, 4);
      clearForm();
    } catch (e) {
      errors = [(e as Error).message];
    }
    busy = false;
  }

  async function remove(e: CareEntry) {
    await removeEntry(e.id).catch((err) => (careLog.problem = (err as Error).message));
    if (editing === e.id) clearForm();
  }

  const dayLabel = (iso: string) => (iso === today ? 'Today' : monthDayLabel(iso.slice(5))!);
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ''));
  const amountText = (e: CareEntry) => (e.amount === null ? '' : e.unit === 'count' ? `${fmt(e.amount)} picked` : `${fmt(e.amount)} ${e.unit}`);
  const totalText = (t: { lb: number; count: number; picks: number }) =>
    [t.lb ? (t.lb < 1 ? `${fmt(Math.round(t.lb * 16 * 10) / 10)} oz` : `${fmt(t.lb)} lb`) : null, t.count ? `${fmt(t.count)} picked` : null, !t.lb && !t.count ? `${t.picks} ${t.picks === 1 ? 'pick' : 'picks'}` : null]
      .filter(Boolean)
      .join(' + ');
</script>

<svelte:head>
  <title>Care log · Sun & Soil Planner</title>
</svelte:head>

<main>
  <div class="head">
    <h1>Care log</h1>
    <p class="lead">Note what you did in the garden. Over the season it shows what worked and how much you picked.</p>
    {#if account.checked && !account.user}
      <p class="muted">Saved in this browser. <a href="/account">Sign in</a> to keep your log on every device.</p>
    {/if}
  </div>

  <div class="layout">
    <aside class="side">
      <form id="log-form" class="panel" onsubmit={submit} novalidate>
        <h2>{editing ? 'Edit entry' : 'What did you do?'}</h2>
        <div class="kinds" role="radiogroup" aria-label="What you did">
          {#each CARE_KINDS as k (k)}
            <button type="button" role="radio" aria-checked={kind === k} class:on={kind === k} onclick={() => (kind = k)}>{CARE_LABELS[k]}</button>
          {/each}
        </div>

        <label class="row">
          <span>Crop {#if ['watered', 'fertilized', 'weeded', 'pest', 'note'].includes(kind)}<span class="muted">(leave empty for the whole garden)</span>{/if}</span>
          <input type="text" list="log-crops" maxlength={CARE_LIMITS.name} bind:value={cropText} placeholder="Tomato" />
          <datalist id="log-crops">
            {#each crops as c (c.id)}<option value={everydayName(c.name)}></option>{/each}
          </datalist>
        </label>
        {#if bedCrops.length}
          <div class="picks" aria-label="Crops in your bed">
            {#each bedCrops as c (c.name)}
              <button type="button" class:on={cropText === c.name} onclick={() => (cropText = cropText === c.name ? '' : c.name)}>
                <CropIcon cropId={c.id ?? ''} size={18} />{c.name}
              </button>
            {/each}
          </div>
        {/if}

        {#if kind === 'harvested'}
          <div class="pair">
            <label class="row">
              <span>How much <span class="muted">(optional)</span></span>
              <input type="number" inputmode="decimal" min="0" step="any" bind:value={amount} />
            </label>
            <label class="row">
              <span>Unit</span>
              <select bind:value={unit}>
                <option value="lb">lb</option>
                <option value="oz">oz</option>
                <option value="count">count</option>
              </select>
            </label>
          </div>
        {/if}

        <label class="row">
          <span>Date</span>
          <input type="date" max={today} bind:value={date} />
        </label>
        <label class="row">
          <span>Note <span class="muted">(optional)</span></span>
          <textarea rows="2" maxlength={CARE_LIMITS.note} bind:value={note} placeholder={kind === 'pest' ? 'Aphids under the kale leaves' : ''}></textarea>
        </label>

        {#if errors.length}
          <ul class="error" role="alert">{#each errors as e (e)}<li>{e}</li>{/each}</ul>
        {/if}
        <div class="actions">
          <button type="submit" class="btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add to log'}</button>
          {#if editing}<button type="button" class="btn-outline" onclick={clearForm}>Cancel</button>{/if}
        </div>
        {#if saved}<p class="saved" role="status">{saved}</p>{/if}
      </form>
    </aside>

    <section class="season" aria-label="Your season">
      {#if totals.length}
        <h2>Harvest in {year}</h2>
        <ul class="totals">
          {#each totals as t (t.cropName)}
            <li><span class="icon"><CropIcon cropId={t.cropId ?? ''} /></span><span class="name">{t.cropName}</span><span class="amt">{totalText(t)}</span></li>
          {/each}
        </ul>
      {/if}

      <div class="bar">
        <h2>Timeline</h2>
        <div class="filters">
          {#if years.length > 1}
            <label><span class="sr">Year</span><select bind:value={year}>{#each years as y (y)}<option value={y}>{y}</option>{/each}</select></label>
          {/if}
          <label>
            <span class="sr">What</span>
            <select bind:value={kindFilter}>
              <option value="all">Everything</option>
              {#each CARE_KINDS as k (k)}<option value={k}>{CARE_LABELS[k]}</option>{/each}
            </select>
          </label>
          <label>
            <span class="sr">Crop</span>
            <select bind:value={cropFilter}>
              <option value="all">All crops</option>
              {#each cropNames as n (n)}<option value={n}>{n}</option>{/each}
            </select>
          </label>
        </div>
      </div>

      {#if careLog.problem}<p class="error" role="alert">{careLog.problem}</p>{/if}
      {#if !careLog.loaded}
        <p class="muted">Loading…</p>
      {:else if shown.length === 0}
        <p class="muted empty">
          {careLog.list.length === 0 ? 'Nothing logged yet. Tap what you did, then "Add to log". "Done" on the plan\'s This week list adds tasks here too.' : 'Nothing matches.'}
        </p>
      {:else}
        <ol class="timeline">
          {#each shown as e, i (e.id)}
            {#if i === 0 || shown[i - 1]!.date !== e.date}<li class="day">{dayLabel(e.date)}</li>{/if}
            <li class="entry" class:editing={editing === e.id}>
              <span class="icon"><CropIcon cropId={e.cropId ?? ''} /></span>
              <div class="what">
                <span><strong>{CARE_LABELS[e.kind]}</strong>{#if e.cropName}: {e.cropName}{:else if e.kind !== 'note'}: whole garden{/if}{#if e.amount !== null}<span class="amt">, {amountText(e)}</span>{/if}</span>
                {#if e.note}<span class="note">{e.note}</span>{/if}
              </div>
              <div class="row-actions">
                <button type="button" class="link" onclick={() => edit(e)}>Edit</button>
                <button type="button" class="link danger" onclick={() => remove(e)} aria-label={`Delete ${CARE_LABELS[e.kind]} ${e.cropName} on ${e.date}`}>Delete</button>
              </div>
            </li>
          {/each}
        </ol>
      {/if}
    </section>
  </div>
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
    font-size: 20px;
    margin: 0 0 12px;
  }
  .lead {
    margin: 8px 0 6px;
    color: var(--muted);
  }
  .head a {
    color: var(--accent);
  }
  .layout {
    display: flex;
    flex-direction: column;
    gap: 28px;
    margin-top: 20px;
  }
  .panel {
    padding: 18px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  form h2 {
    margin: 0;
  }
  .kinds,
  .picks {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .kinds button,
  .picks button {
    min-height: 40px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 15px;
    cursor: pointer;
  }
  .picks button {
    color: var(--accent);
  }
  .kinds button.on,
  .picks button.on {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  .row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-weight: 600;
    min-width: 0;
  }
  .row input,
  .row textarea,
  .row select {
    min-height: var(--tap);
    width: 100%;
    box-sizing: border-box;
    font: inherit;
    font-weight: 400;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
  }
  .row textarea {
    padding: 10px 12px;
    resize: vertical;
  }
  .row .muted {
    display: inline;
    font-weight: 400;
    font-size: 14px;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .actions {
    display: flex;
    gap: 10px;
  }
  .actions > * {
    flex: 1;
  }
  .saved {
    margin: 0;
    color: var(--accent);
    font-weight: 600;
  }
  ul,
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  ul.error {
    padding-left: 18px;
    list-style: disc;
  }
  .totals {
    margin-bottom: 28px;
    border-top: 1px solid var(--line);
  }
  .totals li {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 10px;
    padding: 10px 0;
    border-bottom: 1px solid var(--line);
  }
  .totals .name {
    font-weight: 600;
  }
  .totals .amt {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .icon {
    display: flex;
    color: var(--accent);
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
    margin-bottom: 8px;
  }
  .bar h2 {
    margin: 0;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .filters select {
    min-height: 40px;
    padding: 0 8px;
    font: inherit;
    font-size: 15px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
  .day {
    padding: 16px 0 6px;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted);
    border-bottom: 1px solid var(--line);
  }
  .entry {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 4px 10px;
    padding: 10px 0;
    border-bottom: 1px solid var(--line);
  }
  .entry.editing {
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
  .what {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .note {
    font-size: 15px;
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  .row-actions {
    grid-column: 2;
    display: flex;
    gap: 16px;
  }
  .link {
    min-height: 36px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .link.danger {
    color: var(--danger);
  }
  .empty {
    padding: 16px 0;
  }
  @media (min-width: 900px) {
    main {
      padding-top: 40px;
    }
    h1 {
      font-size: 40px;
    }
    .lead {
      font-size: 19px;
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(340px, 1fr) minmax(0, 1.4fr);
      gap: 56px;
      align-items: start;
    }
    .side {
      position: sticky;
      top: 20px;
    }
    .entry {
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
    }
    .row-actions {
      grid-column: 3;
    }
  }
</style>
