<script lang="ts">
  import { page } from '$app/state';
  import { resetPassword } from '#lib/account.svelte.ts';
  import PasswordInput from '#lib/components/PasswordInput.svelte';

  // The emailed link goes through the server, which sends the browser here with ?token=... or ?error=INVALID_TOKEN.
  const token = $derived(page.url.searchParams.get('token') ?? '');
  const linkBroken = $derived(!token || page.url.searchParams.has('error'));

  let password = $state('');
  let again = $state('');
  let error = $state<string | null>(null);
  let busy = $state(false);
  let done = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    error = null;
    if (password.length < 8) error = 'Use a password of at least 8 characters.';
    else if (password !== again) error = "The two passwords don't match.";
    if (error) return;
    busy = true;
    error = await resetPassword(token, password);
    busy = false;
    done = !error;
  }
</script>

<svelte:head>
  <title>Choose a new password · Sun & Soil Planner</title>
</svelte:head>

<main>
  <h1>Choose a new password</h1>
  <section class="panel">
    {#if done}
      <p role="status">Your password is changed. Other devices were signed out to keep your account safe.</p>
      <a class="btn-primary" href="/account">Sign in</a>
    {:else if linkBroken}
      <p>This reset link has expired or was already used. Links work for 1 hour.</p>
      <a class="btn-primary" href="/account">Ask for a new link</a>
    {:else}
      <form onsubmit={submit} novalidate>
        <div class="row">
          <label for="new-password">New password <span class="muted">(8 or more characters)</span></label>
          <PasswordInput id="new-password" autocomplete="new-password" bind:value={password} />
        </div>
        <div class="row">
          <label for="again">Type it again</label>
          <PasswordInput id="again" autocomplete="new-password" bind:value={again} />
        </div>
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        <button type="submit" class="btn-primary" disabled={busy}>{busy ? 'One moment…' : 'Save new password'}</button>
      </form>
    {/if}
  </section>
</main>

<style>
  main {
    width: 100%;
    max-width: 560px;
    margin: 0 auto;
    padding: 22px var(--gutter) 40px;
  }
  h1 {
    font-size: 28px;
    margin: 0 0 18px;
  }
  form,
  .panel {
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
  .panel > a {
    display: flex;
    align-items: center;
    justify-content: center;
    text-decoration: none;
  }
  @media (min-width: 900px) {
    main {
      padding-top: 48px;
    }
    h1 {
      font-size: 40px;
    }
  }
</style>
