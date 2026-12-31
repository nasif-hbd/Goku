// The pages of a book that aren't days or weeks.

import { DAYS, days, weekDays, weekOf } from '../calendar.js';
import { blocksOf } from '../blocks.js';
import { whole, wordmark } from '../document.js';
import { flower, plant } from '../flower.js';
import { flowerSwitch } from '../forms.js';
import { html, together } from '../html.js';
import { icon } from '../icons.js';
import { labelOf } from '../parts.js';
import { coloured, flowerIsOn, note } from '../records.js';
import { inside, pager, theFlower, toMore, top, toToday } from './layout.js';

/** The list of everything: the pages of the book, and its weeks below a band of their own. */
export async function contentsPage(context) {
  const { me: { who }, course, book: { contents, weekList, weeks } } = context;
  const current = course.reached <= DAYS && weekOf(course.reached);
  return inside(context, {
    title: 'Find a page',
    look: 'contents',
    band: top({ ...contents, who, look: 'in-line' }),
    body: html`<ul class="list">${contents.items.map(([label, id]) => html`<li><a href="/book/${id}">${label}</a></li>
`)}<li><a href="/cover">The cover</a></li></ul></div>
${top({ ...weekList, who, look: 'in-line', level: 2, id: 'weeks' })}
<div class="wrap page"><ul class="list weeks">${weeks.map(({ title }, i) => html`<li><a href="/week/${i + 1}"${i + 1 === current && html` class="now" aria-current="true"`}><b>${i + 1}.</b> ${title.join(' ')} <span>${together(`Day ${weekDays(i + 1)[0]}`)}</span></a></li>
`)}</ul>`,
    links: [theFlower, toToday, toMore],
  });
}

/** One page of the book. */
export async function bookPage(context, id) {
  const { env, me: { who }, course, book } = context;
  if (!Object.hasOwn(book.pages, id)) return null;
  const { kicker, title, blocks } = book.pages[id];
  const saved = blocks.some((block) => block.t === 'fill') ? await note(env, who, id) : null;
  const at = book.order.indexOf(id);
  const neighbour = (other) => [`/book/${other}`, book.pages[other].title.join(' ')];
  return inside(context, {
    title: title.join(' '),
    look: 'a-page',
    band: top({ who, kicker: together(kicker), title }),
    body: html`<div class="reading">${blocksOf(blocks, { days: book.days, course, page: id, saved })}</div>
${pager(at ? neighbour(book.order[at - 1]) : ['/cover', 'The cover'], at < book.order.length - 1 ? neighbour(book.order[at + 1]) : ['/week/1', 'Week 1'])}`,
    links: [theFlower, toToday, toMore],
  });
}

/** The cover, where a person arrives after choosing their password. */
export async function coverPage(context) {
  const { env, me: { who }, book } = context;
  const { tag, kicker, title: [plain, accent], lines, foot } = book.cover;
  return inside(context, {
    look: 'cover',
    isCover: true,
    body: html`<div class="wrap stand"><div class="logo"><span>${icon('flower')}</span><p class="brand">${wordmark(who)}</p>
<p>${tag}</p></div>
<p class="kicker">${kicker}</p>
<h1>${plain} <em>${accent}</em></h1>
<div class="begin"><p class="intro">${lines.join(' ')}</p>
<a class="button" href="/today">Open today’s page</a>
${plant(who)}</div>
<div class="card">${flowerSwitch(await flowerIsOn(env, who))}</div>
<p class="last">${icon('shield')}${foot}</p></div>`,
    links: [theFlower, html`<a href="/book/${book.order[0]}">${labelOf(book, book.order[0])}</a>`, toMore],
  });
}

/** The book's last page, and today's page after Day 180. */
export async function closingPage(context) {
  const { env, me: { who }, book } = context;
  const done = await coloured(env, who);
  return inside(context, {
    title: 'The last page',
    look: 'closing',
    body: html`<div class="wrap stand"><h1><em>${whole(book.closing.text)}</em></h1>
${flower({ who, done, label: `Your flower, ${done.size} ${days(done.size)} coloured in` })}</div>`,
    links: [theFlower, html`<a href="/day/${DAYS}">Day ${DAYS}</a>`, toMore],
  });
}
