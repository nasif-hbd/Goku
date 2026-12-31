// What people type in, choose and switch. Every look has the same, because public/account.js and public/record.js
// find their way through it.

import { lockedNote } from './blocks.js';
import { wordmark } from './document.js';
import { html } from './html.js';
import { icon } from './icons.js';
import { LONGEST_NOTE } from './records.js';

/** One password to type. It can be shown as plain text, so keyboards and spelling checks are kept off it. */
export const passwordBox = (id, { label, isNew = false }) => html`<label for="${id}">${label}</label>
<input id="${id}" name="${id}" type="password" autocomplete="${isNew ? 'new' : 'current'}-password"${isNew && html` minlength="10"`} autocapitalize="none" autocorrect="off" spellcheck="false" required>`;

export const needsScript = html`<noscript><p>This needs JavaScript. Turn it on for this site, then reload the page.</p></noscript>`;

/**
 * Finds set-up links in the zip that the site was uploaded as, for those who have no password yet. public/account.js
 * does it, and shows the ones that still work in place of `why`, a line about them. See scripts/upload.mjs for where
 * they are in there.
 */
export const zipFor = (zip, missing, why) => html`<div data-zip>
<div class="ask">${why}<label class="button file">${icon('folder')}Choose the zip<input type="file" accept=".zip,.txt,application/zip,application/x-zip-compressed"></label>
<p class="hint">It’s the file you put online in Cloudflare, <span class="word" translate="no">${zip}</span>. This page only looks for the <span class="word">set-up links</span> in it.</p></div>
<div class="found" tabindex="-1" hidden><p></p>
<ul>${missing.map((who) => html`
<li data-link="${who}" hidden>${wordmark(who)}<div class="buttons"><button type="button" class="button quiet" data-act="copy-link">${icon('link')}<span>Copy the link</span></button>
<a class="button">Choose a password</a></div>
<input type="text" readonly hidden aria-label="Set-up link for ${who}180"></li>`)}
</ul></div>
<p class="status" role="status"></p>
${needsScript}
</div>`;

/** How those in `missing` get to their first password. `zip` is the name of the file the site was uploaded as, if the set-up links came in it. */
export function firstPassword(zip, missing) {
  if (missing.length === 2) {
    return zip ? zipFor(zip, missing, html`<p>Neither book has one yet. Choose the zip that you put online, and this page finds a link for each of you in it.</p>`)
      : html`<p>Neither book has one yet. Each has its own set-up link. Open yours to choose a password.</p>`;
  }
  return zip ? zipFor(zip, missing, html`<p>To choose one, open the set-up link you were sent. It’s also in the zip that was put online.</p>`)
    : html`<p>To choose one, open the set-up link you were sent.</p>`;
}

/** The choice of one of the two books. It can't be chosen before it has a password, whose `salt` public/account.js needs. */
export const radioFor = (who, salt, id) => html`<input type="radio" name="who" value="${who}"${id && html` id="${id}"`} required${salt ? html` data-salt="${salt}"` : html` disabled`}>`;

/** The login form, around the choice of a book. `to` is the page it leads to. */
export const loginForm = (to, choice) => html`<form method="post" data-form="login" data-to="${to}">
${choice}
<input class="hide" name="username" autocomplete="username" tabindex="-1" aria-hidden="true">
${passwordBox('password', { label: 'Password' })}
<label class="reveal"><input type="checkbox" data-act="reveal"> Show password</label>
<p class="status" role="alert"></p>
<button class="button">Log in${icon('forward')}</button>
</form>
${needsScript}`;

export const forgotten = html`<p class="small">Forgotten your password? A new set-up link lets you choose another. The one you had stops working then, and your days and notes stay.</p>`;

/**
 * Where a set-up link leads. The link's secret is after the #, which browsers don't send, so public/account.js reads
 * it and shows the part that fits.
 */
export const startForm = html`<p data-when="checking">Checking your link…</p>
<p data-when="none" hidden>Open the set-up link you were sent. It ends in a long row of letters and numbers.</p>
<p data-when="gone" hidden>This link doesn’t work any more. A link works once, for 14 days, and only until a newer one is made. If you’ve chosen a password, <a href="/login">log in</a>. If not, open the newest link you were sent, or ask for a new one.</p>
<p data-when="failed" hidden>Your link couldn’t be checked. See if you’re online, then reload this page.</p>
<form method="post" data-form="start" data-when="ready" hidden>
<p>This is for <b translate="no" data-name></b>. Use at least 10 characters. A few words in a row are easy to remember and hard to guess.</p>
<input class="hide" name="username" autocomplete="username" tabindex="-1" aria-hidden="true">
${passwordBox('new', { label: 'New password', isNew: true })}
<label class="reveal"><input type="checkbox" data-act="reveal"> Show password</label>
<p class="status" role="alert"></p>
<button class="button">Save password${icon('forward')}</button>
</form>
${needsScript}`;

/** For whoever knows the password they have. */
export const passwordForm = (who, salt) => html`<form method="post" data-form="password" data-salt="${salt}">
<input class="hide" name="username" autocomplete="username" value="${who}180" tabindex="-1" aria-hidden="true">
${passwordBox('password', { label: 'Current password' })}
${passwordBox('new', { label: 'New password, at least 10 characters', isNew: true })}
<label class="reveal"><input type="checkbox" data-act="reveal"> Show passwords</label>
<p class="status" role="alert"></p>
<button class="button">Change password</button>
</form>`;

/** The box for the note of a day, below its label. `saved` is what is in it. The first look has a card for it. */
export const noteBox = (day, { text, rev, locked }) => html`${locked ? lockedNote : html`<textarea id="note" aria-describedby="hint" autocomplete="off" maxlength="${LONGEST_NOTE}" data-note="day-${day}" data-rev="${rev}">
${text}</textarea>`}
<p class="hint" id="hint">Only shown to you</p>${!locked && html`
<p class="status" role="status"></p>`}`;

/** A person's switch for showing their days to everyone. `what` is what a look draws them as. */
export const flowerSwitch = (on, what = 'flower') => html`<div class="switch">
<div><b id="show">Show your ${what} on the open page</b>
<p id="shows">Anyone who opens the site can then see which days you’ve coloured in, and nothing else.</p></div>
<button type="button" role="switch" data-act="flower" aria-checked="${String(on)}" aria-labelledby="show" aria-describedby="shows"></button>
<p class="status" role="status"></p>
</div>`;
