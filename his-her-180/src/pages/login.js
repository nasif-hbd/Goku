import { saltsOf } from '../accounts.js';
import { garden, plant } from '../flower.js';
import { html } from '../html.js';
import { icon } from '../icons.js';
import { nameOf, outside, wordmark } from './layout.js';

/** One password to type. It can be shown as plain text, so keyboards and spelling checks are kept off it. */
export const passwordBox = (id, { label, isNew = false }) => html`<label for="${id}">${label}</label>
<input id="${id}" name="${id}" type="password" autocomplete="${isNew ? 'new' : 'current'}-password"${isNew && html` minlength="10"`} autocapitalize="none" autocorrect="off" spellcheck="false" required>`;

export const needsScript = html`<noscript><p>This needs JavaScript. Turn it on for this site, then reload the page.</p></noscript>`;

/** The pages with a way in: what the site is on one side, and what to type on the other. */
export const door = ({ title, body }) => outside({
  title,
  look: 'door',
  passwords: true,
  body: html`<div class="story"><p class="title">Two people, two books, <em>180 days.</em></p>
<p>Each book opens only with its own password.</p>
${garden}</div>
<div class="way-in">${body}</div>`,
});

/**
 * Finds set-up links in the zip that the site was uploaded as, for those who have no password yet. public/account.js
 * does it, and shows the ones that still work in place of `why`, a line about them. See scripts/upload.mjs for where
 * they are in there.
 */
export const zipFor = (missing, why) => html`<div data-zip>
<div class="ask">${why}<label class="button file">${icon('folder')}Choose the zip<input type="file" accept=".zip,.txt,application/zip,application/x-zip-compressed"></label>
<p class="hint">It’s the file you put online in Cloudflare, <span class="word" translate="no">his-her-180.zip</span>. This page only looks for the set-up links in it.</p></div>
<div class="found" tabindex="-1" hidden><p></p>
<ul>${missing.map((who) => html`
<li data-link="${who}" hidden>${wordmark(who)}<div class="buttons"><button type="button" class="button quiet" data-act="copy-link">${icon('link')}<span>Copy the link</span></button>
<a class="button">Choose a password</a></div>
<input type="text" readonly hidden aria-label="Set-up link for ${who}180"></li>`)}
</ul></div>
<p class="status" role="status"></p>
${needsScript}
</div>`;

/** `fromZip` is true for a site that was uploaded as a zip with the set-up links in it. */
export async function loginPage({ env, fromZip }, to) {
  const salts = await saltsOf(env);
  const missing = ['his', 'her'].filter((who) => !salts[who]);
  if (missing.length === 2) {
    return door({
      title: 'Choose your passwords',
      body: html`<h1>First, choose your passwords</h1>
${fromZip ? zipFor(missing, html`<p>Neither book has one yet. Choose the zip that you put online, and this page finds a link for each of you in it.</p>`)
    : html`<p>Neither book has one yet. Each has its own set-up link. Open yours to choose a password.</p>`}`,
    });
  }

  const choice = (who) => html`<label class="pick ${who}"><input type="radio" name="who" value="${who}" required${
    salts[who] ? html` data-salt="${salts[who]}"` : html` disabled`}><span>${plant(who, true)}<i>${wordmark(who)}</i></span></label>`;
  return door({
    title: 'Log in',
    body: html`<h1>Log in</h1>
<form method="post" data-form="login" data-to="${to}">
<fieldset><legend>Whose book?</legend>${choice('his')}${choice('her')}</fieldset>
<input class="hide" name="username" autocomplete="username" tabindex="-1" aria-hidden="true">
${passwordBox('password', { label: 'Password' })}
<label class="reveal"><input type="checkbox" data-act="reveal"> Show password</label>
<p class="status" role="alert"></p>
<button class="button">Log in${icon('forward')}</button>
</form>
${needsScript}
${missing.map((who) => html`<section class="other"><h2>${nameOf(who)} has no password yet</h2>
${fromZip ? zipFor([who], html`<p>To choose one, open the set-up link you were sent. It’s also in the zip that was put online.</p>`)
    : html`<p>To choose one, open the set-up link you were sent.</p>`}</section>`)}
<p class="small">Forgotten your password? A new set-up link lets you choose another. The one you had stops working then, and your days and notes stay.</p>`,
  });
}
