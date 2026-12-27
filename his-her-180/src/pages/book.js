// The pages of a book that aren't days or weeks.

import { dateOf, today } from '../calendar.js';
import { blocksOf } from '../blocks.js';
import { flower, plant } from '../flower.js';
import { html, together } from '../html.js';
import { icon } from '../icons.js';
import { coloured, flowerIsOn, note } from '../records.js';
import { flowerSwitch, foot, page, pager, theFlower, top, toPages, toToday, whole, wordmark } from './layout.js';
import { days } from './open.js';

/** What the book's own list calls a page. Pages it doesn't list go by their title. */
export function labelOf(book, id) {
  const listed = book.contents.items.find(([, page]) => page === id);
  return listed ? listed[0] : book.pages[id].title.join(' ');
}

export async function contentsPage({ me, book }) {
  const { contents, weekList, weeks } = book;
  return page({
    title: 'Find a page',
    who: me.who,
    body: html`${top({ ...contents, who: me.who, look: 'one' })}
<main>
<ul class="wrap list">${contents.items.map(([label, id]) => html`<li><a href="/book/${id}">${label}</a></li>
`)}<li><a href="/cover">The cover</a></li></ul>
${top({ ...weekList, who: me.who, look: 'one', level: 2, id: 'weeks' })}
<ul class="wrap list weeks">${weeks.map(({ title }, i) => html`<li><a href="/week/${i + 1}"><b>${i + 1}.</b> ${title.join(' ')} <span>Day ${i * 7 + 1}</span></a></li>
`)}</ul>
</main>
${foot(theFlower, toToday)}`,
  });
}

/** One page of the book. `first` goes above its text, and is only there on today's page. */
export async function bookPage({ env, me, book }, id, first) {
  if (!Object.hasOwn(book.pages, id)) return null;
  const { kicker, title, blocks } = book.pages[id];
  const saved = blocks.some((block) => block.t === 'fill') ? await note(env, me.who, id) : null;
  const at = book.order.indexOf(id);
  const neighbour = (other) => [`/book/${other}`, book.pages[other].title.join(' ')];
  const before = at ? neighbour(book.order[at - 1]) : ['/cover', 'The cover'];
  const after = at < book.order.length - 1 ? neighbour(book.order[at + 1]) : ['/week/1', 'Week 1'];
  return page({
    title: title.join(' '),
    who: me.who,
    body: html`${top({ who: me.who, kicker, title })}
<main class="wrap reading">
${first}
${blocksOf(blocks, { days: book.days, page: id, saved })}
${pager(before, after)}
</main>
${foot(theFlower, first ? toPages : toToday)}`,
  });
}

/** Today's page until Day 1. */
export function beforePage(context) {
  const left = 1 - today(context.now);
  return bookPage(context, 'before', html`<section class="wait"><h2>${days(left)} <em>to go</em></h2>
<p>Day 1 opens here on ${together(dateOf(1).long)}. Until then you can read any page.</p></section>`);
}

/** The cover, where a person arrives after choosing their password. */
export async function coverPage({ env, me, book }) {
  const { tag, kicker, title: [plain, accent], lines, foot: last } = book.cover;
  return page({
    who: me.who,
    look: 'dark cover',
    body: html`<main class="wrap">
<div class="logo"><span>${icon('flower')}</span><p class="brand">${wordmark(me.who)}</p><p>${tag}</p></div>
<p class="kicker">${kicker}</p>
<h1>${plain} <em>${accent}</em></h1>
<div class="begin"><p class="intro">${lines.join(' ')}</p>
<a class="button" href="/today">Open today’s page</a>
${plant(me.who)}</div>
<section class="card">${flowerSwitch(await flowerIsOn(env, me.who))}</section>
<p class="last">${icon('shield')}${last}</p>
</main>
${foot(theFlower, html`<a href="/book/${book.order[0]}">${labelOf(book, book.order[0])}</a>`)}`,
  });
}

/** The book's last page, and today's page after Day 180. */
export async function closingPage({ env, me, book }) {
  return page({
    title: 'The last page',
    who: me.who,
    look: 'dark closing',
    body: html`<main class="wrap"><h1><em>${whole(book.closing.text)}</em></h1>
${flower({ who: me.who, done: await coloured(env, me.who), label: 'Your flower' })}</main>
${foot(theFlower, html`<a href="/day/180">Day 180</a>`)}`,
  });
}
