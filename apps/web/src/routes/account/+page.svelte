<script lang="ts">
  import { goto } from '$app/navigation';
  import { account, signIn, signOut, signUp } from '#lib/account.svelte.ts';

  let mode = $state<'sign-in' | 'sign-up'>('sign-in');
  let email = $state('');
  let password = $state('');
  let name = $state('');
  let error = $state<string | null>(null);
  let busy = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    error = null;
    if (password.length < 8) {
      error = 'Use a password of at least 8 characters.';
      return;
    }
    busy = true;
    error = mode === 'sign-in' ? await signIn(email.trim(), password) : await signUp(email.trim(), password, name);
    busy = false;
    if (!error) goto('/plan');
  }
</script>

<svelte:head>
  <title>{account.user ? 'Your account' : 'Sign in'} · Sun & Soil Planner</title>
</svelte:head>

<main>
  <div class="layout">
    <section class="intro">
      <h1>{account.user ? 'Your account' : mode === 'sign-in' ? 'Sign in' : 'Create an account'}</h1>
      <p class="lead">
        You don't need an account to plan a bed. Sign in to keep your garden on every device you use.
      </p>
    </section>

    <section class="panel">
      {#if !account.checked}
        <p class="muted">Checking…</p>
      {:else if account.user}
        <div class="facts">
          <div class="item"><span class="label">Signed in as</span><span class="value">{account.user.email}</span></div>
          <div class="item">
            <span class="label">Your garden</span>
            <span class="value">{account.sync === 'failed' ? 'Not saved yet, will try again' : 'Saved to your account'}</span>
          </div>
        </div>
        <div class="actions">
          <a class="btn-primary" href="/plan">See your bed plan</a>
          <button type="button" class="btn-outline" onclick={signOut}>Sign out</button>
        </div>
        <p class="muted small">Signing out keeps your garden in this browser too.</p>
      {:else}
        <form onsubmit={submit} novalidate>
          {#if mode === 'sign-up'}
            <label class="row">
              <span>Your name <span class="muted">(optional)</span></span>
              <input type="text" autocomplete="name" maxlength="60" bind:value={name} />
            </label>
          {/if}
          <label class="row">
            <span>Email</span>
            <input type="email" autocomplete="email" required bind:value={email} />
          </label>
          <label class="row">
            <span>Password <span class="muted">(8 or more characters)</span></span>
            <input type="password" autocomplete={mode === 'sign-in' ? 'current-password' : 'new-password'} minlength="8" required bind:value={password} />
          </label>
          {#if error}<p class="error" role="alert">{error}</p>{/if}
          <button type="submit" class="btn-primary" disabled={busy}>
            {busy ? 'One moment…' : mode === 'sign-in' ? 'Sign in' : 'Create account'}
          </button>
        </form>
        <p class="switch">
          {#if mode === 'sign-in'}
            New here? <button type="button" class="link" onclick={() => ((mode = 'sign-up'), (error = null))}>Create an account</button>
          {:else}
            Have an account? <button type="button" class="link" onclick={() => ((mode = 'sign-in'), (error = null))}>Sign in</button>
          {/if}
        </p>
        <p class="muted small">Your garden on this device is kept and added to your account.</p>
      {/if}
    </section>
  </div>
</main>

<style>
  main {
    width: 100%;
    max-width: var(--page-max);
    margin: 0 auto;
    padding: 22px var(--gutter) 40px;
  }
  .layout {
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  h1 {
    font-size: 28px;
    margin: 0;
  }
  .lead {
    margin: 8px 0 0;
    color: var(--muted);
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-weight: 600;
  }
  .row input {
    min-height: var(--tap);
    font: inherit;
    font-weight: 400;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
  }
  .actions {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 16px;
  }
  .actions > * {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    text-decoration: none;
  }
  .switch {
    margin: 16px 0 0;
  }
  .switch .link {
    background: none;
    border: 0;
    padding: 0;
    font: inherit;
    cursor: pointer;
  }
  .small {
    font-size: 14px;
  }
  @media (min-width: 900px) {
    main {
      padding-top: 48px;
    }
    h1 {
      font-size: 40px;
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 72px;
      align-items: start;
    }
    .lead {
      font-size: 19px;
    }
  }
</style>
