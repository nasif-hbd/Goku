import { saltsOf } from '../accounts.js';
import { COPY_PARTS } from '../copy.js';
import { nameOf } from '../document.js';
import { flowerSwitch, passwordForm, zipFor } from '../forms.js';
import { html } from '../html.js';
import { flowerIsOn } from '../records.js';
import { inside, low } from './layout.js';

export async function settingsPage(context) {
  const { env, zip, me: { who } } = context;
  const [salts, isOn] = await Promise.all([saltsOf(env), flowerIsOn(env, who)]);
  const other = who === 'his' ? 'her' : 'his';
  return inside(context, {
    title: 'Settings',
    at: '/settings',
    look: 'settings',
    passwords: true,
    body: (dark) => html`${low(who, null, 'Settings', html`You’re logged in as ${nameOf(who)}`)}
<div class="rows">
${zip && !salts[other] && html`<section><h2>${nameOf(other)} has no password yet</h2>
${zipFor(zip, [other], html`<p>Its set-up link is in the zip that you put online. Choose the zip, copy the link and send it.</p>`)}</section>
`}<section><h2>What it looks like</h2>
<div class="switch"><div><b>This is the Dahlia look</b>
<p>The Garden look has the same pages and records. This device remembers which one you choose.</p></div>
<button type="button" class="button quiet" data-style="garden">Garden look</button></div>
<div class="switch"><div><b id="dark">Dark colours</b>
<p id="darkens">Easier on the eyes at night. This device remembers it.</p></div>
<button type="button" role="switch" data-look aria-checked="${String(dark)}" aria-labelledby="dark" aria-describedby="darkens"></button></div>
${flowerSwitch(isOn)}</section>
<section id="copy"><h2>Save a copy</h2>
<p>One file with your coloured days, your ticks and everything you’ve written. Anyone who has the file can read it, so keep it somewhere private.</p>
<div class="buttons"><button type="button" class="button quiet" data-act="copy" data-parts="${COPY_PARTS}">Save a copy</button></div>
<p class="status" role="status"></p></section>
<section><h2>Log out</h2>
<p>This device stays logged in for a year. Log out if you lend it or give it away.</p>
<div class="buttons"><button type="button" class="button quiet" data-act="logout">Log out</button>
<button type="button" class="button quiet" data-act="logout-others">Log out everywhere else</button></div>
<p class="status" role="status"></p></section>
<section><h2>Change your password</h2>
${passwordForm(who, salts[who])}</section></div>`,
  });
}
