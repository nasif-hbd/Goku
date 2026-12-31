import { DAYS, days } from '../calendar.js';
import { runsLine } from '../daily-parts.js';
import { html, together } from '../html.js';
import { months } from '../months.js';
import { placeOf } from '../pace.js';
import { coloured } from '../records.js';
import { count, inside, when } from './layout.js';
import { tiles } from './numbers.js';

/** All of a person's days: as the tiles of the number 180, and by their date. */
export async function flowerPage(context) {
  const { env, me: { who }, course, book } = context;
  const { current, reached } = course;
  const calendar = { reached, current, done: await coloured(env, who) };
  const { size } = calendar.done;
  return inside(context, {
    title: 'My 180 days',
    at: '/flower',
    look: 'all-days',
    stage: html`${when(together(`${DAYS} days`))}
${count(size, days(size), false, runsLine(calendar.done, reached))}
${tiles(who, { ...calendar, links: true })}`,
    body: html`<div class="words"><p class="lead">${book.flower.slice(0, 2).join(' ')}</p>
<p>${together('Day 1 is at the bottom left.')} The number fills from there, and the coffee gets stronger day by day.${current !== null && ' Today has a ring around it.'} A photo day has a small hole.</p>
<p>${placeOf(course)}</p>
<p><a class="apart" href="/plan">Start and pause</a> <a class="apart" href="/settings#copy">Save a copy</a></p></div>
${months({ course, ...calendar })}`,
  });
}
