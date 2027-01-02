// Starting over: the page /reset. Either the plan goes back to a day, and that day and all after it are empty again, or
// all progress is deleted and there is a new Day 1. Both need the password, as nothing brings back what is deleted.

import { confirmed, saltsOf } from './accounts.js';
import { DAYS, dateOf } from './calendar.js';
import { FIRST_DAY } from './course.js';
import { cycleOf } from './cycle.js';
import { change } from './drawers.js';
import { confirmForm } from './forms.js';
import { html } from './html.js';
import { reply } from './http.js';
import { AHEAD, isoOf, keep, startFrom } from './pace.js';

// The page

export async function resetPage(look, context) {
  const { env, me: { who }, course, book } = context;
  const { real, reached } = course;
  const last = Math.min(reached, DAYS);
  const salt = (await saltsOf(env))[who];
  const choices = Array.from({ length: Math.max(last, 0) }, (_, i) => last - i);
  return look.roomPage(context, {
    title: 'Reset',
    line: dateOf(real).long,
    at: '/settings',
    look: 'plan',
    passwords: true,
    sections: [
      { kicker: 'Before you do', title: 'Nothing brings it back', body: html`<p>What is deleted is gone for good, on all your devices. Nothing of the other person’s changes. You can save a copy of everything first.</p>
<div class="buttons"><a class="button quiet" href="/settings#copy">Save a copy</a></div>` },
      ...(last > 0 ? [{ kicker: 'Keep the days before it', title: 'Go back to a day', body: html`<p>The day you choose is today’s day again. It and every day after it are emptied: colours, ticks, notes, water, mood and rituals. The days before it stay as they are.</p>
${confirmForm('reset-day', { who, salt, button: 'Go back to this day', fields: html`<label for="day">Which day?</label>
<select id="day" name="day">${choices.map((day) => html`<option value="${day}">Day ${day}, ${course.dateOf(day).long}</option>`)}</select>` })}` }] : []),
      { kicker: 'From the beginning', title: 'Delete all progress', side: true, body: html`<p>All 180 days are emptied: colours, ticks, notes, water, mood and rituals. Your password, your list of rituals and your settings stay.</p>
${confirmForm('reset-all', { who, salt, button: 'Delete all progress', fields: html`<label for="start">Your new Day 1</label>
<input id="start" name="start" type="date" min="${isoOf(real - DAYS + 1)}" max="${isoOf(real + AHEAD)}" value="${isoOf(Math.max(FIRST_DAY, real))}" required>
<label class="reveal"><input type="checkbox" name="rest"> Also delete what I wrote in the book, my notebook${book.cycle ? ', my chats with the companion and my cycle' : ' and my chats with the companion'}</label>` })}` },
    ],
  });
}

// What it does

// Texts aren't taken out but emptied, as when somebody deletes one. So a page that is still open on another device can't
// save an old text over that.
const emptied = (table, which) => `UPDATE ${table} SET rev = rev + 1, sealed = '' WHERE who = ?1 AND sealed <> '' AND ${which}`;
const fromDay = (column) => `${column} GLOB 'day-*' AND CAST(SUBSTR(${column}, 5) AS INTEGER) >= ?2`;

/** Empties the days from `day` on, and with `rest` all else that was written, and sets where the plan is, all at once. */
async function empty({ env, me: { who } }, day, { start, pauses }, rest = false) {
  await cycleOf(env, who); // it takes over what was answered on days before there was a tracker, and those go now
  if (day > 1) {
    const { status } = await change(env, who, 'since', (since) =>
      since && Object.fromEntries(Object.entries(since).map(([question, on]) => [question, on.filter((one) => one < day)])));
    if (status !== 200) return reply(status);
  }
  const run = (sql, ...values) => env.DB.prepare(sql).bind(who, ...values);
  await env.DB.batch([
    run('DELETE FROM days WHERE who = ?1 AND day >= ?2', day),
    run('UPDATE accounts SET coloured = (SELECT json_group_array(day) FROM days WHERE who = ?1 AND done = 1) WHERE who = ?1'),
    run(emptied('notes', fromDay('page')), day),
    run(emptied('drawers', fromDay('name')), day),
    ...(day === 1 ? [run(emptied('drawers', "name = 'since'"))] : []),
    ...(rest ? [run(emptied('notes', '1')), run(emptied('drawers', "(name IN ('chats', 'cycle') OR name GLOB 'chat-*' OR name GLOB 'pages-*')"))] : []),
    keep(env, who, start, pauses),
  ]);
  return reply(200);
}

/** Where the plan is when `day` is to be today. What lies between that and the day's old date counts as a pause, so the dates of the days before it stay. */
function backTo({ start, pauses, real, realDay }, day) {
  if (day === 1) return { start: real, pauses: [] };
  const then = realDay(day);
  return { start, pauses: [...pauses.filter(([from]) => from < then), ...(then < real ? [[then, real]] : [])] };
}

async function reset(context) {
  const { body, course } = context;
  const { day, start, rest = false } = body ?? {};
  const isBack = day !== undefined;
  const first = isBack ? null : startFrom(course, start);
  if (isBack ? !Number.isInteger(day) || day < 1 : first === null || typeof rest !== 'boolean') return reply(400);
  if (isBack && day > Math.min(course.reached, DAYS)) return reply(409);
  const no = await confirmed(context);
  if (no) return no;
  return isBack ? empty(context, day, backTo(course, day)) : empty(context, 1, { start: first, pauses: [] }, rest);
}

/** Requests that need a login; handlers get it as `me`. */
export const members = { '/api/reset': reset };
