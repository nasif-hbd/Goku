// What a person can set, and what they can take along. The later looks have it as a list of plain sections; the first
// look has cards for the same, in src/pages/settings.js.

import { saltsOf } from './accounts.js';
import { COPY_PARTS } from './copy.js';
import { cycleSwitch } from './cycle.js';
import { drawers } from './drawers.js';
import { flowerSwitch, passwordForm, togetherSwitch } from './forms.js';
import { html } from './html.js';
import { placeOf } from './pace.js';
import { PLAN } from './plan.js';
import { flowerIsOn } from './records.js';
import { lookChoices } from './switch.js';

/** `look` is the name of the look that shows it, and `what` is what it draws a person's days as. It still needs to know whether this device shows dark pages. */
export async function settingsFor({ env, given, me: { who }, course, book }, look, what) {
  const [salts, isOn, [plan]] = await Promise.all([saltsOf(env), flowerIsOn(env, who), drawers(env, who, ['plan'])]);
  const { together: shares, cycle } = { ...PLAN, ...plan.value };
  return (dark) => html`<section><h2>What it looks like</h2>
<div class="look-open">${lookChoices(look, dark)}</div>
${flowerSwitch(isOn, what)}</section>
<section><h2>Your 180 days</h2>
<p>${placeOf(course)}</p>
<div class="buttons"><a class="button quiet" href="/plan">Start and pause</a>
<a class="button quiet" href="/reset">Reset</a></div></section>
<section><h2>Together</h2>
${togetherSwitch(who, shares)}
<div class="buttons"><a class="button quiet" href="/together">See both</a></div></section>
${book.cycle && html`<section><h2>Your cycle</h2>
${cycleSwitch(who, cycle)}
<div class="buttons"><a class="button quiet" href="/cycle">Open the tracker</a></div></section>
`}<section id="your-password"><h2>Your password</h2>
${passwordForm(who, salts[who], salts[who] === given[who])}</section>
<section><h2>Water reminders</h2>
<p>A short message when it’s time to drink, on the phones and computers you choose.</p>
<div class="buttons"><a class="button quiet" href="/water#reminders">Set up reminders</a></div></section>
<section data-browser><h2>The Android app</h2>
<p>For phones and tablets with Android 12 or newer. It has a window of its own, and reminds you to drink by itself.</p>
<div class="buttons"><a class="button quiet" href="/holy-glow-up.apk" download>Get the Android app</a></div></section>
<section id="copy"><h2>Save a copy</h2>
<p>One file with everything you’ve recorded and written. Anyone who has the file can read it, so keep it somewhere private.</p>
<div class="buttons"><button type="button" class="button quiet" data-act="copy" data-parts="${COPY_PARTS}">Save a copy</button></div>
<p class="status" role="status"></p></section>
<section><h2>Log out</h2>
<p>This device stays logged in for a year. Log out if you lend it or give it away.</p>
<div class="buttons"><button type="button" class="button quiet" data-act="logout">Log out</button>
<button type="button" class="button quiet" data-act="logout-others">Log out everywhere else</button></div>
<p class="status" role="status"></p></section>`;
}
