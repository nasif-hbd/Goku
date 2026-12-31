// Where each person starts their 180 days and pauses them: the page /plan, what /today says while no day is open, and
// what is changed there. src/course.js counts the days.

import { DAYS, dateOf, dayOf, days, weekOf } from './calendar.js';
import { courseOf } from './course.js';
import { nameOf } from './document.js';
import { html, raw } from './html.js';
import { reply } from './http.js';
import { icon } from './icons.js';

const AHEAD = 90; // days that somebody can choose their Day 1 in advance
const LONGEST_PAUSE = 365;
const PAUSES = 200;

const isoOf = (real) => new Date(Date.UTC(2027, 0, real)).toISOString().slice(0, 10);

// What can be tapped. public/daily.js does it and then opens today's page.

const line = html`<p class="status" role="status"></p>`;
const startToday = html`<div class="buttons"><button type="button" class="button" data-do="start">Start today</button></div>
${line}`;
const goOn = html`<div class="buttons"><button type="button" class="button" data-do="go-on">Go on today</button></div>
${line}`;

/** A date to choose for Day 1. */
const dayForm = ({ real, start }, label) => html`<form data-daily="start"><label for="start">${label}</label>
<input id="start" name="start" type="date" min="${isoOf(real - DAYS + 1)}" max="${isoOf(real + AHEAD)}"${start !== null && html` value="${isoOf(start)}"`} required>
<p class="status" role="alert"></p>
<button class="button quiet">Set Day 1</button></form>`;

const another = (course) => html`<details class="adding"><summary><span>Choose another day</span></summary>
${dayForm(course, 'Which day is your Day 1?')}
<p class="small">It can be a day that has been. The book’s weeks begin on a Friday, so with a Friday the weekdays it names are yours too.</p></details>`;

const LENGTHS = [1, 2, 3, 4, 5, 6, 7, 10, 14, 21, 30];
/** Offers `length` first, also where that isn't one of the usual lengths, and 0 stands for a pause without an end. */
const pauseForm = (label, length) => html`<form data-daily="pause"><label for="pause">For how long?</label>
<select id="pause" name="days">${[...new Set([...LENGTHS, length || 1])].sort((a, b) => a - b).map((n) => html`<option value="${n}"${n === length && html` selected`}>${n} ${days(n)}</option>`)}<option value="0"${length === 0 && html` selected`}>Until I go on</option></select>
<p class="status" role="alert"></p>
<button class="button">${label}</button></form>`;

// While no day is open

/** "Your plan goes on by itself on Wednesday 13 January." */
const until = ({ to }) => (to === null ? 'Your plan goes on when you tell it to.' : `Your plan goes on by itself on ${dateOf(to).long}.`);
const STILL = 'Until then no day counts, no reminders come, and your days in a row stay as they are.';

/**
 * What today's page says before Day 1 and in a pause: { title, big, heading, says, act, day, before, over }. `big` are
 * two short pieces for large letters, and the second can be missing. `day` is the one that comes next. `over` stands over
 * the book's page for the time before Day 1. In the book that is a date, which only fits whoever starts on it.
 */
export function waiting({ course, book, me: { who } }) {
  const { start, reached, paused } = course;
  if (paused) {
    const { next } = paused;
    return {
      title: 'Paused', big: ['Paused'], heading: `Day ${next} waits for you.`, says: `${until(paused)} ${STILL}`,
      act: html`${goOn}
<p><a class="onward" href="/plan">Change the pause</a></p>`,
      day: next, before: false,
    };
  }
  if (start === null) {
    return {
      title: 'Before Day 1', over: 'Before Day 1', big: ['Ready', 'to start'], heading: 'Day 1 is the day you start.',
      says: html`From then on each day opens by itself. You and ${nameOf(who === 'his' ? 'her' : 'his')} can start on different days. Until then you can read any page, and nothing can be coloured in yet.`,
      act: html`${startToday}
${another(course)}`,
      day: 1, before: true,
    };
  }
  const left = 1 - reached;
  return {
    title: 'Before Day 1', over: start === 1 ? book.pages.before.kicker : 'Before Day 1', big: [`${left} ${days(left)}`, 'to go'], heading: `Day 1 opens here on ${course.dateOf(1).long}.`,
    says: 'Until then you can read any page. Nothing can be coloured in yet.',
    act: html`<p><a class="onward" href="/plan">Change the day</a></p>`,
    day: 1, before: true,
  };
}

/** From when a day can be coloured in that hasn't come yet: "from Wednesday 13 January". */
export const opens = (course, day) => (course.start === null ? 'once you’ve started' : `from ${course.dateOf(day).long}`);

/** The open page's words, for somebody who is logged in or for whoever comes along: two short pieces, and a line. */
export function standing(course) {
  if (!course) return ['180', 'days', 'Side by side, each at their own pace.'];
  const { start, reached, paused } = course;
  if (paused) return ['Day', paused.next, 'waits. Your plan is paused.'];
  if (start === null) return ['180', 'days', 'Day 1 is the day you start.'];
  if (reached < 1) return [`${1 - reached} ${days(1 - reached)}`, 'to go', `Day 1 is ${course.dateOf(1).long}.`];
  if (reached > DAYS) return ['Day', DAYS, `The last day was ${course.dateOf(DAYS).long}.`];
  return ['Day', reached, course.dateOf(reached).long];
}

// The page

function where({ start, reached, current, paused, coming, dateOf: dated }) {
  if (start === null) return html`<p><b>You haven’t started yet.</b> Day 1 is the day you start. From then on each day opens by itself.</p>
${startToday}`;
  if (paused) return html`<p class="stands-at"><b>Day ${paused.next} waits for you.</b></p>
<p>Paused since ${dateOf(paused.from).long}. ${until(paused)} ${STILL}</p>
${goOn}`;
  if (reached < 1) return html`<p class="stands-at"><b>${1 - reached} ${days(1 - reached)} to go</b></p>
<p>Day 1 is ${dated(1).long}.</p>`;
  if (current === null) return html`<p><b>The 180 days are over.</b> The last one was ${dated(DAYS).long}. Every day can still be read and coloured in.</p>`;
  return html`<p class="stands-at"><b>Day ${current} of ${DAYS}</b></p>
<p>Day 1 was ${dated(1).long}. If you don’t pause again, Day 180 is ${dated(DAYS).long}.</p>${coming && html`
<p><b>The pause begins on ${dateOf(coming.from).long}.</b> ${until(coming)}</p>
${goOn}`}`;
}

/** What to know before a pause: a day that has something in it still counts. */
const about = ({ current }, isUsed) => html`<p>For a trip, an illness or a week that’s too full. ${current === DAYS && isUsed ? 'Day 180 has something in it already, so there’s nothing left to pause.'
  : isUsed ? `Day ${current} has something in it already, so it still counts. The pause begins tomorrow, and Day ${current + 1} waits.`
    : `Nothing is recorded for Day ${current} yet, so the pause begins today, and Day ${current} waits.`}</p>
<p class="small">No reminders come in a pause, and your days in a row stay as they are.</p>`;

export async function planPage(look, context) {
  const { env, me: { who }, course } = context;
  const { start, reached, current, paused, coming, pauses } = course;
  const isUsed = current !== null && (await lastUsed(env, who)) >= current;
  const now = paused ?? coming;
  const left = now?.to ? now.to - Math.max(now.from, course.real) : 0;
  return look.roomPage(context, {
    title: 'Start and pause',
    line: course.dateOf(current ?? 1) && dateOf(course.real).long,
    at: '/plan',
    look: 'plan',
    sections: [
      { kicker: 'Your 180 days', title: 'Where you are', body: where(course) },
      ...(paused || coming ? [{ kicker: 'As it suits you', title: 'Change the pause', body: html`<p>${paused ? 'Counted from today.' : 'Counted from the day it begins.'}</p>
${pauseForm('Change it', left)}` }]
        : current !== null ? [{ kicker: 'Whenever you need to', title: 'Pause', body: html`${about(course, isUsed)}${!(isUsed && current === DAYS) && html`
${pauseForm('Pause', 3)}`}` }] : []),
      ...(reached <= DAYS ? [{ kicker: 'Day 1', title: start === null ? 'Another day' : 'Move Day 1', side: true, body: html`${dayForm(course, 'Which day is your Day 1?')}
<p class="small">${start === null ? 'It can be a day that has been, or one that is to come.' : `What you’ve recorded stays with its day, and all dates move along.${pauses.length > 0 ? ' The pauses you’ve had are forgotten then.' : ''}`}</p>
<p class="small">The book’s weeks begin on a Friday, so with a Friday the weekdays it names are yours too.</p>` }] : []),
    ],
  });
}

/** For the settings: where somebody is, in one line. */
export function placeOf(course) {
  const { start, reached, current, paused } = course;
  if (paused) return `Paused. Day ${paused.next} waits for you.`;
  if (start === null) return 'You haven’t started yet.';
  if (reached < 1) return `Day 1 is ${course.dateOf(1).long}.`;
  return current === null ? 'The 180 days are over.' : `Day ${current} of ${DAYS}. Day 1 was ${course.dateOf(1).long}.`;
}

// What is changed

/** The last day about which somebody has recorded anything, or 0. */
async function lastUsed(env, who) {
  const last = await env.DB.prepare(
    `SELECT MAX(day) AS day FROM (
       SELECT day FROM days WHERE who = ?1 AND done + skin + move + mind > 0
       UNION ALL SELECT CAST(SUBSTR(page, 5) AS INTEGER) FROM notes WHERE who = ?1 AND page GLOB 'day-*' AND sealed <> ''
       UNION ALL SELECT CAST(SUBSTR(name, 5) AS INTEGER) FROM drawers WHERE who = ?1 AND name GLOB 'day-*' AND sealed <> '')`)
    .bind(who).first('day');
  return last ?? 0;
}

const keep = (env, who, start, pauses) => env.DB.prepare(
  'INSERT INTO courses (who, start, pauses) VALUES (?1, ?2, ?3) ON CONFLICT (who) DO UPDATE SET start = excluded.start, pauses = excluded.pauses')
  .bind(who, start, JSON.stringify(pauses)).run();

async function begin({ env, now, me, course: { real } }, wanted) {
  const start = wanted === 'today' ? real : dayOf(wanted);
  if (start === null || start < real - DAYS + 1 || start > real + AHEAD) return reply(400);
  const used = await lastUsed(env, me.who);
  if (used > Math.max(0, courseOf({ start, pauses: [] }, now).reached)) return reply(409, { day: used });
  await keep(env, me.who, start, []);
  return reply(200);
}

/** Pauses for some days, or without an end for 0. In a pause it changes how long that is. */
async function pause({ env, me, course: { real, start, pauses, current, paused, coming } }, length) {
  if (!Number.isInteger(length) || length < 0 || length > LONGEST_PAUSE) return reply(400);
  const to = (from) => (length === 0 ? null : from + length);
  if (paused) await keep(env, me.who, start, [...pauses.slice(0, -1), [paused.from, to(real)]]);
  else if (coming) await keep(env, me.who, start, [...pauses.slice(0, -1), [coming.from, to(coming.from)]]);
  else {
    if (current === null || pauses.length >= PAUSES) return reply(403);
    const from = real + ((await lastUsed(env, me.who)) >= current ? 1 : 0);
    if (from > real && current === DAYS) return reply(403);
    await keep(env, me.who, start, [...pauses, [from, to(from)]]);
  }
  return reply(200);
}

/** Ends a pause: the day that waits is today. One that has only begun today, or begins tomorrow, never was. */
async function goingOn({ env, me, course: { real, start, pauses, paused, coming } }) {
  const now = paused ?? coming;
  if (!now) return reply(403);
  await keep(env, me.who, start, [...pauses.slice(0, -1), ...(now.from < real ? [[now.from, real]] : [])]);
  return reply(200);
}

async function change(context) {
  const { start, pause: length, on } = context.body ?? {};
  if (typeof start === 'string') return begin(context, start);
  if (length !== undefined) return pause(context, length);
  return on === true ? goingOn(context) : reply(400);
}

/** Requests that need a login; handlers get it as `me`. */
export const members = { '/api/course': change };
