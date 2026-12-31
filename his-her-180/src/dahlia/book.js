// The pages of a book that aren't days or weeks.

import { DAYS, weekDays, weekOf } from '../calendar.js';
import { weekDates } from '../course.js';
import { blocksOf } from '../blocks.js';
import { whole } from '../document.js';
import { flowerSwitch } from '../forms.js';
import { html, together } from '../html.js';
import { groupOf, labelOf } from '../parts.js';
import { coloured, flowerIsOn, note } from '../records.js';
import { inside, low, ways, when } from './layout.js';
import { half } from './petals.js';

/** The list of everything, in big letters. */
export async function contentsPage(context) {
  const { me: { who }, course, book } = context;
  const { contents, weekList, weeks } = book;
  const current = course.reached <= DAYS && weekOf(course.reached);
  const week = ({ title }, i) => html`<li><a href="/week/${i + 1}"${i + 1 === current && html` class="now"`}><span class="hide">Week </span><b>${i + 1}</b> <span>${title.join(' ')}</span> <small>Day ${weekDays(i + 1)[0]}, ${together(weekDates(course, i + 1))}</small></a></li>
`;
  return inside(context, {
    title: 'All pages',
    at: '/book',
    look: 'contents',
    body: html`${low(who, null, contents.title.join(' '), html`${together(contents.kicker)} <a href="#weeks">Go to the weeks</a>`)}
<ul class="index">${contents.items.map(([label, id]) => html`<li><a href="/book/${id}">${label}</a></li>
`)}<li><a href="/cover">The cover</a></li></ul>
<section class="weeks" id="weeks"><h2>${weekList.title.join(' ')}</h2>
<p class="quiet">${weekList.kicker}</p>
<ol>${weeks.map(week)}</ol></section>`,
  });
}

/** One page of the book, and the way to those that belong with it. */
export async function bookPage(context, id) {
  const { env, me: { who }, book } = context;
  if (!Object.hasOwn(book.pages, id)) return null;
  const { kicker, title, blocks } = book.pages[id];
  const saved = blocks.some((block) => block.t === 'fill') ? await note(env, who, id) : null;

  const { order } = book;
  const at = order.indexOf(id);
  const group = groupOf(book, id);
  const near = group.length > 1 ? group : order.slice(Math.max(at - 1, 0), at + 2);
  const titleOf = (other) => book.pages[other].title.join(' ');
  const neighbour = (other) => [`/book/${other}`, titleOf(other)];

  return inside(context, {
    title: title.join(' '),
    at: `/book/${id}`,
    look: 'a-page',
    body: html`${low(who, null, title.join(' '), together(kicker))}
<div class="read">${blocksOf(blocks, { days: book.days, course: context.course, page: id, saved })}</div>
<nav class="near" aria-labelledby="near"><h2 id="near">${group.length > 1 ? labelOf(book, group[0]) : 'Around this page'}</h2>
<ul>${near.map((other) => html`<li><a href="/book/${other}"${other === id && html` aria-current="page"`}>${titleOf(other)}</a></li>
`)}</ul></nav>
${ways(at ? neighbour(order[at - 1]) : ['/cover', 'The cover'], at < order.length - 1 ? neighbour(order[at + 1]) : ['/week/1', 'Week 1'])}`,
  });
}

/** The cover, where a person arrives after choosing their password. */
export async function coverPage(context) {
  const { env, me: { who }, book } = context;
  const { tag, kicker, title, lines, foot } = book.cover;
  return inside(context, {
    at: '/cover',
    look: 'cover',
    body: html`<section class="stage">
${when(title.map((part) => html`<span>${part}</span> `), lines.join(' '))}
<a class="petal" href="/today"><span>Open today’s page</span></a>
${half(who)}
<div class="words"><h2>${kicker}</h2>
<p>${tag}. <a href="/book/${book.order[0]}">${labelOf(book, book.order[0])}</a></p></div></section>
<div class="card">${flowerSwitch(await flowerIsOn(env, who))}</div>
<p class="promise">${foot}</p>`,
  });
}

/** The book's last page, and today's page after Day 180. */
export async function closingPage(context) {
  const { env, me: { who }, course, book } = context;
  return inside(context, {
    title: 'The last page',
    at: course.reached > DAYS ? '/today' : '/closing',
    look: 'closing',
    body: html`<section class="stage">
${half(who, { ...course, done: await coloured(env, who) })}
${when(whole(book.closing.text), html`<a href="/flower">My 180 days</a> <a href="/day/180">${together('Day 180')}</a>`)}</section>`,
  });
}
