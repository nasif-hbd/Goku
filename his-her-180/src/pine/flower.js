import { days } from '../calendar.js';
import { runsLine } from '../daily-parts.js';
import { flower } from '../flower.js';
import { html } from '../html.js';
import { icon } from '../icons.js';
import { months } from '../months.js';
import { placeOf } from '../pace.js';
import { coloured } from '../records.js';
import { count, inside, toPages, toToday } from './layout.js';

const RING = { his: 'yellow', her: 'pink' };

/** The way to every other page. Only a book that has a period tracker leads to it. */
const waysOf = ({ cycle }) => [
  ['/', 'flower', 'Both flowers'], ['/book', 'book', 'Find a page'], ['/book#weeks', 'days', 'Find a week'],
  ['/notes', 'notes', 'Your notes'], ['/together', 'heart', 'Together'], cycle && ['/cycle', 'moon', 'Your cycle'], ['/water', 'water', 'Water'],
  ['/notebook', 'notebook', 'Notebook'], ['/companion', 'companion', 'Companion'], ['/plan', 'timer', 'Start and pause'], ['/settings', 'sliders', 'Settings'],
].filter(Boolean);

/** A person's own flower, where each dot leads to its day. Below it the same days stand by their date. */
export async function flowerPage(context) {
  const { env, me: { who }, course, book } = context;
  const { current, reached } = course;
  const calendar = { reached, current, done: await coloured(env, who) };
  const { size } = calendar.done;
  return inside(context, {
    title: 'Your flower',
    look: 'a-flower',
    body: html`<div class="wrap stand"><h1 class="hide">Your flower</h1>
${flower({ who, done: calendar.done, current, link: true, numbers: true })}
<div><p class="caption">${book.flower.slice(0, 2).join(' ')} Photo days have a ${RING[who]} ring${current !== null && ', today has a white one'}.</p>
${count(size, days(size), false, runsLine(calendar.done, reached))}
<p class="place">${placeOf(course)}</p>
<ul class="list" id="more">${waysOf(book).map(([to, art, label]) => html`<li><a href="${to}">${icon(art)}${label}</a></li>
`)}</ul></div></div>
<div class="soil"><div class="wrap">${months({ course, ...calendar })}</div></div>`,
    links: [toPages, toToday],
  });
}
