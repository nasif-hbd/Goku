// The pages of a book that aren't days or weeks.

import { DAYS, weekDays, weekOf } from '../calendar.js';
import { weekDates } from '../course.js';
import { blocksOf, cardsOf } from '../blocks.js';
import { whole, wordmark } from '../document.js';
import { flower, plant } from '../flower.js';
import { flowerSwitch } from '../forms.js';
import { html } from '../html.js';
import { icon } from '../icons.js';
import { entryOf, groupOf, labelOf } from '../parts.js';
import { coloured, flowerIsOn, note } from '../records.js';
import { allCards, todayCard } from './cards.js';
import { head, inside, pager } from './layout.js';

const pair = ([plain, accent]) => html`${plain} <em>${accent}</em>`;

export async function contentsPage(context) {
  const { course, book: { contents, weekList, weeks } } = context;
  const current = course.reached <= DAYS && weekOf(course.reached);
  const row = ({ title }, i) => html`<li><a href="/week/${i + 1}"${i + 1 === current && html` class="now"`}><span class="date"><small>Week</small> <b>${i + 1}</b></span>
<span><b>${title.join(' ')}</b> <small>Day ${weekDays(i + 1)[0]}, ${weekDates(course, i + 1)}</small></span>${icon('right')}</a></li>
`;
  return inside(context, {
    title: 'All pages',
    at: '/book',
    look: 'contents',
    body: html`${head({ kicker: contents.kicker, title: html`<h1>${pair(contents.title)}</h1>`, under: html`Looking for a certain week? <a href="#weeks">Go to the weeks</a>` })}
${allCards(context.book)}
<section class="card" id="weeks"><p class="caps">${weekList.kicker}</p>
<h2>${pair(weekList.title)}</h2>
<ol class="entries two">${weeks.map(row)}</ol></section>`,
  });
}

/** One page of the book: its first paragraph on a coloured ground, the rest in cards, and beside them the pages around it. */
export async function bookPage(context, id) {
  const { env, me, course, book } = context;
  if (!Object.hasOwn(book.pages, id)) return null;
  const { kicker, title, blocks } = book.pages[id];
  const saved = blocks.some((block) => block.t === 'fill') ? await note(env, me.who, id) : null;
  const more = { days: book.days, course, page: id, saved };
  const begins = blocks[0].t === 'p' ? 1 : 0;

  const { order } = book;
  const at = order.indexOf(id);
  const group = groupOf(book, id);
  const near = group.length > 1 ? group : order.slice(Math.max(at - 1, 0), at + 2);
  const neighbour = (other) => [`/book/${other}`, book.pages[other].title.join(' ')];

  return inside(context, {
    title: title.join(' '),
    here: labelOf(book, group[0]),
    at: `/book/${id}`,
    look: 'a-page',
    body: html`${head({ kicker, title: html`<h1>${pair(title)}</h1>` })}
${begins > 0 && html`<div class="panel"><div class="lead">${blocksOf(blocks.slice(0, 1), more)}</div>${icon(entryOf(book, group[0]).art, 1.1)}</div>`}
<div class="columns"><div>
${cardsOf(blocks.slice(begins), more)}
${pager(at ? neighbour(order[at - 1]) : ['/cover', 'The cover'], at < order.length - 1 ? neighbour(order[at + 1]) : ['/week/1', 'Week 1'])}
</div><div>
<section class="card"><p class="caps">Your book</p>
<h2>${group.length > 1 ? labelOf(book, group[0]) : 'Around this page'}</h2>
<ol class="entries plain">${near.map((other) => html`<li><a href="/book/${other}"${other === id && html` aria-current="page"`}><b>${book.pages[other].title.join(' ')}</b>${icon('right')}</a></li>
`)}</ol></section>
${todayCard(context)}
</div></div>`,
  });
}

/** The cover, where a person arrives after choosing their password. */
export async function coverPage(context) {
  const { env, me, book } = context;
  const { tag, kicker, title, lines, foot } = book.cover;
  return inside(context, {
    here: 'The cover',
    at: '/cover',
    look: 'cover',
    body: html`<section class="hero"><div class="words">
<p class="brand">${icon('flower', 1.8)}${wordmark(me.who)}</p>
<p class="tag">${tag}</p>
<p class="label">${kicker}</p>
<h1>${pair(title)}</h1>
<p class="lead">${lines.join(' ')}</p>
<div class="buttons"><a class="button" href="/today">Open today’s page${icon('forward')}</a>
<a class="button quiet" href="/book/${book.order[0]}">${labelOf(book, book.order[0])}</a></div></div>
${plant(me.who)}</section>
<div class="card">${flowerSwitch(await flowerIsOn(env, me.who))}</div>
<p class="promise">${icon('shield')}${foot}</p>`,
  });
}

/** The book's last page, and today's page after Day 180. */
export async function closingPage(context) {
  const { env, me, course, book } = context;
  return inside(context, {
    title: 'The last page',
    at: course.reached > DAYS ? '/today' : '/closing',
    look: 'closing',
    body: html`<section class="hero"><div class="words">
<p class="label">The last page</p>
<h1><em>${whole(book.closing.text)}</em></h1>
<div class="buttons"><a class="button" href="/flower">My 180 days${icon('forward')}</a>
<a class="button quiet" href="/day/180">${icon('left')}Day 180</a></div></div>
${flower({ who: me.who, done: await coloured(env, me.who), label: 'Your flower' })}</section>`,
  });
}
