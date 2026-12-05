<script lang="ts">
  import { goto } from '$app/navigation';
  import { account, passwordResetAvailable, requestPasswordReset, signIn, signOut, signUp } from '#lib/account.svelte.ts';
  import PasswordInput from '#lib/components/PasswordInput.svelte';
  import { reminderState, turnOffReminders, turnOnReminders, type ReminderState } from '#lib/push.ts';

  // Phone reminders: checked once signed in. Off until the person turns them on.
  let reminders = $state<ReminderState | null>(null);
  let reminderBusy = $state(false);
  let reminderError = $state<string | null>(null);
  $effect(() => {
    if (account.user) reminderState().then((s) => (reminders = s)).catch(() => (reminders = 'unsupported'));
  });
  async function toggleReminders() {
    reminderBusy = true;
    reminderError = null;
    try {
      reminders = reminders === 'on' ? await turnOffReminders() : await turnOnReminders();
    } catch (e) {
      reminderError = (e as Error).message;
    }
    reminderBusy = false;
  }
  const REMINDER_TEXT: Record<ReminderState, string> = {
    on: "On for this device. You'll get a notification on the day a planting job starts.",
    off: 'Off. Turn on to get a notification on the day a planting job starts, like starting seeds indoors.',
    blocked: 'Notifications are blocked for this site. Allow them in your browser settings, then come back.',
    'install-first': 'On iPhone and iPad, first add this app to your Home Screen (Share, then Add to Home Screen), then open it from there.',
    unsupported: "This browser can't show reminders. Try Chrome, Edge, Firefox or Safari.",
    'not-set-up': 'Reminders are not set up on this server yet.'
  };

  let mode = $state<'sign-in' | 'sign-up' | 'forgot'>('sign-in');
  // "Forgot password?" shows only when the server can send email.
  let canReset = $state(false);
  let resetSent = $state(false);
  $effect(() => {
    passwordResetAvailable().then((ok) => (canReset = ok));
  });
  function switchTo(next: typeof mode) {
    mode = next;
    error = null;
    resetSent = false;
  }
  let email = $state('');
  let password = $state('');
  let name = $state('');
  let error = $state<string | null>(null);
  let busy = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    error = null;
    if (mode === 'forgot') {
      if (!email.includes('@')) {
        error = 'Enter the email you signed up with.';
        return;
      }
      busy = true;
      error = await requestPasswordReset(email.trim());
      busy = false;
      resetSent = !error;
      return;
    }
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
      <h1>{account.user ? 'Your account' : mode === 'sign-in' ? 'Sign in' : mode === 'forgot' ? 'Reset your password' : 'Create an account'}</h1>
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

        <div class="reminders">
          <h2>Phone reminders</h2>
          {#if reminders === null}
            <p class="muted">Checking…</p>
          {:else}
            <p class="muted">{REMINDER_TEXT[reminders]}</p>
            {#if reminders === 'on' || reminders === 'off'}
              <button type="button" class={reminders === 'on' ? 'btn-outline' : 'btn-primary'} disabled={reminderBusy} onclick={toggleReminders}>
                {reminderBusy ? 'One moment…' : reminders === 'on' ? 'Turn off reminders' : 'Turn on reminders'}
              </button>
            {/if}
            {#if reminderError}<p class="error" role="alert">{reminderError}</p>{/if}
          {/if}
        </div>
      {:else}
        {#if resetSent}
          <p role="status">If that email has an account, a reset link is on its way. It works for 1 hour. Check your spam folder too.</p>
        {:else}
          <form onsubmit={submit} novalidate>
            {#if mode === 'forgot'}
              <p class="muted">Enter your email and we'll send you a link to choose a new password.</p>
            {/if}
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
            {#if mode !== 'forgot'}
              <div class="row">
                <label for="password">Password <span class="muted">(8 or more characters)</span></label>
                <PasswordInput id="password" autocomplete={mode === 'sign-in' ? 'current-password' : 'new-password'} bind:value={password} />
              </div>
            {/if}
            {#if error}<p class="error" role="alert">{error}</p>{/if}
            <button type="submit" class="btn-primary" disabled={busy}>
              {busy ? 'One moment…' : mode === 'sign-in' ? 'Sign in' : mode === 'forgot' ? 'Email me a link' : 'Create account'}
            </button>
          </form>
        {/if}
        <p class="switch">
          {#if mode === 'sign-in'}
            {#if canReset}<button type="button" class="link" onclick={() => switchTo('forgot')}>Forgot password?</button><br />{/if}
            New here? <button type="button" class="link" onclick={() => switchTo('sign-up')}>Create an account</button>
          {:else}
            {mode === 'forgot' ? 'Remembered it?' : 'Have an account?'} <button type="button" class="link" onclick={() => switchTo('sign-in')}>Sign in</button>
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
    line-height: 2;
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
  .reminders {
    margin-top: 28px;
    padding-top: 20px;
    border-top: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .reminders h2 {
    margin: 0;
    font-size: 20px;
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
