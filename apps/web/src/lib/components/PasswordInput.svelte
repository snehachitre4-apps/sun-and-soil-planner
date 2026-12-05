<script lang="ts">
  /** A password box with an eye button, so a mistyped password can be checked before sending. */
  let {
    value = $bindable(''),
    autocomplete = 'current-password',
    id
  }: { value?: string; autocomplete?: 'current-password' | 'new-password'; id?: string } = $props();
  let shown = $state(false);
</script>

<span class="wrap">
  <input {id} type={shown ? 'text' : 'password'} {autocomplete} minlength="8" required spellcheck="false" autocapitalize="off" bind:value />
  <button
    type="button"
    class="eye"
    aria-label={shown ? 'Hide password' : 'Show password'}
    aria-pressed={shown}
    onclick={() => (shown = !shown)}
  >
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {#if shown}<path d="M3 3l18 18" />{/if}
    </svg>
  </button>
</span>

<style>
  .wrap {
    position: relative;
    display: flex;
  }
  input {
    flex: 1;
    min-width: 0;
    min-height: var(--tap);
    font: inherit;
    font-weight: 400;
    padding: 0 52px 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
  }
  .eye {
    position: absolute;
    right: 0;
    top: 0;
    bottom: 0;
    width: var(--tap);
    display: grid;
    place-items: center;
    background: none;
    border: 0;
    color: var(--muted);
    cursor: pointer;
    border-radius: var(--radius);
  }
  .eye:hover,
  .eye[aria-pressed='true'] {
    color: var(--text);
  }
</style>
