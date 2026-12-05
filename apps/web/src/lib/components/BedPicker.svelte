<script lang="ts">
  import { goto } from '$app/navigation';
  import { bedSizeLabel, defaultBedName, MAX_BED_NAME, MAX_BEDS, type GardenSetup } from '@sun-and-soil/domain';
  import { addSavedBed, pickSavedBed, removeSavedBed, renameSavedBed } from '#lib/setup.ts';

  /**
   * The garden's beds as a row of chips above the plan. Picking one shows its layout; "Add a bed"
   * starts the bed and crop steps for a new, empty bed. Each bed keeps its own size, direction and crops.
   */
  let { setup, onchange }: { setup: GardenSetup; onchange: () => void } = $props();

  const beds = $derived(setup.beds ?? []);
  const active = $derived(beds.find((b) => b.id === setup.activeBedId) ?? null);
  let mode = $state<'idle' | 'add' | 'rename' | 'remove'>('idle');
  let name = $state('');

  function pick(id: string) {
    if (id === setup.activeBedId) return;
    pickSavedBed(id);
    mode = 'idle';
    onchange();
  }
  function startAdd() {
    name = '';
    mode = 'add';
  }
  function add(e: SubmitEvent) {
    e.preventDefault();
    if (addSavedBed(name)) goto('/bed');
  }
  function startRename() {
    name = active?.name ?? '';
    mode = 'rename';
  }
  function rename(e: SubmitEvent) {
    e.preventDefault();
    if (active && name.trim()) renameSavedBed(active.id, name);
    mode = 'idle';
    onchange();
  }
  function remove() {
    if (active) removeSavedBed(active.id);
    mode = 'idle';
    onchange();
  }
  const focus = (el: HTMLElement) => el.focus();
</script>

<section class="picker" aria-labelledby="beds-title">
  <h2 id="beds-title">Your beds</h2>
  <div class="chips" role="group" aria-labelledby="beds-title">
    {#each beds as b (b.id)}
      <button type="button" class="chip" aria-pressed={b.id === setup.activeBedId} onclick={() => pick(b.id)}>
        <strong>{b.name}</strong>
        <span>{b.bed ? bedSizeLabel(b.bed) : 'not set up'}</span>
      </button>
    {/each}
    {#if beds.length < MAX_BEDS}
      <button type="button" class="chip add" onclick={startAdd} aria-expanded={mode === 'add'}>+ Add a bed</button>
    {/if}
  </div>

  {#if mode === 'add'}
    <form class="inline" onsubmit={add}>
      <label for="bed-name">Name your new bed</label>
      <div class="row">
        <input id="bed-name" use:focus bind:value={name} maxlength={MAX_BED_NAME} placeholder={defaultBedName(setup)} autocomplete="off" />
        <button type="submit" class="btn-primary">Add and set it up</button>
        <button type="button" class="link-btn" onclick={() => (mode = 'idle')}>Cancel</button>
      </div>
      <p class="muted">Next you'll pick its size and what to grow. Your other beds stay as they are.</p>
    </form>
  {:else if mode === 'rename' && active}
    <form class="inline" onsubmit={rename}>
      <label for="bed-rename">New name for {active.name}</label>
      <div class="row">
        <input id="bed-rename" use:focus bind:value={name} maxlength={MAX_BED_NAME} required autocomplete="off" />
        <button type="submit" class="btn-primary">Save name</button>
        <button type="button" class="link-btn" onclick={() => (mode = 'idle')}>Cancel</button>
      </div>
    </form>
  {:else if mode === 'remove' && active}
    <div class="inline" role="alertdialog" aria-labelledby="remove-q">
      <p id="remove-q"><strong>Remove {active.name} and its crops?</strong> This can't be undone.</p>
      <div class="row">
        <button type="button" class="btn-danger" use:focus onclick={remove}>Yes, remove it</button>
        <button type="button" class="link-btn" onclick={() => (mode = 'idle')}>Keep it</button>
      </div>
    </div>
  {:else if active}
    <p class="manage">
      <button type="button" class="link-btn" onclick={startRename}>Rename {active.name}</button>
      {#if beds.length > 1}
        <button type="button" class="link-btn danger" onclick={() => (mode = 'remove')}>Remove this bed</button>
      {/if}
    </p>
  {/if}
</section>

<style>
  .picker {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 16px;
  }
  h2 {
    font-family: var(--font-body);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--muted);
    margin: 0;
  }
  .chips {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .chip {
    flex: none;
    min-height: var(--tap);
    padding: 0 16px;
    display: flex;
    align-items: center;
    gap: 8px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }
  .chip span {
    font-size: 14px;
    color: var(--muted);
  }
  .chip[aria-pressed='true'] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }
  .chip[aria-pressed='true'] span {
    color: inherit;
    opacity: 0.85;
  }
  .chip.add {
    border: 2px dashed var(--line);
    background: none;
    color: var(--accent);
    font-weight: 700;
  }
  .chip:focus-visible,
  .link-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .inline {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .inline p {
    margin: 0;
  }
  label {
    font-weight: 600;
  }
  .row {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
  }
  input {
    flex: 1 1 180px;
    min-height: var(--tap);
    padding: 0 12px;
    font: inherit;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--bg);
    color: var(--text);
  }
  .muted {
    font-size: 14px;
  }
  .manage {
    margin: 0;
    display: flex;
    gap: 18px;
    flex-wrap: wrap;
  }
  .link-btn {
    min-height: 40px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .link-btn.danger {
    color: var(--danger);
  }
  .btn-danger {
    min-height: var(--tap);
    padding: 0 18px;
    border: 0;
    border-radius: var(--radius);
    background: var(--danger);
    color: var(--bg);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
</style>
