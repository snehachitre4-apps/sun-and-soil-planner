<script lang="ts">
  import { onMount } from 'svelte';
  import { checkSeed, everydayName, importSeedsCsv, matchCrop, seedsToCsv, SEED_LIMITS, type Crop, type Seed, type SeedInput } from '@sun-and-soil/domain';
  import CropIcon from '#lib/components/CropIcon.svelte';
  import { loadCrops } from '#lib/crops.ts';
  import { account } from '#lib/account.svelte.ts';
  import { addMany, addSeed, loadSeeds, removeSeed, seeds, updateSeed } from '#lib/seeds.svelte.ts';

  type Tab = 'all' | 'have' | 'want' | 'fav';
  const TABS: { id: Tab; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'have', label: 'I have' },
    { id: 'want', label: 'I want' },
    { id: 'fav', label: 'Favourites' }
  ];
  const year = new Date().getFullYear();

  let crops = $state<Crop[]>([]);
  let tab = $state<Tab>('all');

  // The form: adding a new seed, or editing one (editing holds its id).
  let editing = $state<string | null>(null);
  let cropText = $state('');
  let variety = $state('');
  let status = $state<'have' | 'want'>('have');
  let favourite = $state(false);
  let packets = $state<number | string | null>('');
  let packetYear = $state<number | string | null>('');
  let notes = $state('');
  let errors = $state<string[]>([]);
  let busy = $state(false);

  let importNote = $state<string | null>(null);
  let skipped = $state<{ row: number; reason: string }[]>([]);

  const shown = $derived(
    seeds.list.filter((s) => (tab === 'all' ? true : tab === 'fav' ? s.favourite : s.status === tab))
  );
  const count = (t: Tab) => seeds.list.filter((s) => (t === 'all' ? true : t === 'fav' ? s.favourite : s.status === t)).length;
  const matched = $derived(cropText.trim() ? matchCrop(crops, cropText) : null);

  onMount(async () => {
    loadCrops().then((f) => (crops = f.crops)).catch(() => {});
  });
  // Load again when sign-in state is known or changes.
  $effect(() => {
    if (account.checked) {
      void account.user;
      loadSeeds();
    }
  });

  function clearForm() {
    editing = null;
    cropText = variety = notes = '';
    packets = packetYear = '';
    status = 'have';
    favourite = false;
    errors = [];
  }

  function edit(s: Seed) {
    editing = s.id;
    cropText = s.cropName;
    variety = s.variety;
    status = s.status;
    favourite = s.favourite;
    packets = s.packets === null ? '' : String(s.packets);
    packetYear = s.packetYear === null ? '' : String(s.packetYear);
    notes = s.notes;
    errors = [];
    document.getElementById('seed-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const crop = matched;
    const check = checkSeed(
      {
        cropId: crop?.id ?? null,
        cropName: crop ? everydayName(crop.name) : cropText.trim(),
        variety,
        status,
        favourite,
        packets,
        packetYear,
        notes
      },
      year
    );
    if (!check.ok) {
      errors = check.errors;
      return;
    }
    busy = true;
    try {
      if (editing) await updateSeed(editing, check.seed);
      else await addSeed(check.seed);
      clearForm();
    } catch (e) {
      errors = [(e as Error).message];
    }
    busy = false;
  }

  async function toggleFavourite(s: Seed) {
    const { id: _id, ...input } = s;
    await updateSeed(s.id, { ...input, favourite: !s.favourite }).catch((e) => (seeds.problem = (e as Error).message));
  }

  async function remove(s: Seed) {
    await removeSeed(s.id).catch((e) => (seeds.problem = (e as Error).message));
    if (editing === s.id) clearForm();
  }

  async function importFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    importNote = null;
    skipped = [];
    if (file.size > 1_000_000) {
      importNote = 'That file is over 1 MB. Try a smaller CSV.';
      return;
    }
    const result = importSeedsCsv(await file.text(), crops, year);
    skipped = result.skipped;
    try {
      const { added, alreadyThere } = await addMany(result.seeds);
      const parts = [`Added ${added} ${added === 1 ? 'seed' : 'seeds'}.`];
      if (alreadyThere) parts.push(`${alreadyThere} already on your list.`);
      if (result.skipped.length) parts.push(`${result.skipped.length} ${result.skipped.length === 1 ? 'row' : 'rows'} left out:`);
      importNote = parts.join(' ');
    } catch (e) {
      importNote = (e as Error).message;
    }
  }

  function exportCsv() {
    const blob = new Blob([seedsToCsv(seeds.list)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'my-seeds.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const meta = (s: Seed) =>
    [
      s.status === 'want' ? 'Want' : 'Have',
      s.packets !== null ? `${s.packets} ${s.packets === 1 ? 'packet' : 'packets'}` : null,
      s.packetYear !== null ? `packed for ${s.packetYear}` : null
    ]
      .filter(Boolean)
      .join(' · ');
</script>

<svelte:head>
  <title>My seeds · Sun & Soil Planner</title>
</svelte:head>

<main>
  <div class="head">
    <h1>My seeds</h1>
    <p class="lead">Keep track of the seeds you have and the ones you'd like to try.</p>
    {#if account.checked && !account.user}
      <p class="muted">Saved in this browser. <a href="/account">Sign in</a> to keep your list on every device.</p>
    {/if}
  </div>

  <div class="layout">
    <section class="list" aria-label="Your seeds">
      <div class="tabs" role="tablist">
        {#each TABS as t (t.id)}
          <button type="button" role="tab" aria-selected={tab === t.id} class:on={tab === t.id} onclick={() => (tab = t.id)}>
            {t.label} <span class="n">{count(t.id)}</span>
          </button>
        {/each}
      </div>

      {#if seeds.problem}<p class="error" role="alert">{seeds.problem}</p>{/if}

      {#if !seeds.loaded}
        <p class="muted">Loading…</p>
      {:else if shown.length === 0}
        <p class="empty muted">
          {#if seeds.list.length === 0}No seeds yet. Add one<span class="wide-only">, or import a CSV</span>.{:else}Nothing here yet.{/if}
        </p>
      {:else}
        <ul>
          {#each shown as s (s.id)}
            <li class:editing={editing === s.id}>
              <button
                type="button"
                class="star"
                class:on={s.favourite}
                aria-pressed={s.favourite}
                aria-label={s.favourite ? `Remove ${s.cropName} from favourites` : `Add ${s.cropName} to favourites`}
                onclick={() => toggleFavourite(s)}>{s.favourite ? '★' : '☆'}</button>
              <span class="icon"><CropIcon cropId={s.cropId ?? ''} /></span>
              <div class="what">
                <span class="name">{s.cropName}{#if s.variety}<span class="variety">, {s.variety}</span>{/if}</span>
                <span class="meta">{meta(s)}</span>
                {#if s.notes}<span class="notes">{s.notes}</span>{/if}
              </div>
              <div class="row-actions">
                <button type="button" class="link" onclick={() => edit(s)}>Edit</button>
                <button type="button" class="link danger" onclick={() => remove(s)} aria-label={`Delete ${s.cropName} ${s.variety}`}>Delete</button>
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <aside class="side">
      <form id="seed-form" class="panel" onsubmit={submit} novalidate>
        <h2>{editing ? 'Edit seed' : 'Add a seed'}</h2>
        <label class="row">
          <span>Crop</span>
          <input type="text" list="crop-names" maxlength={SEED_LIMITS.name} required bind:value={cropText} placeholder="Tomato" />
          <datalist id="crop-names">
            {#each crops as c (c.id)}<option value={everydayName(c.name)}></option>{/each}
          </datalist>
          {#if cropText.trim() && crops.length}
            <span class="hint">{matched ? `Matched to our ${everydayName(matched.name).toLowerCase()} guide` : 'Not in our guides yet. Saved as you typed it.'}</span>
          {/if}
        </label>
        <label class="row">
          <span>Variety <span class="muted">(optional)</span></span>
          <input type="text" maxlength={SEED_LIMITS.variety} bind:value={variety} placeholder="Cherokee Purple" />
        </label>
        <fieldset class="row">
          <legend>This seed is</legend>
          <div class="choice">
            <label><input type="radio" value="have" bind:group={status} /> In my seed box</label>
            <label><input type="radio" value="want" bind:group={status} /> On my wish list</label>
          </div>
        </fieldset>
        <div class="pair">
          <label class="row">
            <span>Packets</span>
            <input type="number" inputmode="numeric" min="0" max={SEED_LIMITS.packets} bind:value={packets} />
          </label>
          <label class="row">
            <span>Packed for</span>
            <input type="number" inputmode="numeric" min={SEED_LIMITS.oldestYear} max={year + 1} bind:value={packetYear} placeholder={String(year)} />
          </label>
        </div>
        <label class="row">
          <span>Notes <span class="muted">(optional)</span></span>
          <textarea rows="2" maxlength={SEED_LIMITS.notes} bind:value={notes}></textarea>
        </label>
        <label class="check"><input type="checkbox" bind:checked={favourite} /> Favourite</label>
        {#if errors.length}
          <ul class="error" role="alert">{#each errors as e (e)}<li>{e}</li>{/each}</ul>
        {/if}
        <div class="actions">
          <button type="submit" class="btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add seed'}</button>
          {#if editing}<button type="button" class="btn-outline" onclick={clearForm}>Cancel</button>{/if}
        </div>
      </form>

      <!-- Shown on computers and wide tablets only: picking a CSV file on a phone is awkward. -->
      <section class="panel csv">
        <h2>Import or export</h2>
        <p class="muted">
          A CSV with a <code>crop</code> column, plus any of: variety, status (have or want), favourite, packets, year, notes.
          Seeds already on your list are skipped.
        </p>
        <div class="actions">
          <label class="btn-outline file">
            Import CSV
            <input type="file" accept=".csv,text/csv" onchange={importFile} />
          </label>
          <button type="button" class="btn-outline" onclick={exportCsv} disabled={seeds.list.length === 0}>Export CSV</button>
        </div>
        {#if importNote}<p class="note" role="status">{importNote}</p>{/if}
        {#if skipped.length}
          <ul class="skipped">
            {#each skipped.slice(0, 20) as s (s.row)}<li>Row {s.row}: {s.reason}</li>{/each}
            {#if skipped.length > 20}<li>…and {skipped.length - 20} more.</li>{/if}
          </ul>
        {/if}
      </section>
    </aside>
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
  .layout {
    display: flex;
    flex-direction: column;
    gap: 24px;
    margin-top: 20px;
  }
  .tabs {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    border-bottom: 1px solid var(--line);
  }
  .tabs button {
    min-height: var(--tap);
    padding: 0 12px;
    border: 0;
    border-bottom: 3px solid transparent;
    background: none;
    color: var(--muted);
    font: inherit;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }
  .tabs button.on {
    color: var(--accent);
    border-bottom-color: var(--accent);
  }
  .n {
    font-weight: 400;
    font-size: 14px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .list li {
    display: grid;
    grid-template-columns: auto auto minmax(0, 1fr);
    align-items: start;
    gap: 6px 10px;
    padding: 12px 0;
    border-bottom: 1px solid var(--line);
  }
  .list li.editing {
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
  .star {
    width: var(--tap);
    height: var(--tap);
    margin: -10px -6px -10px -12px;
    border: 0;
    background: none;
    font-size: 22px;
    color: var(--muted);
    cursor: pointer;
  }
  .star.on {
    color: var(--accent);
  }
  .icon {
    display: flex;
    padding-top: 2px;
    color: var(--accent);
  }
  .what {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .name {
    font-weight: 700;
  }
  .variety {
    font-weight: 400;
  }
  .meta,
  .notes {
    font-size: 15px;
    color: var(--muted);
  }
  .notes {
    overflow-wrap: anywhere;
  }
  .row-actions {
    grid-column: 3;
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
    padding: 20px 0;
  }
  .side {
    display: flex;
    flex-direction: column;
    gap: 20px;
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
  .row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-weight: 600;
    min-width: 0;
  }
  fieldset.row {
    border: 0;
    margin: 0;
    padding: 0;
  }
  legend {
    padding: 0;
    margin-bottom: 6px;
  }
  .row input:not([type='radio']),
  .row textarea {
    min-height: var(--tap);
    font: inherit;
    font-weight: 400;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    width: 100%;
    box-sizing: border-box;
  }
  .row textarea {
    padding: 10px 12px;
    resize: vertical;
  }
  .hint {
    font-weight: 400;
    font-size: 14px;
    color: var(--muted);
  }
  .choice {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 18px;
    font-weight: 400;
  }
  input[type='radio'],
  input[type='checkbox'] {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--accent);
  }
  .head a {
    color: var(--accent);
  }
  .choice label,
  .check {
    min-height: 40px;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .actions {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .actions > * {
    flex: 1;
  }
  .file {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }
  .file input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }
  .file:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .panel .muted {
    margin-bottom: 14px;
  }
  .note {
    margin: 14px 0 0;
  }
  .skipped {
    margin-top: 6px;
    font-size: 14px;
    color: var(--muted);
  }
  ul.error {
    padding-left: 18px;
    list-style: disc;
  }
  @media (max-width: 699px) {
    .csv,
    .wide-only {
      display: none;
    }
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
      grid-template-columns: minmax(0, 1.4fr) minmax(320px, 1fr);
      gap: 56px;
      align-items: start;
    }
    .list li {
      grid-template-columns: auto auto minmax(0, 1fr) auto;
      align-items: center;
    }
    .row-actions {
      grid-column: 4;
    }
    .side {
      position: sticky;
      top: 20px;
    }
  }
</style>
