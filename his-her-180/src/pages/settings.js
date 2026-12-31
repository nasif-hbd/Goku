import { saltsOf } from '../accounts.js';
import { COPY_PARTS } from '../copy.js';
import { nameOf } from '../document.js';
import { flowerSwitch, passwordForm } from '../forms.js';
import { html } from '../html.js';
import { icon } from '../icons.js';
import { flowerIsOn } from '../records.js';
import { lookChoices } from '../switch.js';
import { head, inside } from './layout.js';

export async function settingsPage(context) {
  const { env, given, me: { who } } = context;
  const [salts, isOn] = await Promise.all([saltsOf(env), flowerIsOn(env, who)]);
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
<section class="card"><p class="caps">Your site</p>
<h2>What it looks like</h2>
<div class="look-open">${lookChoices('garden', dark)}</div>
${flowerSwitch(isOn)}</section>
<section class="card"><p class="caps">Ten times a day, or as often as you like</p>
<h2>Water reminders</h2>
<p>A short message when it’s time to drink, on the phones and computers you choose.</p>
<div class="buttons"><a class="button quiet" href="/water#reminders">${icon('bell')}Set up reminders</a></div></section>
<section class="card" id="copy"><p class="caps">Your records</p>
<h2>Save a copy</h2>
<p>One file with your coloured days, your ticks and everything you’ve written. Anyone who has the file can read it, so keep it somewhere private.</p>
<div class="buttons"><button type="button" class="button quiet" data-act="copy" data-parts="${COPY_PARTS}">${icon('file')}Save a copy</button></div>
<p class="status" role="status"></p></section>
</div><div>
<section class="card" id="your-password"><p class="caps">Only you know it</p>
<h2>Your password</h2>
${passwordForm(who, salts[who], salts[who] === given[who])}</section>
<section class="card"><p class="caps">Your account</p>
<div class="badge"><span class="me" translate="no" aria-hidden="true">${who}</span><h2>Log out</h2>${icon('shield')}</div>
<p>This device stays logged in for a year. Log out if you lend it or give it away.</p>
<div class="buttons"><button type="button" class="button quiet" data-act="logout">${icon('leave')}Log out</button>
<button type="button" class="button quiet" data-act="logout-others">Log out everywhere else</button></div>
<p class="status" role="status"></p></section>
</div></div>`,
  });
}
