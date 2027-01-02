// The period tracker of a book that has one: its page, its part on the page of every day, and what is changed there. What
// it keeps is in the drawer `cycle`, sealed like everything else, and nobody else hears of it. Only a switch of its own,
// `cycle` in the plan, lets the other person see on which day of the cycle she is, and when the next period is expected.
// A day here is always one of the calendar, whichever day of the book it is: a cycle has no pause.

import { lockedNote } from './blocks.js';
import { dateOf, dayOf, days, isoDate, today } from './calendar.js';
import { dateLine } from './course.js';
import { ABOUT, add, begin, EMPTY, FIRST, finish, fromBefore, history, LONGEST, note, stateOf, USUAL } from './cycle-days.js';
import { part } from './daily-parts.js';
import { nameOf } from './document.js';
import { change, drawers, namesOf } from './drawers.js';
import { html, raw, together } from './html.js';
import { reply } from './http.js';
import { icon } from './icons.js';
import { labelOf } from './parts.js';
import { PLAN } from './plan.js';

/** What was answered on the pages of days before there was a tracker. It's taken over once, and then left alone. */
async function before(env, who) {
  const [{ value: since, locked }] = await drawers(env, who, ['since']);
  if (locked) return null;
  const all = await drawers(env, who, await namesOf(env, who, 'day'));
  const old = fromBefore(since?.start ?? [], all.map(({ name, value }) => [Number(name.slice('day-'.length)), value?.answers]));
  return old === EMPTY ? null : old;
}

/** What somebody keeps in it: { cycle, locked }. */
export async function cycleOf(env, who) {
  const [{ rev, value, locked }] = await drawers(env, who, ['cycle']);
  if (rev > 0) return { cycle: { ...EMPTY, ...value }, locked };
  const old = await before(env, who);
  if (!old) return { cycle: EMPTY, locked: false };
  const saved = await change(env, who, 'cycle', (now) => now ?? old);
  return { cycle: { ...EMPTY, ...saved.value ?? old }, locked: false };
}

// What it says

const short = (day) => `${dateOf(day).date} ${dateOf(day).month}`;
const dated = (day) => `${short(day)}${dateOf(day).year === 2027 ? '' : ` ${dateOf(day).year}`}`;
/** "5 to 9 January", "29 January to 2 February", "15 to 19 December 2026" */
function span(from, to) {
  if (from === to) return dated(from);
  const [a, b] = [dateOf(from), dateOf(to)];
  return `${a.month === b.month ? a.date : a.year === b.year ? short(from) : dated(from)} to ${dated(to)}`;
}
const count = (n) => `${n} ${days(n)}`;

/** "Day 3 of your period". `whose` is "her" where the other person reads it. */
const where = ({ day, period }, whose = 'your') => `of ${whose} ${period ? 'period' : 'cycle'}`;

/** When the next one is likely, and how that is known. */
function forecast({ next }, on, usual) {
  const [when, range] = [`${dateOf(next.day).long}`, next.from !== next.to && `, between ${span(next.from, next.to)}`.replace(' to ', ' and ')];
  const away = Math.abs(next.day - on);
  const line = next.day < on ? html`The next one was expected around <b>${when}</b>, ${count(away)} ago.`
    : html`The next one is expected around <b>${when}</b>${range}. That’s ${away === 0 ? 'today' : away === 1 ? 'tomorrow' : `in ${count(away)}`}.`;
  const from = next.known === 0 ? `It goes by a usual length of ${count(usual)} until you’ve written down two starts.`
    : next.known === 1 ? 'From the one cycle you’ve written down so far.' : `From the ${next.known} cycles you wrote down last.`;
  return html`<p>${line}</p>
<p class="small">${from} It’s an estimate, and it can’t tell you when you can or can’t get pregnant.</p>`;
}

const firstOfMonth = (day) => day - dateOf(day).date + 1;
const LONGEST_MONTH = 31;

/** Two months with her days in them: the one in which the last period began, if that isn't long ago, and the next. What they show is said in words beside them. */
function calendar(cycle, on) {
  const { next, day: ago } = stateOf(cycle, on);
  const isPeriod = (day) => cycle.periods.some(({ start, end }) => start <= day && day <= (end ?? Math.min(on, start + cycle.long - 1)));
  const isExpected = (day) => day > on && day >= next.day && day < next.day + cycle.long;
  const [now, last] = [firstOfMonth(on), firstOfMonth(on - ago + 1)];
  const first = last === firstOfMonth(now - 1) ? last : now;
  const second = firstOfMonth(first + LONGEST_MONTH);
  const one = (start) => {
    const all = Array.from({ length: LONGEST_MONTH }, (_, i) => start + i).filter((day) => dateOf(day).month === dateOf(start).month);
    const column = ((start - 1) % 7 + 7) % 7 + 1; // a week begins on a Friday, like those of the books
    return html`<div class="moon"><b>${dateOf(start).month}</b>
<p class="weekdays">${[1, 2, 3, 4, 5, 6, 7].map((day) => html`<span>${dateOf(day).short[0]}</span>`)}</p>
<p class="nights">${all.map((day, i) => html`<span class="${[i === 0 && column > 1 && `from-${column}`, isPeriod(day) ? 'red' : isExpected(day) && 'due', day === on && 'now'].filter(Boolean).join(' ')}">${dateOf(day).date}</span>`)}</p></div>
`;
  };
  return html`<div class="moons" aria-hidden="true">${[first, second].map(one)}</div>
<p class="key" aria-hidden="true"><span class="red">Period</span> <span class="due">Expected</span> <span class="now">Today</span></p>`;
}

const button = (doing, label, on) => html`<button type="button" class="button${doing === 'cycle-start' && !on ? '' : ' quiet'}" data-do="${doing}" aria-pressed="${String(on)}">${on && icon('check', 3)}${label}</button>`;

/** The buttons for a day: one to say that it began, or that it's over. */
function buttons({ periods }, { period }, day, isToday) {
  const when = isToday ? 'today' : 'on this day';
  const starts = periods.some(({ start }) => start === day);
  return html`<div class="buttons">${(starts || !period) && button('cycle-start', `It started ${when}`, starts)}${period && html`
${button('cycle-end', `It ended ${when}`, period.end === day)}`}</div>`;
}

/** How heavy it was on a day, how much it hurt, and what else there was. */
const about = (mine = {}) => Object.entries(ABOUT).map(([what, { ask, values }]) => html`<div class="asked"><p id="cycle-${what}">${ask}</p>
<div class="choices" role="group" aria-labelledby="cycle-${what}">${Object.entries(values).map(([value, label]) => html`<button type="button" data-do="cycle-${what}" data-value="${value}" aria-pressed="${
  String(what === 'signs' ? Boolean(mine.signs?.includes(value)) : mine[what] === value)}">${label}</button> `)}</div></div>
`);

const earlier = (cycle, on) => cycle.periods.length > 0 && html`<h3>What you’ve written down</h3>
<ol class="log spans">${history(cycle).map(({ start, end, after }, i) => {
    const isOpen = end === undefined && i === 0 && on < start + LONGEST;
    const said = end !== undefined ? span(start, end) : isOpen ? `Since ${dated(start)}` : `Since ${dated(start)}, no end written down`;
    const more = [end !== undefined && count(end - start + 1), after && `${count(after)} after the one before`].filter(Boolean).join(', ');
    const [from, to] = [start, end].map((day) => day !== undefined && isoOf(day));
    return html`<li><p><b>${said}</b>${more && html` <span>${more}</span>`}</p> <button type="button" class="take" data-do="cycle-away" data-start="${start}" data-from="${from}"${to && raw(` data-to="${to}"`)} data-said="${said}" aria-label="Take away: ${said}">${icon('close')}</button></li>
`;
  })}</ol>`;

const isoOf = (day) => new Date(Date.UTC(2027, 0, day)).toISOString().slice(0, 10);

/** All that changes when somebody taps: how things stand on this day, and what there is to say about it. The large one has a calendar and all periods. */
export function cyclePart({ day, now, cycle, locked, large = false }) {
  if (locked) return part('cycle', lockedNote);
  const state = stateOf(cycle, day);
  const isToday = day === today(now);
  return part('cycle', html`${state.day === null ? html`<p>Nothing is written down yet. Say when your last period started, and it counts from there.</p>`
    : html`<p class="stands-at"><b>Day ${state.day}</b> ${where(state)}</p>
${isToday && forecast(state, day, cycle.usual)}`}
${buttons(cycle, state, day, isToday)}
${large && state.day !== null && calendar(cycle, day)}
${large && html`<h3>Today</h3>
`}${about(cycle.days[day])}${large && earlier(cycle, day)}`, html` data-day="${day}"${large && raw(' data-large="true"')}`);
}

/** Her cycle on the page of a day, folded away. Nothing in a book without a tracker. */
export async function cycleSection({ env, now, me, course, book }, day, names) {
  if (!book.cycle) return null;
  return html`<section class="${names}"><details><summary><h2>Your cycle</h2></summary>
${cyclePart({ day: course.realDay(day), now, ...await cycleOf(env, me.who) })}
<p><a class="onward" href="/cycle">Calendar and earlier ones</a></p></details></section>
`;
}

/** Whether the other person sees where she is in it. */
export const cycleSwitch = (of, on) => {
  const other = nameOf(of === 'his' ? 'her' : 'his');
  return html`<div class="switch">
<div><b id="moon">Show ${other} where you are</b>
<p id="moons">Under Together, ${other} then sees the day of your cycle and when the next period is expected. Never how heavy it is, how you feel or anything else you write down here.</p></div>
<button type="button" role="switch" data-act="cycle" aria-checked="${String(on)}" aria-labelledby="moon" aria-describedby="moons"></button>
<p class="status" role="status"></p>
</div>`;
};

/** What the other person gets to see of it. Nothing if there is nothing to say, or if it can't be read. */
export async function cycleFor(env, who, day) {
  const { cycle, locked } = await cycleOf(env, who);
  const state = stateOf(cycle, day);
  return locked || state.day === null ? null : state;
}
export const cycleFacts = (state, whose) => html`<li>Day ${state.day} ${where(state, whose)}</li>
<li>Next one around ${dated(state.next.day)}</li>
`;

/** What the copy that somebody saves has of it: every period, and every day about which something was written down. */
export async function cycleCopy({ env, me }) {
  const { cycle, locked } = await cycleOf(env, me.who);
  const written = Object.keys(cycle.days).map(Number).sort((a, b) => a - b);
  if (!locked && !cycle.periods.length && !written.length) return null;
  const line = (what, value) => `${ABOUT[what].ask}: ${[value].flat().map((one) => ABOUT[what].values[one].toLowerCase()).join(', ')}`;
  return html`<h2>Your cycle</h2>
${locked ? lockedNote : html`<article>${history(cycle).toReversed().map(({ start, end }) => html`<p>${end === undefined ? `Since ${dated(start)}` : span(start, end)}</p>
`)}</article>
${written.map((day) => html`<article><h3>${dateOf(day).long}</h3>${Object.entries(cycle.days[day]).map(([what, value]) => html`
<p>${line(what, value)}</p>`)}</article>
`)}`}`;
}

// Its page

const dateField = (name, label, now, more) => html`<div><label for="${name}">${label}</label>
<input id="${name}" name="${name}" type="date" min="${isoOf(FIRST)}" max="${isoDate(now)}"${more}></div>`;
const numberField = (name, label, [min, max], value) => html`<div><label for="${name}">${label}</label>
<input id="${name}" name="${name}" type="number" inputmode="numeric" min="${min}" max="${max}" step="1" value="${value}" required></div>`;

const one = (now) => html`<p>From before you had this, or with an end that you forgot to write down. If it began on a day that’s there already, the end is changed.</p>
<form data-daily="cycle"><div class="fields">
${dateField('from', 'Started', now, raw(' required'))}
${dateField('to', 'Ended, if you know it', now)}</div>
<p class="status" role="alert"></p>
<button class="button">Write it down</button></form>`;

const lengths = ({ usual, long }) => html`<p>These only count until there are cycles of your own to go by.</p>
<form data-daily="lengths"><div class="fields">
${numberField('usual', 'From start to start, in days', USUAL, usual)}
${numberField('long', 'How long a period is, in days', [1, LONGEST - 1], long)}</div>
<p class="status" role="alert"></p>
<button class="button">Save</button></form>`;

export async function cyclePage(look, context) {
  const { env, now, me: { who }, book } = context;
  if (!book.cycle) return null;
  const day = today(now);
  const [mine, [plan]] = await Promise.all([cycleOf(env, who), drawers(env, who, ['plan'])]);
  const { page } = book.cycle;
  return look.roomPage(context, {
    title: 'Your cycle',
    line: dateLine(context.course, dateOf(day).long),
    at: '/cycle',
    look: 'cycle',
    sections: [
      { kicker: 'Only yours', title: 'Where you are', body: html`${cyclePart({ day, now, ...mine, large: true })}${page && html`
<p><a class="onward" href="/book/${page}">${labelOf(book, page)}</a></p>`}` },
      ...(mine.locked ? [] : [
        { kicker: 'Your dates', title: 'Add or correct one', body: one(now), side: true },
        { kicker: 'To begin with', title: 'Your usual lengths', body: lengths(mine.cycle), side: true },
      ]),
      { kicker: 'Up to you', title: 'Who sees this', body: html`<p>Only you, unless you turn this on.</p>
${cycleSwitch(who, plan.value?.cycle ?? PLAN.cycle)}`, side: true },
    ],
  });
}

// What is changed

const isWhole = (value, from, to) => Number.isInteger(value) && value >= from && value <= to;
const isOneOf = (what, value) => typeof value === 'string' && Object.hasOwn(ABOUT[what].values, value);

/** What a request is about: the days that have to have begun, and what to do. Nothing if it makes no sense. */
function wish(body, day) {
  const { start, end, flow, pain, sign, on, from, to, remove, usual, long } = body;
  if (typeof start === 'boolean') return [[day], (cycle) => begin(cycle, day, start)];
  if (typeof end === 'boolean') return [[day], (cycle) => finish(cycle, day, end)];
  for (const [what, value] of Object.entries({ flow, pain })) {
    if (value !== undefined) return value === null || isOneOf(what, value) ? [[day], (cycle) => note(cycle, day, what, value)] : null;
  }
  if (sign !== undefined) return isOneOf('signs', sign) && typeof on === 'boolean' ? [[day], (cycle) => note(cycle, day, 'signs', sign, on)] : null;
  if (from !== undefined) {
    const [first, last] = [dayOf(from), to === undefined ? undefined : dayOf(to)];
    if (first === null || first < FIRST || last === null || last < first || last > first + LONGEST - 1) return null;
    return [[first, last ?? first], (cycle) => add(cycle, first, last)];
  }
  if (remove !== undefined) return Number.isInteger(remove) ? [[], (cycle) => begin(cycle, remove, false)] : null;
  if (usual !== undefined) return isWhole(usual, ...USUAL) && isWhole(long, 1, LONGEST - 1) ? [[], (cycle) => ({ ...cycle, usual, long })] : null;
  return null;
}

async function keep(context) {
  const { env, now, body, me, bookOf } = context;
  const [current, day] = [today(now), body?.day ?? today(now)];
  if (!(await bookOf(env, me.who)).cycle) return reply(404);
  const [begun, act] = isWhole(day, FIRST, Infinity) ? wish(body ?? {}, day) ?? [] : [];
  if (!act) return reply(400);
  if (begun.some((one) => one > current)) return reply(403);
  await cycleOf(env, me.who); // so that what was answered before is there already
  const { status, value } = await change(env, me.who, 'cycle', (cycle) => act({ ...EMPTY, ...cycle }));
  if (status !== 200) return reply(status);
  return reply(200, { html: String(cyclePart({ day, now, cycle: { ...EMPTY, ...value }, large: body.large === true })) });
}

/** Requests that need a login; handlers get it as `me`. */
export const members = { '/api/cycle': keep };
