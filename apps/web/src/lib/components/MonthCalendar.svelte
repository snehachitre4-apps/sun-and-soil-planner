<script lang="ts">
  import { monthDayLabel, monthWeeks, startMonth, taskMonths, taskTitle, tasksInMonth, type PlantingTask } from '@sun-and-soil/domain';

  /**
   * The Calendar tab: one month at a time, each crop in its own colour, each job a bar across the
   * days it can be done. Hardening off is drawn lighter. The list under the grid says the same in words.
   */
  let { tasks, nameOf, today }: { tasks: PlantingTask[]; nameOf: (id: string) => string; today: string } = $props();

  const months = $derived(taskMonths(tasks));
  let picked = $state<string | null>(null);
  const month = $derived(picked && months.includes(picked) ? picked : startMonth(tasks, today));
  const at = $derived(month ? months.indexOf(month) : -1);
  const weeks = $derived(month ? monthWeeks(tasks, month) : []);
  const jobs = $derived(month ? tasksInMonth(tasks, month) : []);

  // Dark enough for white text (4.5:1 or better) and different in lightness as well as hue.
  const COLOURS = ['#2f5d3a', '#8a3b6b', '#9b2f22', '#1e5f74', '#a8530f', '#5b4a9e', '#3f6f20', '#6e4b32'];
  const cropIds = $derived([...new Set(tasks.map((t) => t.cropId))]);
  const colour = (id: string) => COLOURS[cropIds.indexOf(id) % COLOURS.length]!;
  const SHORT: Record<PlantingTask['kind'], string> = {
    'start-indoors': 'start indoors',
    'harden-off': 'harden off',
    'plant-out': 'plant out',
    sow: 'sow',
    thin: 'thin'
  };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const monthName = (key: string) => `${MONTHS[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`;
  const md = (iso: string) => monthDayLabel(iso.slice(5))!;
  const range = (t: PlantingTask) => (t.from === t.to ? md(t.from) : `${md(t.from)} to ${md(t.to)}`);
  const barStyle = (t: PlantingTask, from: number, to: number, lane: number) =>
    `grid-column: ${from} / ${to + 1}; grid-row: ${lane + 2}; --c: ${colour(t.cropId)}`;
</script>

<section class="month" aria-labelledby="month-title">
  {#if !month}
    <p class="muted">No planting dates for these crops yet.</p>
  {:else}
    <div class="head">
      <button type="button" class="nav" aria-label="Previous month" disabled={at <= 0} onclick={() => (picked = months[at - 1]!)}>‹</button>
      <h2 id="month-title" aria-live="polite">{monthName(month)}</h2>
      <button type="button" class="nav" aria-label="Next month" disabled={at >= months.length - 1} onclick={() => (picked = months[at + 1]!)}>›</button>
    </div>
    <div class="grid" aria-hidden="true">
      <div class="names">
        {#each ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as d (d)}<span>{d}</span>{/each}
      </div>
      {#each weeks as w, i (i)}
        <div class="week">
          {#each w.days as d, j (j)}
            <span class="day" class:today={d === today} style="grid-column: {j + 1}">{d ? Number(d.slice(8)) : ''}</span>
          {/each}
          {#each w.bars as b (b.task.cropId + b.task.kind)}
            <span class="bar" class:light={b.task.kind === 'harden-off'} style={barStyle(b.task, b.fromCol, b.toCol, b.lane)} title="{taskTitle(b.task, nameOf(b.task.cropId))}: {range(b.task)}">
              {nameOf(b.task.cropId)} · {SHORT[b.task.kind]}
            </span>
          {/each}
        </div>
      {/each}
    </div>
    <h3>This month</h3>
    {#if jobs.length}
      <ul class="jobs">
        {#each jobs as t (t.cropId + t.kind)}
          <li>
            <span class="swatch" class:light={t.kind === 'harden-off'} style="--c: {colour(t.cropId)}" aria-hidden="true"></span>
            <span><strong>{taskTitle(t, nameOf(t.cropId))}</strong><span class="when">{range(t)}</span></span>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">Nothing to start this month.</p>
    {/if}
    <p class="muted small">Each colour is one crop. A bar is the window for that job: any day inside it works. Lighter bars are hardening off.</p>
  {/if}
</section>

<style>
  .month {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .head h2 {
    margin: 0;
    font-size: 22px;
  }
  .nav {
    width: var(--tap);
    height: var(--tap);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    font-size: 22px;
  }
  .nav:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .grid {
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
    padding: 8px 6px;
  }
  .names,
  .week {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }
  .names {
    font-size: 13px;
    font-weight: 700;
    color: var(--muted);
    text-align: center;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--line);
  }
  .week {
    row-gap: 3px;
    min-height: 64px;
    padding: 2px 0 6px;
    border-bottom: 1px solid var(--soft);
  }
  .week:last-child {
    border-bottom: 0;
  }
  .day {
    grid-row: 1;
    justify-self: start;
    padding: 2px 6px;
    font-size: 14px;
    font-weight: 600;
  }
  .day.today {
    background: var(--danger);
    color: var(--surface);
    border-radius: 999px;
  }
  .bar {
    height: 22px;
    line-height: 22px;
    margin: 0 2px;
    padding: 0 6px;
    border-radius: 6px;
    background: var(--c);
    color: #ffffff;
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .bar.light,
  .swatch.light {
    background: color-mix(in srgb, var(--c) 22%, var(--surface));
    color: var(--text);
    box-shadow: inset 0 0 0 2px var(--c);
  }
  h3 {
    margin: 6px 0 0;
    font-family: var(--font-body);
    font-size: 17px;
  }
  .jobs {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .jobs li {
    display: flex;
    gap: 10px;
    align-items: flex-start;
  }
  .swatch {
    flex: none;
    width: 14px;
    height: 14px;
    margin-top: 4px;
    border-radius: 4px;
    background: var(--c);
  }
  .when {
    display: block;
    color: var(--muted);
    font-size: 15px;
  }
  .small {
    font-size: 14px;
    margin: 0;
  }
  @media (max-width: 699px) {
    .bar {
      font-size: 11px;
      padding: 0 4px;
    }
  }
</style>
