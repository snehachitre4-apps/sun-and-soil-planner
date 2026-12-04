<script lang="ts">
  import type { Snippet } from 'svelte';

  /**
   * The frame every setup step shares: the 3-part progress bar, then the question and the answer.
   * Phones: one column. Computers (900 px and up): question on the left, answer on the right.
   */
  let { step, question, answer }: { step: 1 | 2 | 3; question: Snippet; answer: Snippet } = $props();
</script>

<main>
  <div class="steps" aria-hidden="true">
    {#each [1, 2, 3] as n (n)}<span class:on={n <= step}></span>{/each}
  </div>
  <div class="layout">
    <div class="column">
      <p class="step">Step {step} of 3</p>
      {@render question()}
    </div>
    <div class="column" aria-live="polite">{@render answer()}</div>
  </div>
</main>

<style>
  main {
    width: 100%;
    max-width: var(--page-max);
    margin: 0 auto;
    padding: 14px var(--gutter) 32px;
  }
  .steps {
    display: flex;
    gap: 6px;
  }
  .steps span {
    flex: 1;
    height: 6px;
    border-radius: 3px;
    background: var(--line);
  }
  .steps .on {
    background: var(--accent);
  }
  .layout,
  .column {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .layout {
    padding-top: 22px;
  }
  .step {
    margin: 0 0 -10px;
    font-size: 15px;
    color: var(--muted);
  }
  .column :global(h1) {
    font-size: 28px;
  }
  .column :global(.lead) {
    margin: 0;
    color: var(--muted);
  }
  @media (min-width: 900px) {
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 72px;
      padding-top: 48px;
      align-items: start;
    }
    .column :global(h1) {
      font-size: 40px;
    }
    .column :global(.lead) {
      font-size: 19px;
    }
  }
</style>
