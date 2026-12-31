import { CHAPTERS, DAYS, days } from '../calendar.js';
import { placeOf } from '../pace.js';
import { runsLine } from '../daily-parts.js';
import { flower, partOfFlower } from '../flower.js';
import { html, together } from '../html.js';
import { icon } from '../icons.js';
import { coloured } from '../records.js';
import { chapterOf, datesOfChapter, dayGrid, KEY } from './cards.js';
import { head, inside } from './layout.js';

/** All of a person's days: as their flower, and as six small calendars of thirty. */
export async function flowerPage(context) {
  const { env, me: { who }, course, book } = context;
  const { current, reached, dateOf } = course;
  const going = current !== null;
  const calendar = { ...course, done: await coloured(env, who) };
  const count = calendar.done.size;

  const card = (chapter) => html`<section class="card chapter${going && chapterOf(current) === chapter && ' now'}">
<p class="row small"><span class="caps">Days ${chapter.first} to ${chapter.last}</span> <span>${datesOfChapter(course, chapter)}</span></p>
<div class="row"><h2>${chapter.name}</h2>${partOfFlower(who, chapter.first)}</div>
${dayGrid(chapter, calendar)}</section>
`;

  return inside(context, {
    title: 'My 180 days',
    at: '/flower',
    look: 'all-days',
    body: html`${head({
      kicker: together(`${dateOf(1).long} to ${dateOf(DAYS).long}`),
      title: html`<h1>One day at a time.</h1>`,
      under: book.flower.slice(0, 2).join(' '),
      beside: html`<a class="button quiet" href="/settings#copy">${icon('file')}Save a copy</a>`,
    })}
<section class="panel whole"><div><h2>One dot for every day.</h2>
<p>The stem is Days 1 to 30, the leaves are Days 31 to 60, and each petal is thirty more. A photo day has a ring around it${going && ', and today has a dark one'}.</p>
<p class="big">${count} <small>${days(count)} coloured in</small></p>
${runsLine(calendar.done, reached)}
<p>${placeOf(course)} <a class="onward" href="/plan">Start and pause</a></p></div>
${flower({ who, done: calendar.done, current, link: true, numbers: true })}</section>
<div class="chapters">${CHAPTERS.map(card)}</div>
${KEY}`,
  });
}
