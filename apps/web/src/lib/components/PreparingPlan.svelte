<script lang="ts">
  import { onMount } from 'svelte';

  /** Shown for a moment between picking crops and the plan, so the plan arriving feels like a result. */
  let { crops, bedLabel }: { crops: number; bedLabel: string } = $props();
  let ticked = $state(0);
  onMount(() => {
    const timer = setInterval(() => (ticked = Math.min(3, ticked + 1)), 380);
    return () => clearInterval(timer);
  });
  const STEPS = ['Tall crops to the north', 'Good neighbours side by side', 'Planting dates from your frost date'];
</script>

<section class="preparing" role="status" aria-live="polite">
  <svg width="88" height="88" viewBox="0 0 24 24" aria-hidden="true">
    <path class="stem" d="M12 21v-9" />
    <path class="leaf" d="M12 12c0-4 3-7 8-7 0 4-3 7-8 7z" />
    <path class="leaf two" d="M12 14c0-3-2.5-6-7-6 0 3.5 2.5 6 7 6z" />
    <path class="soil" d="M6 21h12" />
  </svg>
  <h1>Preparing your plan</h1>
  <p class="muted">Placing {crops} {crops === 1 ? 'crop' : 'crops'} in your {bedLabel} bed and working out your planting dates.</p>
  <ul>
    {#each STEPS as s, i (s)}
      <li class:done={i < ticked}><span class="mark" aria-hidden="true">{i < ticked ? '✓' : ''}</span>{s}</li>
    {/each}
  </ul>
  <p class="muted small">Then you'll see your bed layout.</p>
</section>

<style>
  .preparing {
    min-height: 60vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    text-align: center;
  }
  h1 {
    margin: 0;
    font-size: 30px;
  }
  p {
    margin: 0;
    max-width: 34ch;
  }
  svg path {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  svg .soil {
    stroke: var(--soil);
  }
  .leaf {
    transform-origin: 12px 13px;
    animation: grow 1.2s ease-out both;
  }
  .leaf.two {
    animation-delay: 0.3s;
  }
  @keyframes grow {
    from {
      transform: scale(0.2);
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .leaf {
      animation: none;
    }
  }
  ul {
    list-style: none;
    margin: 4px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
    text-align: left;
  }
  li {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--muted);
  }
  li.done {
    color: var(--text);
  }
  .mark {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 2px solid var(--line);
    display: grid;
    place-items: center;
    font-size: 13px;
    font-weight: 700;
  }
  li.done .mark {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }
  .small {
    font-size: 14px;
  }
</style>
