<script lang="ts">
  let { label }: { label: string } = $props();
</script>

<!-- A sprout grows from the soil while we wait. It stands still for people who ask for less motion. -->
<div class="loader" role="status">
  <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
    <path class="soil" d="M8 38h28" />
    <path class="stem" d="M22 38V20" />
    <path class="leaf" d="M22 25c-6 0-10-4-10-9 6 0 10 4 10 9z" />
    <path class="leaf" d="M22 21c0-6 4-10 10-10 0 6-4 10-10 10z" />
  </svg>
  <span>{label}</span>
</div>

<style>
  .loader {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 16px 0;
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
    color: var(--muted);
  }
  .soil {
    stroke: var(--soil);
    stroke-width: 3;
    stroke-linecap: round;
    fill: none;
  }
  .stem {
    stroke: var(--accent);
    stroke-width: 2.5;
    stroke-linecap: round;
    fill: none;
    transform-box: fill-box;
    transform-origin: 50% 100%;
    animation: grow 1.6s ease-out infinite;
  }
  .leaf {
    fill: var(--accent);
    transform-box: fill-box;
    transform-origin: 50% 100%;
    animation: leaf 1.6s ease-out infinite;
  }
  @keyframes grow {
    0% { transform: scaleY(0); }
    50%, 100% { transform: scaleY(1); }
  }
  @keyframes leaf {
    0%, 35% { transform: scale(0); }
    75%, 100% { transform: scale(1); }
  }
  @media (prefers-reduced-motion: reduce) {
    .stem, .leaf { animation: none; }
  }
</style>
