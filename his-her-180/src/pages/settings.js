import { saltsOf } from '../accounts.js';
import { COPY_PARTS } from '../copy.js';
import { nameOf } from '../document.js';
import { flowerSwitch, passwordForm, zipFor } from '../forms.js';
import { html } from '../html.js';
import { icon } from '../icons.js';
import { flowerIsOn } from '../records.js';
import { head, inside } from './layout.js';

export async function settingsPage(context) {
  const { env, zip, me: { who } } = context;
  const [salts, isOn] = await Promise.all([saltsOf(env), flowerIsOn(env, who)]);
  const other = who === 'his' ? 'her' : 'his';
  return inside(context, {
    title: 'Settings',
    at: '/settings',
    look: 'settings',
    passwords: true,
    body: (dark) => html`${head({
      kicker: html`Everything about ${nameOf(who)}`,
      title: html`<h1>Make yourself at home.</h1>`,
      under: 'What the open page shows, how this device looks, and what you take with you.',
    })}
<div class="columns even"><div>
${zip && !salts[other] && html`<section class="card"><p class="caps">The other book</p>
<h2>${nameOf(other)} has no password yet</h2>
${zipFor(zip, [other], html`<p>Its set-up link is in the zip that you put online. Choose the zip, copy the link and send it.</p>`)}</section>
`}<section class="card"><p class="caps">Your site</p>
<h2>What it looks like</h2>
${flowerSwitch(isOn)}
<div class="switch"><div><b id="dark">Dark colours</b>
<p id="darkens">Easier on the eyes at night. This device remembers it.</p></div>
<button type="button" role="switch" data-look aria-checked="${String(dark)}" aria-labelledby="dark" aria-describedby="darkens"></button></div>
<div class="switch"><div><b>This is the Garden look</b>
<p>The Dahlia look has the same pages and records, drawn as one big flower. This device remembers which one you choose.</p></div>
<button type="button" class="button quiet" data-style="dahlia">Dahlia look</button></div></section>
<section class="card" id="copy"><p class="caps">Your records</p>
<h2>Save a copy</h2>
<p>One file with your coloured days, your ticks and everything you’ve written. Anyone who has the file can read it, so keep it somewhere private.</p>
<div class="buttons"><button type="button" class="button quiet" data-act="copy" data-parts="${COPY_PARTS}">${icon('file')}Save a copy</button></div>
<p class="status" role="status"></p></section>
</div><div>
<section class="card"><p class="caps">Your account</p>
<div class="badge"><span class="me" translate="no" aria-hidden="true">${who}</span><h2>Log out</h2>${icon('shield')}</div>
<p>This device stays logged in for a year. Log out if you lend it or give it away.</p>
<div class="buttons"><button type="button" class="button quiet" data-act="logout">${icon('leave')}Log out</button>
<button type="button" class="button quiet" data-act="logout-others">Log out everywhere else</button></div>
<p class="status" role="status"></p></section>
<section class="card"><p class="caps">Your password</p>
<h2>Change your password</h2>
${passwordForm(who, salts[who])}</section>
</div></div>`,
  });
}
