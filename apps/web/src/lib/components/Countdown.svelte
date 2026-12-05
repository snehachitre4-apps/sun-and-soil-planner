<script lang="ts">
  import {
    buildCountdown,
    daysBetween,
    frostDateFor,
    monthDayLabel,
    singularName,
    thisWeek,
    toIcs,
    upcoming,
    addDays,
    everydayName,
    TASK_TO_CARE,
    type CountdownCrop,
    type PlantingTask,
    type PlantingTimeFile,
    type TimingNote
  } from '@sun-and-soil/domain';
  import { account } from '#lib/account.svelte.ts';
  import { addEntry, careLog, loadCareLog } from '#lib/care-log.svelte.ts';

  /**
   * "When to plant": dated tasks counted from the user's average last spring frost,
   * a "This week" list, and an .ics file for their own calendar app.
   */
  let {
    lastSpring,
    stationName,
    crops,
    nameOf,
    file,
    today
  }: {
    lastSpring: string | null;
    stationName: string;
    crops: CountdownCrop[];
    nameOf: (id: string) => string;
    file: PlantingTimeFile;
    /** "YYYY-MM-DD" in the user's own time zone. */
    today: string;
  } = $props();

  const countdown = $derived(lastSpring ? buildCountdown(frostDateFor(lastSpring, today), crops, file) : null);
  const now = $derived(countdown ? thisWeek(countdown.tasks, today) : []);
  const passed = $derived(countdown ? countdown.tasks.filter((t) => t.to < today) : []);
  const later = $derived(countdown ? upcoming(countdown.tasks, today).filter((t) => !now.includes(t)) : []);

  // "Done" on a This week task adds it to the care log. A task counts as done when the log has
  // the same step for that crop from two weeks before its window opens.
  $effect(() => {
    if (account.checked && !careLog.loaded) loadCareLog();
  });
  const done = (t: PlantingTask) =>
    careLog.list.some((e) => e.kind === TASK_TO_CARE[t.kind] && e.cropId === t.cropId && e.date >= addDays(t.from, -14) && e.date <= today);
  let saving = $state<string | null>(null);
  let logError = $state<string | null>(null);
  async function markDone(t: PlantingTask) {
    saving = t.cropId + t.kind;
    logError = null;
    try {
      await addEntry({ date: today, kind: TASK_TO_CARE[t.kind], cropId: t.cropId, cropName: everydayName(nameOf(t.cropId)), amount: null, unit: null, note: '' });
    } catch (e) {
      logError = (e as Error).message;
    }
    saving = null;
  }

  const lower = (id: string) => nameOf(id).toLowerCase();
  /** "pepper seedlings", "pole bean seeds" */
  const one = (id: string) => singularName(nameOf(id)).toLowerCase();
  function title(t: PlantingTask): string {
    switch (t.kind) {
      case 'start-indoors':
        return `Start ${one(t.cropId)} seeds indoors`;
      case 'harden-off':
        return `Harden off ${one(t.cropId)} seedlings`;
      case 'plant-out':
        return t.method === 'slips' ? `Plant ${one(t.cropId)} slips in the bed` : `Plant ${one(t.cropId)} seedlings in the bed`;
      case 'sow':
        return t.method === 'seed-potato' ? 'Plant seed potatoes in the bed' : `Sow ${one(t.cropId)} seeds in the bed`;
      case 'thin':
        return `Thin ${lower(t.cropId)} to ${t.thinToIn} in apart`;
    }
  }

  const md = (iso: string) => monthDayLabel(iso.slice(5))!;
  const range = (t: PlantingTask) => (t.from === t.to ? md(t.from) : `${md(t.from)} to ${md(t.to)}`);
  const sourceOf = (id: string) => file.sources[id];

  function noteText(n: TimingNote): string {
    const name = nameOf(n.cropId);
    if (n.kind === 'soil-temp') return `${name}: sow when the soil reaches ${n.soilTempF} °F. A soil thermometer tells you.`;
    if (n.kind === 'also-seed') return `${name}: you can also sow seeds in the bed${n.soilTempF ? ` once the soil reaches ${n.soilTempF} °F` : ''}.`;
    if (n.kind === 'words') return `${name}: ${n.text?.toLowerCase()}.`;
    return `${name}: our guides give no planting time yet.`;
  }

  function download() {
    if (!countdown) return;
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const events = countdown.tasks.map((t) => {
      const src = sourceOf(t.source);
      return {
        uid: `${t.cropId}-${t.kind}-${t.from}@sun-and-soil-planner`,
        from: t.from,
        to: t.to,
        title: title(t),
        description: `Any day in this window works. Counted from your average last frost, ${md(countdown.frostDate)}. Source: ${src?.publisher ?? ''} ${src?.url ?? ''}`
      };
    });
    const blob = new Blob([toIcs(events, stamp)], { type: 'text/calendar' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sun-and-soil-planting.ics';
    a.click();
    URL.revokeObjectURL(a.href);
  }
</script>

<section aria-labelledby="when">
  <h2 id="when">When to plant</h2>
  {#if !countdown}
    <p>Your nearest weather station ({stationName}) rarely gets frost, so there is no last frost date to count from.</p>
  {:else}
    <p class="muted">
      Counted from your average last frost, <strong>{md(countdown.frostDate)}</strong>
      ({daysBetween(today, countdown.frostDate) > 0 ? `${daysBetween(today, countdown.frostDate)} days away` : 'passed'}).
    </p>
    <details class="tip">
      <summary>What does "last frost" mean?</summary>
      <p>Half of years have their last freezing night (32 °F) after this date, so frost can still come. Tender plants like tomatoes go out after it.</p>
    </details>

    <h3>This week</h3>
    {#if now.length}
      <ul class="tasks">
        {#each now as t (t.cropId + t.kind)}
          <li class="now">
            <span><strong>{title(t)}</strong> <span class="when">{range(t)}</span></span>
            {#if done(t)}
              <a class="logged" href="/log">Logged ✓</a>
            {:else}
              <button type="button" class="done" disabled={saving === t.cropId + t.kind} onclick={() => markDone(t)}>Done</button>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">Nothing to do this week.{later[0] ? ` Next: ${title(later[0]).toLowerCase()}, from ${md(later[0].from)}.` : ''}</p>
    {/if}

    {#if logError}<p class="error" role="alert">{logError}</p>{/if}

    {#if later.length}
      <h3>Coming up</h3>
      <ul class="tasks">
        {#each later as t (t.cropId + t.kind)}
          <li>{title(t)} <span class="when">{range(t)}</span></li>
        {/each}
      </ul>
    {/if}

    {#if passed.length}
      <p class="muted small">Already passed: {passed.map((t) => `${title(t).toLowerCase()} (${range(t)})`).join('; ')}.</p>
    {/if}

    {#if countdown.notes.length}
      <ul class="notes">
        {#each countdown.notes as n (n.cropId + n.kind)}<li>{noteText(n)}</li>{/each}
      </ul>
    {/if}

    <details class="tip">
      <summary>What do these steps mean?</summary>
      <ul>
        <li><strong>Harden off:</strong> put seedlings outside a little longer each day, with less water, so they get used to sun and wind before planting.</li>
        <li><strong>Thin:</strong> pull or snip extra seedlings so the ones left have room. Do it in steps when the soil is damp.</li>
      </ul>
    </details>

    {#if countdown.tasks.length}
      <button type="button" class="btn-primary" onclick={download}>Add to my calendar</button>
      <p class="muted small">Downloads a calendar file that works with Google, Apple and Outlook calendars.</p>
    {/if}

  {/if}
</section>

<style>
  h3 {
    font-family: var(--font-body);
    font-size: 17px;
    margin: 14px 0 6px;
  }
  p {
    margin: 0 0 8px;
  }
  .tasks,
  .notes,
  .tip ul {
    margin: 0;
    padding-left: 20px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .notes {
    margin-top: 12px;
    color: var(--muted);
  }
  .when {
    display: block;
    color: var(--muted);
    font-size: 15px;
  }
  .tip summary {
    cursor: pointer;
    color: var(--accent);
    font-weight: 600;
    min-height: var(--tap);
    display: flex;
    align-items: center;
  }
  .btn-primary {
    margin-top: 16px;
    width: 100%;
  }
  .small {
    font-size: 14px;
    margin-top: 8px;
  }
  @media (min-width: 900px) {
    .btn-primary {
      width: auto;
    }
  }
  .tasks li.now {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .done {
    flex: none;
    min-height: 40px;
    min-width: 72px;
    padding: 0 14px;
    border: 1px solid var(--accent);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--accent);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .logged {
    flex: none;
    color: var(--accent);
    font-weight: 600;
    font-size: 15px;
  }
</style>
