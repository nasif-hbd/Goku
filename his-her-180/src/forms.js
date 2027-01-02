// What people type in, choose and switch. Every look has the same, because public/account.js and public/record.js
// find their way through it.

import { lockedNote } from './blocks.js';
import { nameOf } from './document.js';
import { html } from './html.js';
import { icon } from './icons.js';
import { LONGEST_NOTE } from './records.js';

/** One password to type. It can be shown as plain text, so keyboards and spelling checks are kept off it. */
const passwordBox = (name, { label, isNew = false, id = name }) => html`<label for="${id}">${label}</label>
<input id="${id}" name="${name}" type="password" autocomplete="${isNew ? 'new' : 'current'}-password"${isNew && html` minlength="10"`} autocapitalize="none" autocorrect="off" spellcheck="false" required>`;

const needsScript = html`<noscript><p>This needs JavaScript. Turn it on for this site, then reload the page.</p></noscript>`;

/** How those in `missing` get to their first password. Only a site that commands put online has any, see docs/with-commands.md. */
export const firstPassword = (missing) => (missing.length === 2
  ? html`<p>Neither book has one yet. Each has its own set-up link. Open yours to choose a password.</p>`
  : html`<p>To choose one, open the set-up link you were sent.</p>`);

/**
 * The choice of one of the two books. It can't be chosen before it has a password, whose `salt` public/account.js needs.
 * Where somebody signs up, `may` says whether they still can.
 */
export const radioFor = (who, salt, id, may = true) => html`<input type="radio" name="who" value="${who}"${id && html` id="${id}"`} required${salt && may ? html` data-salt="${salt}"` : html` disabled`}>`;

/**
 * The login and signing up, side by side. `at` is the one that is open, and `to` where they lead to in the end. A site
 * that came without passwords has nothing to sign up with: there it's nothing.
 */
export const waysIn = ({ given }, at, to) => Boolean(given.his) && html`<nav class="ways-in" aria-label="Log in or sign up">${
  [['/login', 'Log in'], ['/signup', 'Sign up']].map(([path, label]) => html`<a href="${path}${to !== '/today' && `?to=${to}`}"${at === path && html` aria-current="page"`}>${label}</a>`)}</nav>
`;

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

/** Whether the other person sees how somebody is doing. `of` is whose it is. */
export const togetherSwitch = (of, on) => {
  const other = nameOf(of === 'his' ? 'her' : 'his');
  return html`<div class="switch">
<div><b id="with">Share your progress with ${other}</b>
<p id="withs">${other} sees which days you’ve coloured in, how many in a row, and what you drink today. Never your notes, mood, ticks, rituals or notebook.</p></div>
<button type="button" role="switch" data-act="together" aria-checked="${String(on)}" aria-labelledby="with" aria-describedby="withs"></button>
<p class="status" role="status"></p>
</div>`;
};

/** The form for signing up, around the choice of a book. */
const signupForm = (to, choice) => html`<form method="post" data-form="signup" data-to="${to}">
${choice}
<input class="hide" name="username" autocomplete="username" tabindex="-1" aria-hidden="true">
${passwordBox('password', { label: 'The password you were given' })}
${passwordBox('new', { label: 'Your own password, at least 10 characters', isNew: true })}
<label class="reveal"><input type="checkbox" data-act="reveal"> Show passwords</label>
<p class="status" role="alert"></p>
<button class="button">Make my account${icon('forward')}</button>
</form>
${needsScript}`;

/** What signing up says and asks. Each account is made once: `fresh` are the ones that somebody can still make. */
export const signup = (fresh, to, choice) => (fresh.length === 0
  ? html`<p>Both accounts are made. If one of them is yours, <a href="/login">log in</a>.</p>`
  : html`${signupForm(to, choice)}
${fresh.length === 1 && html`<p class="small">${nameOf(fresh[0] === 'his' ? 'her' : 'his')} has an account already. If it’s yours, <a href="/login">log in</a>.</p>`}
<p class="small">A few words in a row are easy to remember and hard to guess. Only you know the password you choose here.</p>
<p class="small">You two see each other’s coloured days and water. Each of you can turn that off in the settings.</p>`);

export const forgotten = html`<p class="small">Forgotten your password? Whoever put this site online can send you a link to choose a new one. Your days and notes stay.</p>`;

/**
 * Where a set-up link leads. The link's secret is after the #, which browsers don't send, so public/account.js reads
 * it and shows the part that fits.
 */
export const startForm = html`<p data-when="checking">Checking your link…</p>
<p data-when="none" hidden>Open the link you were sent. It ends in a long row of letters and numbers.</p>
<p data-when="gone" hidden>This link doesn’t work any more. A link works once, for 14 days, and only until a newer one is made. If you have a password, <a href="/login">log in</a>. If not, open the newest link you were sent, or ask for a new one.</p>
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

/** Right after the first login, for whoever still has the password that came with the site. `to` is where they wanted to go. */
export const ownForm = (who, to) => html`<form method="post" data-form="own" data-to="${to}">
<p>You’re in. The password you just typed was given to you, so somebody else knows it too. Choose one that only you know. Use at least 10 characters. A few words in a row are easy to remember and hard to guess.</p>
<input class="hide" name="username" autocomplete="username" value="${who}180" tabindex="-1" aria-hidden="true">
${passwordBox('new', { label: 'New password', isNew: true })}
<label class="reveal"><input type="checkbox" data-act="reveal"> Show password</label>
<p class="status" role="alert"></p>
<button class="button">Save password${icon('forward')}</button>
</form>
${needsScript}
<p class="small"><a href="${to}">Keep the one I have</a>. You can change it in the settings whenever you like.</p>`;

/** For whoever knows the password they have. `isGiven` is true as long as that is the one that came with the site. */
export const passwordForm = (who, salt, isGiven) => html`<form method="post" data-form="password" data-salt="${salt}">
${isGiven && html`<p data-given>You still have the password you were given, so whoever gave it to you knows it too.</p>
`}<input class="hide" name="username" autocomplete="username" value="${who}180" tabindex="-1" aria-hidden="true">
${passwordBox('password', { label: 'Current password' })}
${passwordBox('new', { label: 'New password, at least 10 characters', isNew: true })}
<label class="reveal"><input type="checkbox" data-act="reveal"> Show passwords</label>
<p class="status" role="alert"></p>
<button class="button">Change password</button>
</form>`;

/** Something that can't be undone, below what there is to choose about it: it asks for the password again. */
export const confirmForm = (name, { who, salt, button, fields }) => html`<form method="post" data-form="${name}" data-salt="${salt}">
${fields}
<input class="hide" name="username" autocomplete="username" value="${who}180" tabindex="-1" aria-hidden="true">
${passwordBox('password', { label: 'Your password', id: `${name}-password` })}
<label class="reveal"><input type="checkbox" data-act="reveal"> Show password</label>
<p class="status" role="alert"></p>
<button class="button">${button}</button>
</form>
${needsScript}`;

/** The box for the note of a day, below its label. `saved` is what is in it. Garden has a card for it. */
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
