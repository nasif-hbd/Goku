// The parts of a page that change when somebody taps on them. They are the same in every look, but for the picture of a
// glass, and the styles of the looks do the rest. Around each is an element with data-part, which public/daily.js fills
// anew with what the site answers.

import { BANGLADESH_MS, dateOf, days, today } from './calendar.js';
import { lockedNote } from './blocks.js';
import { html, raw, together } from './html.js';
import { icon } from './icons.js';
import { MOODS, TIMES } from './plan.js';

const line = html`<p class="status" role="status"></p>`;
export const part = (name, inside, more) => html`<div data-part="${name}"${more}>${inside}</div>
${line}`;

// Water

/** 1.25 for 1,250 ml. */
export const litres = (ml) => String(Math.round(ml / 10) / 100);
/** "1 litre", "0.75 litres" */
export const inLitres = (ml) => `${litres(ml)} ${litres(ml) === '1' ? 'litre' : 'litres'}`;
const amount = (ml) => (ml < 1000 ? `${ml} ml` : inLitres(ml));

/** What a glass of water is in each look: a drop with a leaf's tip, a drop, a petal and a glass. All are 24 wide and 28 high. */
const VESSELS = {
  pine: 'M12 1.5c5.6 5.8 9 10.3 9 15.3a9 9.2 0 0 1-18 0C3 11.8 6.4 7.3 12 1.5z',
  garden: 'M12 2.2c3.6 4.4 8.4 9.6 8.4 14.8a8.4 8.4 0 0 1-16.8 0C3.6 11.8 8.4 6.6 12 2.2z',
  dahlia: 'M12 1.5c5 5 8 10 8 15.5 0 5-3.5 9-8 9.5-4.5-.5-8-4.5-8-9.5C4 11.5 7 6.5 12 1.5z',
  coffee: 'M3.5 3h17l-2 22h-13z',
};
const IN_A_ROW = 12;

/** The goal as glasses that fill up. Where a glass is small against the goal, each picture stands for more than one. */
function vessels(ml, { glass, goal }, look) {
  const count = goal / glass <= 24 ? Math.ceil(goal / glass) : IN_A_ROW;
  const full = ml / (goal / glass <= 24 ? glass : goal / count);
  const rows = Math.ceil(count / IN_A_ROW);
  const wide = Math.min(count, IN_A_ROW);
  const rest = full < count && full % 1 > 0.02 ? full % 1 : 0;
  const at = (i) => `translate(${(i % IN_A_ROW) * 28 + 2} ${Math.floor(i / IN_A_ROW) * 32 + 1})`;
  return html`<svg class="glasses" viewBox="0 0 ${wide * 28} ${rows * 32}" aria-hidden="true">${rest > 0 && html`<defs><linearGradient id="rest" x1="0" y1="1" x2="0" y2="0"><stop class="in" offset="${rest.toFixed(2)}"/><stop class="over" offset="${rest.toFixed(2)}"/></linearGradient></defs>`}${
    Array.from({ length: count }, (_, i) => html`<path class="${i < Math.floor(full) ? 'full' : i < full && rest ? 'part' : 'none'}" transform="${at(i)}" d="${VESSELS[look]}"${i >= Math.floor(full) && i < full && rest > 0 && raw(' fill="url(#rest)"')}/>`)}</svg>`;
}

/** The time of a glass, if it was drunk on the day that it counts for. */
function timeOf(at, real) {
  if (today(at) !== real) return 'Added later';
  return new Date(at + BANGLADESH_MS).toISOString().slice(11, 16);
}

/** "3 glasses of 250 ml and 80 ml" */
function inGlasses(ml, glass) {
  const [full, rest] = [Math.floor(ml / glass), ml % glass];
  return [full > 0 && `${full} ${full === 1 ? 'glass' : 'glasses'} of ${glass} ml`, rest > 0 && `${rest} ml`].filter(Boolean).join(' and ')
    || `A glass is ${glass} ml`;
}

/** What somebody drank on a day. The large one has every glass by itself, each with a way to take it back. */
export function waterPart({ day, real, water, plan, locked, large = false }, look) {
  if (locked.water) return part('water', lockedNote);
  const ml = water.reduce((sum, glass) => sum + glass.ml, 0);
  const last = water.at(-1);
  const about = html` data-day="${day}"${large && raw(' data-large="true"')}`;
  return part('water', html`<p class="drunk"><b>${litres(ml)}</b> of ${litres(plan.goal)} litres</p>
${vessels(ml, plan, look)}
<p class="small">${inGlasses(ml, plan.glass)}</p>
<div class="buttons"><button type="button" class="button" data-do="drink">${icon('plus')}Add a glass</button>${
  last && html`
<button type="button" class="button quiet" data-do="undrink" data-id="${last.id}">Undo</button>`}</div>${
  large && water.length > 0 && html`
<ol class="log">${water.toReversed().map((glass) => html`<li><span>${timeOf(glass.at, real)}</span> <b>${amount(glass.ml)}</b> <button type="button" class="take" data-do="undrink" data-id="${glass.id}" aria-label="Take back ${amount(glass.ml)}, ${timeOf(glass.at, real)}">${icon('close')}</button></li>
`)}</ol>`}`, about);
}

// How somebody feels

const FACES = {
  low: '<path d="M8.7 9.7v.6M15.3 9.7v.6M8.3 16.3c1-1.5 2.3-2.2 3.7-2.2s2.7.7 3.7 2.2"/>',
  quiet: '<path d="M7.5 10.2c.8.7 1.7.7 2.5 0M14 10.2c.8.7 1.7.7 2.5 0M10 15.3h4"/>',
  okay: '<path d="M8.7 9.7v.6M15.3 9.7v.6M8.5 15h7"/>',
  good: '<path d="M8.7 9.7v.6M15.3 9.7v.6M8.3 14c1 1.5 2.3 2.2 3.7 2.2s2.7-.7 3.7-2.2"/>',
  radiant: '<path d="M7.5 10.3c.8-.9 1.7-.9 2.5 0M14 10.3c.8-.9 1.7-.9 2.5 0M7.8 13.6h8.4c-.3 2.5-2 4-4.2 4s-3.9-1.5-4.2-4z"/>',
};
const face = (name) => raw(`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/>${FACES[name]}</svg>`);

export const moodPart = ({ day, mood, locked }) => part('mood', locked.mood ? lockedNote
  : html`<div class="moods" role="group" aria-label="How you feel">${Object.entries(MOODS).map(([name, label]) => html`
<button type="button" data-do="mood" data-mood="${name}" aria-pressed="${String(name === mood)}">${face(name)}<span>${label}</span></button>`)}</div>`,
html` data-day="${day}"`);

// Rituals

export function ritualsPart({ day, rituals, done, locked }) {
  if (locked.rituals) return part('rituals', lockedNote);
  const count = rituals.filter(({ id }) => done.includes(id)).length;
  const one = ({ id, title }) => html`<li><button type="button" class="tick" data-do="ritual" data-id="${id}" aria-pressed="${String(done.includes(id))}" aria-label="Done: ${title}">${icon('check', 3)}</button>
<!--email_off--><span>${title}</span><!--/email_off-->
<button type="button" class="take" data-do="forget" data-id="${id}" data-title="${title}" aria-label="Take away: ${title}">${icon('close')}</button></li>
`;
  return part('rituals', rituals.length === 0 ? html`<p class="small">Something you want to do every day, beside the book’s three? Add it here, and it’s on each day’s page from now on.</p>`
    : html`<p class="small">${count} of ${rituals.length} done</p>
${Object.entries(TIMES).map(([time, label]) => {
    const some = rituals.filter((ritual) => ritual.time === time);
    return some.length > 0 && html`<h3>${label}</h3>
<ul class="own">${some.map(one)}</ul>`;
  })}`, html` data-day="${day}"`);
}

// Private questions

/** What a book asks about a day, and how long it has been since the last time. Nothing if it asks nothing. */
export function answersPart({ day, answers, since, questions, locked }) {
  if (!questions) return null;
  if (locked.answers) return part('answers', lockedNote);
  const before = (id) => since[id]?.filter((other) => other < day).at(-1);
  return part('answers', questions.list.map(({ id, ask, answers: some, since: words }) => html`<div class="asked"><p id="ask-${id}">${ask}</p>
<div class="choices" role="group" aria-labelledby="ask-${id}">${some.map((text, i) => html`<button type="button" data-do="answer" data-question="${id}" data-answer="${i}" aria-pressed="${String(answers[id] === i)}">${text}</button> `)}</div>${
  words && answers[id] !== undefined && before(id) && html`
<p class="small">${day - before(id)} ${words}</p>`}</div>
`), html` data-day="${day}"`);
}

// Days in a row

/** How many days in a row are coloured in up to today, or up to yesterday as long as today is still open. */
export function runOf(done, current) {
  const last = done.has(current) ? current : current - 1;
  let count = 0;
  while (done.has(last - count)) count++;
  return count;
}
export const runText = (count) => (count > 1 ? `${count} days in a row` : '');

/** On a day's page, where public/record.js changes it when the day is coloured in: with it and without. One day alone isn't a row. */
export function runLine(done, current, day) {
  const [on, off] = [new Set([...done, day]), new Set([...done].filter((other) => other !== day))].map((some) => runOf(some, current));
  return html`<span class="run" data-with="${on}" data-without="${off}">${runText(done.has(day) ? on : off)}</span>`;
}

/** On the page with all days: the row it is now, and the longest one if that was another. */
export function runsLine(done, current) {
  const now = runOf(done, current);
  let longest = 0;
  for (const day of done) if (!done.has(day + 1)) longest = Math.max(longest, runOf(done, day));
  const said = [runText(now), longest > Math.max(now, 1) && `Longest: ${longest} days in a row`].filter(Boolean);
  return said.length > 0 && html`<span class="run">${said.map((one, i) => html`${i > 0 && ' '}<span class="word">${together(one)}${i < said.length - 1 && '.'}</span>`)}</span>`;
}
