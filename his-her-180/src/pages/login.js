import { html } from '../html.js';
import { page, wordmark } from './layout.js';

export const needsScript = html`<noscript><p>This needs JavaScript. Turn it on for this site, then reload the page.</p></noscript>`;

export async function loginPage({ env }, to) {
  const { results } = await env.DB.prepare('SELECT who, salt FROM accounts').all();
  const salts = Object.fromEntries(results.map(({ who, salt }) => [who, salt]));
  const missing = ['his', 'her'].filter((who) => !salts[who]);
  const choice = (who) => html`<label class="pick ${who}"><input type="radio" name="who" value="${who}" required${
    salts[who] ? html` data-salt="${salts[who]}"` : html` disabled`}><span>${wordmark(who)}</span></label>`;

  return page({
    title: 'Log in',
    look: 'dark door',
    body: html`<main class="wrap">
<p class="brand"><a href="/">his &amp; her <b>180</b></a></p>
<h1>Log in</h1>
<form data-form="login" data-to="${to}">
<fieldset><legend>Whose book?</legend>${choice('his')}${choice('her')}</fieldset>
${missing.map((who) => html`<p>${who}180 isn’t set up yet. Its set-up link has to be opened first.</p>`)}
<input class="hide" name="username" autocomplete="username" tabindex="-1" aria-hidden="true">
<label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required>
<label class="reveal"><input type="checkbox" data-act="reveal"> Show password</label>
<p class="status" role="alert"></p>
<button class="button">Log in</button>
</form>
${needsScript}
<p class="small">Forgotten your password? A new set-up link lets you choose another. The one you had stops working then, and your days and notes stay.</p>
</main>`,
  });
}
