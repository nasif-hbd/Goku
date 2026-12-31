// All days by their date, as six calendars. The first look has a calendar of one month instead, in src/pages/cards.js.

import { DAYS, dateOf, lookOf, saysOf } from './calendar.js';
import { html } from './html.js';

/** The days of each month, as [name, days]. */
const MONTHS = [...Map.groupBy(Array.from({ length: DAYS }, (_, i) => i + 1), (day) => dateOf(day).month)];
/** The first letters of the days of a week, which begins on a Friday like the weeks of the books. */
const WEEKDAYS = html`<p class="weekdays" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7].map((day) => html`<span>${dateOf(day).short[0]}</span>`)}</p>`;

/** A month. The first day stands below its weekday; every month but January begins within a week. */
const month = ([name, all], now) => html`<section class="month"><h3>${name}</h3>
${WEEKDAYS}
<ol>${all.map((day, i) => html`<li${i === 0 && day % 7 !== 1 && html` class="from-${(day - 1) % 7 + 1}"`}><a class="cell ${lookOf(day, now)}" href="/day/${day}" aria-label="${dateOf(day).date} ${name}, ${saysOf(day, now)}">${dateOf(day).date}</a></li>`)}</ol></section>
`;

export const months = (now) => html`<section class="months"><h2>Find a day by its date</h2>
${MONTHS.map((one) => month(one, now))}</section>`;
