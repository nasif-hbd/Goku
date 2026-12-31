// All days by their date, as one calendar for each month. The first look has thirty days at a time instead, in src/pages/cards.js.

import { DAYS, dateOf, lookOf, saysOf } from './calendar.js';
import { html } from './html.js';

/** The first letters of the days of a week, which begins on a Friday like the weeks of the books. */
const WEEKDAYS = html`<p class="weekdays" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7].map((day) => html`<span>${dateOf(day).short[0]}</span>`)}</p>`;
const column = (real) => ((real - 1) % 7 + 7) % 7 + 1;

/** A month. The first date stands below its weekday. In between can be some on which the days stood still. */
function month(all, now) {
  const { month: name } = dateOf(all[0][0]);
  return html`<section class="month"><h3>${name}</h3>
${WEEKDAYS}
<ol>${all.map(([date, day], i) => html`<li${i === 0 && column(date) !== 1 && html` class="from-${column(date)}"`}>${day
    ? html`<a class="cell ${lookOf(day, now)}" href="/day/${day}" aria-label="${dateOf(date).date} ${name}, ${saysOf(day, now)}">${dateOf(date).date}</a>`
    : html`<span class="cell paused" aria-hidden="true">${dateOf(date).date}</span>`}</li>`)}</ol></section>
`;
}

/** `now` has somebody's `course` beside what src/calendar.js needs to know. */
export function months(now) {
  const { course } = now;
  const days = new Map(Array.from({ length: DAYS }, (_, i) => [course.realDay(i + 1), i + 1]));
  const [first, last] = [course.realDay(1), course.realDay(DAYS)];
  const all = Array.from({ length: last - first + 1 }, (_, i) => [first + i, days.get(first + i)]);
  const parts = [...Map.groupBy(all, ([real]) => `${dateOf(real).year} ${dateOf(real).month}`).values()];
  return html`<section class="months"><h2>Find a day by its date</h2>
${parts.filter((some) => some.some(([, day]) => day)).map((some) => month(some, now))}</section>`;
}
