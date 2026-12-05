<script lang="ts">
  import type { Snippet } from 'svelte';
  import StepNav from '#lib/components/StepNav.svelte';

  /**
   * The frame every setup step shares: the step pills (tap one to go back), then the question and the answer.
   * Phones: one column. Computers (900 px and up): question on the left, answer on the right.
   */
  let { step, question, answer }: { step: 1 | 2 | 3; question: Snippet; answer: Snippet } = $props();
</script>

<main>
  <StepNav current={step} />
  <div class="layout">
    <div class="column">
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
  .layout,
  .column {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .layout {
    padding-top: 22px;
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
