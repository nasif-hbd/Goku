import { saltOf } from '../accounts.js';
import { html } from '../html.js';
import { flowerIsOn } from '../records.js';
import { COPY_PARTS } from './copy.js';
import { flowerSwitch, foot, page, theFlower, top, toToday } from './layout.js';
import { passwordBox } from './login.js';

export async function settingsPage({ env, me }) {
  const [salt, isOn] = await Promise.all([saltOf(env, me.who), flowerIsOn(env, me.who)]);
  return page({
    title: 'Settings',
    who: me.who,
    passwords: true,
    body: html`${top({ who: me.who, kicker: `${me.who}180`, title: ['Your', 'settings.'], look: 'one' })}
<main class="wrap reading">
<section class="card">${flowerSwitch(isOn)}</section>
<section class="card" id="copy"><h2>Save a copy</h2>
<p>One file with your coloured days, your ticks and everything you’ve written. Anyone who has the file can read it, so keep it somewhere private.</p>
<div class="buttons"><button type="button" class="button" data-act="copy" data-parts="${COPY_PARTS}">Save a copy</button></div>
<p class="status" role="status"></p></section>
<section class="card"><h2>Change your password</h2>
<form method="post" data-form="password" data-salt="${salt}">
<input class="hide" name="username" autocomplete="username" value="${me.who}180" tabindex="-1" aria-hidden="true">
${passwordBox('password', { label: 'Current password' })}
${passwordBox('new', { label: 'New password, at least 10 characters', isNew: true })}
<label class="reveal"><input type="checkbox" data-act="reveal"> Show passwords</label>
<p class="status" role="alert"></p>
<button class="button quiet">Change password</button>
</form></section>
<section class="card"><h2>Log out</h2>
<p>This device stays logged in for a year. Log out if you lend it or give it away.</p>
<div class="buttons"><button type="button" class="button quiet" data-act="logout">Log out</button>
<button type="button" class="button quiet" data-act="logout-others">Log out everywhere else</button></div>
<p class="status" role="status"></p></section>
</main>
${foot(theFlower, toToday)}`,
  });
}
