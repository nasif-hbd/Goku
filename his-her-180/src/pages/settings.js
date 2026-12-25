import { html } from '../html.js';
import { flowerIsOn } from '../records.js';
import { flowerSwitch, foot, page, theFlower, top, toToday } from './layout.js';

export async function settingsPage({ env, me }) {
  const salt = await env.DB.prepare('SELECT salt FROM accounts WHERE who = ?').bind(me.who).first('salt');
  return page({
    title: 'Settings',
    who: me.who,
    body: html`${top({ kicker: `${me.who}180`, title: ['Your', 'settings.'], look: 'one' })}
<main class="wrap reading">
<section class="card">${flowerSwitch(await flowerIsOn(env, me.who))}</section>
<section class="card"><h2>Change your password</h2>
<form data-form="password" data-salt="${salt}">
<input class="hide" name="username" autocomplete="username" value="${me.who}180" tabindex="-1" aria-hidden="true">
<label for="password">Current password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required>
<label for="new">New password, at least 10 characters</label>
<input id="new" name="new" type="password" autocomplete="new-password" minlength="10" required>
<label class="reveal"><input type="checkbox" data-act="reveal"> Show passwords</label>
<p class="status" role="alert"></p>
<button class="button">Change password</button>
</form></section>
<section class="card"><h2>Log out</h2>
<p>This phone stays logged in for a year. Log out if you lend it or give it away.</p>
<div class="buttons"><button type="button" class="button" data-act="logout">Log out</button>
<button type="button" class="button quiet" data-act="logout-others">Log out everywhere else</button></div>
<p class="status" role="status"></p></section>
</main>
${foot(theFlower, toToday)}`,
  });
}
