// What a person can set, and what they can take along. The later looks have it as a list of plain sections; the first
// look has cards for the same, in src/pages/settings.js.

import { saltsOf } from './accounts.js';
import { COPY_PARTS } from './copy.js';
import { nameOf } from './document.js';
import { flowerSwitch, passwordForm, zipFor } from './forms.js';
import { html } from './html.js';
import { flowerIsOn } from './records.js';
import { lookChoices } from './switch.js';

/** `look` is the name of the look that shows it, and `what` is what it draws a person's days as. It still needs to know whether this device shows dark pages. */
export async function settingsFor({ env, zip, me: { who } }, look, what) {
  const [salts, isOn] = await Promise.all([saltsOf(env), flowerIsOn(env, who)]);
  const other = who === 'his' ? 'her' : 'his';
  return (dark) => html`${zip && !salts[other] && html`<section><h2>${nameOf(other)} has no password yet</h2>
${zipFor(zip, [other], html`<p>Its set-up link is in the zip that you put online. Choose the zip, copy the link and send it.</p>`)}</section>
`}<section><h2>What it looks like</h2>
<div class="look-open">${lookChoices(look, dark)}</div>
${flowerSwitch(isOn, what)}</section>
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
${passwordForm(who, salts[who])}</section>`;
}
