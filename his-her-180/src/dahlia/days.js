import { DAYS, dateOf, days, saysOf, today } from '../calendar.js';
import { html, together } from '../html.js';
import { coloured } from '../records.js';
import { inside, when } from './layout.js';
import { half, lookOf } from './petals.js';

/** The days of each month, as [name, days]. */
const MONTHS = [...Map.groupBy(Array.from({ length: DAYS }, (_, i) => i + 1), (day) => dateOf(day).month)];
/** The first letters of the days of a week, which begins on a Friday like the weeks of the books. */
const WEEKDAYS = html`<p class="weekdays" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7].map((day) => html`<span>${dateOf(day).short[0]}</span>`)}</p>`;

/** A month as a calendar. The first day stands below its weekday; every month but January begins within a week. */
const month = ([name, all], now) => html`<section class="month"><h3>${name}</h3>
${WEEKDAYS}
<ol>${all.map((day, i) => html`<li${i === 0 && day % 7 !== 1 && html` class="from-${(day - 1) % 7 + 1}"`}><a class="cell ${lookOf(day, now)}" href="/day/${day}" aria-label="${dateOf(day).date} ${name}, ${saysOf(day, now)}">${dateOf(day).date}</a></li>`)}</ol></section>
`;

/** All of a person's days: as their half of the flower, and by their date. */
export async function flowerPage(context) {
  const { env, now, me: { who }, book } = context;
  const day = today(now);
  const calendar = { today: day, done: await coloured(env, who) };
  const count = calendar.done.size;
  return inside(context, {
    title: 'My 180 days',
    at: '/flower',
    look: 'all-days',
    body: html`<section class="stage">
${when(html`<span>${DAYS}</span> <span>days</span>`)}
${half(who, { ...calendar, links: true })}
<p class="count"><b>${count}</b> <span>${days(count)}</span> <span>coloured in</span></p>
<div class="words"><p class="lead">${book.flower.slice(0, 2).join(' ')}</p>
<p>${together(`Day 1 is at the top of the innermost row, and Day ${DAYS} ends the outermost.`)}${day >= 1 && day <= DAYS && ' Today stands out in white.'} A photo day has a round spot.</p>
<p>This is half a flower. Hold your two phones side by side, <span translate="no">his180</span> on the left, and it’s whole.</p>
<p><a class="apart" href="/settings#copy">Save a copy</a></p></div></section>
<section class="months"><h2>Find a day by its date</h2>
${MONTHS.map((one) => month(one, calendar))}</section>`,
  });
}
