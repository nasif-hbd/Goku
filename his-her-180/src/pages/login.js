import { garden, plant } from '../flower.js';
import { html } from '../html.js';
import { nameOf, page, wordmark } from './layout.js';

/** One password to type. It can be shown as plain text, so keyboards and spelling checks are kept off it. */
export const passwordBox = (id, { label, isNew = false }) => html`<label for="${id}">${label}</label>
<input id="${id}" name="${id}" type="password" autocomplete="${isNew ? 'new' : 'current'}-password"${isNew && html` minlength="10"`} autocapitalize="none" autocorrect="off" spellcheck="false" required>`;

export const needsScript = html`<noscript><p>This needs JavaScript. Turn it on for this site, then reload the page.</p></noscript>`;

export async function loginPage({ env }, to) {
  const { results } = await env.DB.prepare('SELECT who, salt FROM accounts').all();
  const salts = Object.fromEntries(results.map(({ who, salt }) => [who, salt]));
  const missing = ['his', 'her'].filter((who) => !salts[who]);
  const nobody = missing.length === 2;
  const choice = (who) => html`<label class="pick ${who}"><input type="radio" name="who" value="${who}" required${
    salts[who] ? html` data-salt="${salts[who]}"` : html` disabled`}><span>${plant(who)}<i>${wordmark(who)}</i></span></label>`;

  return page({
    title: 'Log in',
    look: 'dark door',
    passwords: !nobody,
    body: html`<main class="wrap">
<p class="brand" translate="no"><a href="/">his &amp; her <b>180</b></a></p>
<h1>Log in</h1>
${nobody ? html`<p>Neither book is set up yet. Each has its own set-up link, which has to be opened first.</p>
${garden}`
    : html`<form method="post" data-form="login" data-to="${to}">
<fieldset><legend>Whose book?</legend>${choice('his')}${choice('her')}</fieldset>
${missing.map((who) => html`<p>${nameOf(who)} isn’t set up yet. Its set-up link has to be opened first.</p>`)}
<input class="hide" name="username" autocomplete="username" tabindex="-1" aria-hidden="true">
${passwordBox('password', { label: 'Password' })}
<label class="reveal"><input type="checkbox" data-act="reveal"> Show password</label>
<p class="status" role="alert"></p>
<button class="button">Log in</button>
</form>
${needsScript}
<p class="small">Forgotten your password? A new set-up link lets you choose another. The one you had stops working then, and your days and notes stay.</p>`}
</main>`,
  });
}
