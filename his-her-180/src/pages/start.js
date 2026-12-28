// Where a set-up link leads. The link's secret is after the #, which browsers
// don't send, so public/account.js reads it and shows the part that fits.

import { garden } from '../flower.js';
import { html } from '../html.js';
import { page } from './layout.js';
import { needsScript, passwordBox } from './login.js';

export const startPage = () => page({
  title: 'Choose a password',
  look: 'dark door',
  passwords: true,
  body: html`<main class="wrap">
<p class="brand" translate="no">his &amp; her <b>180</b></p>
<h1>Choose <em>a password.</em></h1>
<p data-when="checking">Checking your link…</p>
<p data-when="none" hidden>Open the set-up link you were sent. It ends in a long row of letters and numbers.</p>
<p data-when="gone" hidden>This link doesn’t work any more. A link works once, for 14 days, and only until a newer one is made. If you’ve chosen a password, <a href="/login">log in</a>. If not, open the newest link you were sent, or ask for a new one.</p>
<p data-when="failed" hidden>Your link couldn’t be checked. See if you’re online, then reload this page.</p>
<form method="post" data-form="start" data-when="ready" hidden>
<p>This is for <b translate="no" data-name></b>. Use at least 10 characters. A few words in a row are easy to remember and hard to guess.</p>
<input class="hide" name="username" autocomplete="username" tabindex="-1" aria-hidden="true">
${passwordBox('new', { label: 'New password', isNew: true })}
<label class="reveal"><input type="checkbox" data-act="reveal"> Show password</label>
<p class="status" role="alert"></p>
<button class="button">Save password</button>
</form>
${needsScript}
${garden}</main>`,
});
