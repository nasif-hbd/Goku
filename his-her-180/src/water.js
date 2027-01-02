// The page about water: what somebody drank today, when they are reminded to, and how large their glass is.

import { BANGLADESH_MS, DAYS, dateOf, today } from './calendar.js';
import { dateLine } from './course.js';
import { waterPart } from './daily-parts.js';
import { dailyOf } from './daily.js';
import { change, drawers } from './drawers.js';
import { html } from './html.js';
import { lookName, reply } from './http.js';
import { icon } from './icons.js';
import { LIMITS, PLAN } from './plan.js';
import { knownKey, lastTick, timesOf } from './reminders.js';

const TICKING = 20 * 60_000; // Cloudflare can be a few minutes late

const twice = (number) => String(number).padStart(2, '0');
/** 1290 as a field for a time has it, "21:30", and as people read it, without a zero before it. */
const clock = (minutes) => `${twice(Math.floor(minutes / 60) % 24)}:${twice(minutes % 60)}`;
const read = (minutes) => clock(minutes).replace(/^0/, '');

const part = (name, inside) => html`<div data-part="${name}">${inside}</div>`;

/** How often a person is reminded, and when that is. */
function timesPart(plan) {
  const times = timesOf(plan);
  return part('times', html`<p class="often"><b>${times.length === 1 ? 'Once' : `${times.length} times`} a day</b>, ${
    times.length === 1 ? `at ${read(plan.first)}` : `from ${read(plan.first)} to ${read(times.at(-1))}`}</p>${times.length > 1 && html`
<ol class="times">${times.map((time) => html`<li>${read(time)}</li> `)}</ol>`}`);
}

const number = (name, label, value) => html`<div><label for="${name}">${label}</label>
<input id="${name}" name="${name}" type="number" inputmode="numeric" min="${LIMITS[name][0]}" max="${LIMITS[name][1]}" step="1" value="${value}" required></div>`;
const time = (name, label, minutes) => html`<div><label for="${name}">${label}</label>
<input id="${name}" name="${name}" type="time" value="${clock(minutes)}" required></div>`;

/** What makes the site's clock tick, for whoever put the site online. */
const steps = (origin) => html`<details class="how"><summary>How to make it tick</summary>
<p>This is for whoever put the site online. It takes a few minutes, once.</p>
<ol class="points">
<li>In the Cloudflare dashboard, open <b>Workers &amp; Pages</b> and create a new <b>Worker</b>. The one that says Hello World is right. Deploy it.</li>
<li>Choose <b>Edit code</b>, replace everything there with these lines, and deploy it again.
<pre translate="no" tabindex="0"><code>export default {
  async scheduled() {
    await fetch('${origin}/clock');
  },
};</code></pre></li>
<li>In that Worker’s <b>Settings</b>, under <b>Trigger Events</b> or <b>Triggers</b>, add a <b>Cron Trigger</b> with this schedule: <code class="word" translate="no">*/5 * * * *</code></li>
</ol>
<p>It can take a quarter of an hour until it ticks for the first time. Any other service that opens <span class="word" translate="no">${origin}/clock</span> every five minutes does the same.</p></details>`;

/** Whether reminders can come at all. They can’t while nothing tells the site what time it is. */
function clockLine({ now, origin }, ticked) {
  if (ticked && now - ticked < TICKING) return html`<p class="small ticks" data-browser>The site’s clock is ticking, so they come on time.</p>`;
  const since = ticked && new Date(ticked + BANGLADESH_MS).toISOString().slice(11, 16).replace(/^0/, '');
  return html`<div class="stands" data-browser><p><b>${ticked ? `The site’s clock hasn’t ticked since ${since} on ${dateOf(today(ticked)).long}.` : 'Nothing makes the site’s clock tick yet.'}</b> Until something does, you can turn reminders on, but none will come at its time.</p>
${steps(origin)}</div>`;
}

function reminders(context, plan, key, ticked) {
  return html`${timesPart(plan)}
<div class="buttons"><button type="button" class="button" data-do="remind" data-key="${key}" aria-pressed="false"${!key && html` disabled`}>${icon('bell')}<span>Turn on for this device</span></button></div>
<p class="status" role="status"></p>
<p class="small" data-when="home" hidden>On an iPhone or iPad, reminders only work from the Home Screen. Tap <b>Share</b>, then <b>Add to Home Screen</b>. Open the site from there, log in, and come back to this page.</p>
<p class="small" data-when="blocked" hidden>This browser blocks notifications from this site. Allow them in the browser’s settings for the site, then load this page again.</p>
<p class="small" data-when="app" hidden>Your device shows no notifications from Holy Glow Up. Tap the button, and allow them in the settings that open.</p>
<p class="small" data-when="never" hidden>This browser can’t show reminders. Try another one, such as Chrome, Edge, Firefox or Samsung Internet.</p>
<p class="small">Each phone and computer is turned on by itself. A reminder only says that it’s time to drink, and nothing about you.</p>
${clockLine(context, ticked)}
<details class="adding"><summary><span>Change the times</span></summary>
<form data-daily="times"><div class="fields">
${time('first', 'First', plan.first)}
${time('last', 'Last', plan.last)}
${number('times', 'How many a day', plan.times)}</div>
<p class="small">They follow the time in Bangladesh, spread evenly. If the last is earlier than the first, they go on after midnight.</p>
<p class="status" role="alert"></p>
<button class="button">Save</button></form></details>`;
}

const amounts = (plan) => html`<p>The goal is a number to aim at, not a rule. Thirst counts more.</p>
<form data-daily="amounts"><div class="fields">
${number('glass', 'Your glass, in ml', plan.glass)}
${number('goal', 'Your goal for a day, in ml', plan.goal)}</div>
<p class="status" role="alert"></p>
<button class="button">Save</button></form>`;

const another = html`<form data-daily="drink"><label for="ml">Another amount, in ml</label>
<div class="line"><input id="ml" name="ml" type="number" inputmode="numeric" min="1" max="1500" step="1" required> <button class="button quiet">Add</button></div>
<p class="status" role="alert"></p></form>`;

/** What somebody drank today, with every glass by itself. */
function drunk(context, mine, look) {
  const { reached, paused, dateOf: dated } = context.course;
  if (paused) return html`<p>Your plan is paused, so there’s nothing to write down. <a href="/plan">Start and pause</a></p>`;
  if (reached < 1) return html`<p>From Day 1 on, ${dated(1).long}, you can write down here what you drink.</p>`;
  if (reached > DAYS) return html`<p>The 180 days are over, so there’s nothing to write down here any more. What you drank is in your copy.</p>`;
  return html`${waterPart({ ...mine, large: true }, look)}
${!mine.locked.water && another}`;
}

export async function waterPage(look, context) {
  const { env, course } = context;
  const [mine, key, ticked] = await Promise.all([dailyOf(context, course.current ?? 0), knownKey(env), lastTick(env)]);
  return look.roomPage(context, {
    title: 'Water',
    line: dateLine(course, 'A glass at a time'),
    at: '/water',
    look: 'water',
    sections: [
      { kicker: 'So far', title: 'Today', body: drunk(context, mine, look.name) },
      { kicker: 'On this device', title: 'Reminders', id: 'reminders', body: reminders(context, mine.plan, key, ticked), side: true },
      { kicker: 'For your days', title: 'Your glass and your goal', body: amounts(mine.plan), side: true },
    ],
  });
}

const isWithin = (value, [from, to]) => Number.isInteger(value) && value >= from && value <= to;
/** What belongs together is changed together. */
const GROUPS = [['glass', 'goal'], ['first', 'last', 'times'], ['share'], ['together'], ['cycle']];

async function plan(context) {
  const { request, env, body, me, course: { current } } = context;
  const names = GROUPS.find(([name]) => body?.[name] !== undefined);
  if (!names?.every((name) => (LIMITS[name] ? isWithin(body[name], LIMITS[name]) : typeof body[name] === 'boolean'))) return reply(400);
  const { status, value } = await change(env, me.who, 'plan', (before) => ({ ...before, ...Object.fromEntries(names.map((name) => [name, body[name]])) }));
  if (status !== 200) return reply(status);
  if (names[0] === 'first') return reply(200, { html: String(timesPart({ ...PLAN, ...value })) });
  if (names[0] === 'glass' && current !== null) {
    return reply(200, { html: String(waterPart({ ...await dailyOf(context, current), large: true }, lookName(request))) });
  }
  return reply(200);
}

/** Requests that need a login; handlers get it as `me`. */
export const members = { '/api/plan': plan };
