// The cards that several pages have.

import { CHAPTERS, dateOf, DAYS, days, PHOTO_DAYS, today } from '../calendar.js';
import { saysOf } from '../flower.js';
import { html, together } from '../html.js';
import { icon } from '../icons.js';
import { entryOf, sectionsOf } from '../parts.js';

// Days

/** The classes of a day in a calendar. `here` is the day whose page it is. */
export const lookOf = (day, { today: current, done, here }) =>
  ['cell', day === here && 'here', day === current && 'now', day > current && 'later', PHOTO_DAYS.includes(day) && 'photo', done.has(day) && 'on']
    .filter(Boolean).join(' ');

/** A day to tap. `now` says which are coloured in, which is today's and whose page this is. */
export const cell = (day, now, inside) =>
  html`<li><a class="${lookOf(day, now)}" href="/day/${day}" aria-label="${saysOf(day, now)}">${inside}</a></li>`;

/** Thirty of them, in the order in which the flower grows. */
export const dayGrid = ({ first, last }, now) =>
  html`<ol class="days">${Array.from({ length: last - first + 1 }, (_, i) => cell(first + i, now, first + i))}</ol>`;

export const chapterOf = (day) => CHAPTERS.find(({ last }) => day <= last);

/** "1 to 30 January", or "31 January to 1 March". */
export function datesOf({ first, last }) {
  const [from, to] = [dateOf(first), dateOf(last)];
  return together(`${from.date}${from.month === to.month ? '' : ` ${from.month}`} to ${to.date} ${to.month}`);
}

export const KEY = html`<p class="key" aria-hidden="true"><span class="on">Coloured in</span> <span class="photo">Photo day</span> <span>Still open</span></p>`;

/** The thirty days around the one whose page it is. */
export function monthCard(now) {
  const chapter = chapterOf(now.here ?? 1);
  return html`<section class="card month"><div class="row"><h2>${chapter.name}</h2><a class="round" href="/flower" aria-label="My 180 days">${icon('out')}</a></div>
<p class="row small"><span class="caps">Days ${chapter.first} to ${chapter.last}</span> <span>${datesOf(chapter)}</span></p>
${dayGrid(chapter, now)}
${KEY}</section>`;
}

// Words on a green card

const green = (title, line) => html`<section class="quote"><h2>${title}</h2>
<p class="says">${line}</p>
${icon('flower')}</section>`;

/** What a week asks them to talk about. */
export const askCard = ([title, question]) => green(title, question);

/** The way back from the book to the day. */
export function todayCard({ now, book }) {
  const day = today(now);
  const [title, line] = day < 1 ? ['Before Day 1', `${1 - day} ${days(1 - day)} to go`]
    : day > DAYS ? [`After Day ${DAYS}`, 'The last page'] : [`Today, Day ${day}`, book.days[day - 1].title];
  return green(title, html`<a href="/today">${line}</a>`);
}

// Pages of the book

const pageCard = ({ id, art, label, line }, i) => html`<li><a href="${id === 'cover' ? '/cover' : `/book/${id}`}"><span class="square">${icon(art)}</span><small aria-hidden="true">${String(i + 1).padStart(2, '0')}</small>
<b>${label}</b>${line.replace(/\.$/, '') !== label && html` <span class="line">${line}</span>`}${icon('out')}</a></li>
`;

/** Every page that the book's list has, and its cover. */
export const allCards = (book) =>
  html`<ul class="cards">${[...book.contents.items.map(([, id]) => entryOf(book, id)), { id: 'cover', art: 'flower', label: 'The cover', line: book.cover.title.join(' ') }].map(pageCard)}</ul>`;

/** Those of the menu, at the end of the day's page. */
export const sectionCards = (book) => html`<section class="more-pages"><p class="caps">Your book</p>
<div class="row"><h2>Read more about it.</h2><a class="more" href="/book">All pages${icon('forward')}</a></div>
<ul class="cards">${sectionsOf(book).map(pageCard)}</ul></section>`;
