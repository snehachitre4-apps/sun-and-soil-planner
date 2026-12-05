<script lang="ts">
  import { onMount } from 'svelte';
  import { bedSizeLabel } from '@sun-and-soil/domain';
  import { loadSetup } from '#lib/setup.ts';

  /**
   * The setup steps as pills, on every step and on the plan. Each pill says what was chosen
   * ("Bed · 8 × 4 ft") and goes back to that step with the answers still filled in.
   * Phones show "‹ Bed · Step 3 of 4" instead, since four pills don't fit.
   */
  let { current }: { current: 1 | 2 | 3 | 4 } = $props();

  let summary = $state<[string | null, string | null, string | null]>([null, null, null]);
  onMount(() => {
    const s = loadSetup();
    const crops = (s.plantings?.length ?? 0) + (s.helpers?.length ?? 0);
    summary = [s.zip ? `ZIP ${s.zip}` : null, s.bed ? bedSizeLabel(s.bed) : null, crops ? `${crops} picked` : null];
  });

  const STEPS = [
    { n: 1, label: 'Where', href: '/' },
    { n: 2, label: 'Bed', href: '/bed' },
    { n: 3, label: 'Crops', href: '/grow' },
    { n: 4, label: 'Your plan', href: '/plan' }
  ] as const;

  /** A step can be opened once every step before it is answered. */
  const open = $derived(STEPS.map((s) => s.n === 1 || summary.slice(0, s.n - 1).every(Boolean)));
  const back = $derived(current > 1 ? STEPS[current - 2] : null);
</script>

<nav class="steps" aria-label="Setup steps">
  <ol class="pills">
    {#each STEPS as s, i (s.n)}
      {@const done = s.n < 4 && Boolean(summary[i])}
      <li>
        {#if s.n === current}
          <span class="pill now" aria-current="step">{s.n} {s.label}</span>
        {:else if open[i]}
          <a class="pill" href={s.href}>
            {#if done}<span class="tick" aria-label="done">✓</span>{/if}
            {s.n} {s.label}{#if done && summary[i]}<span class="what"> · {summary[i]}</span>{/if}
          </a>
        {:else}
          <span class="pill later">{s.n} {s.label}</span>
        {/if}
      </li>
    {/each}
  </ol>
  <div class="compact">
    {#if back}
      <a class="back" href={back.href}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        {back.label}
      </a>
    {/if}
    <span class="muted">Step {current} of 4</span>
  </div>
</nav>

<style>
  .steps {
    font-size: 15px;
  }
  .pills {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .pill {
    min-height: 40px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0 14px;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--surface);
    color: var(--text);
    text-decoration: none;
    font-weight: 600;
  }
  a.pill:hover {
    border-color: var(--accent);
  }
  .pill.now {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }
  .pill.later {
    color: var(--muted);
    background: transparent;
  }
  .tick {
    color: var(--accent);
  }
  .what {
    font-weight: 400;
    color: var(--muted);
  }
  .compact {
    display: none;
    align-items: center;
    gap: 12px;
  }
  .back {
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0 12px 0 8px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface);
    color: var(--text);
    font-weight: 600;
    text-decoration: none;
  }
  .back svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  @media (max-width: 699px) {
    .pills {
      display: none;
    }
    .compact {
      display: flex;
    }
  }
</style>
