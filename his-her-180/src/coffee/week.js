import { lookOf, moreOf, WEEKS, weekDays } from '../calendar.js';
import { weekAsPrinted, weekDates } from '../course.js';
import { inline } from '../blocks.js';
import { html, together } from '../html.js';
import { coloured } from '../records.js';
import { inside, ways, when } from './layout.js';
import { number } from './numbers.js';

/** A week: the numbers of its days, their titles, and what it's made of. */
export async function weekPage(context, week) {
  if (week > WEEKS) return null;
  const { env, me: { who }, course, book } = context;
  const { title, intro, rows, ask: [heading, question] } = book.weeks[week - 1];
  const calendar = { ...course, done: await coloured(env, who) };

  const big = (day) => html`<li><a class="${lookOf(day, calendar)}" href="/day/${day}" tabindex="-1">${number(day, who, { day })}<span>${day === course.current ? 'Today' : course.dateOf(day).short}</span></a></li>
`;
  const long = (day) => {
    const more = moreOf(day, calendar);
    return html`<li><a class="long ${lookOf(day, calendar)}" href="/day/${day}"><b>${book.days[day - 1].title}</b> <span>${course.dateOf(day).weekday}, ${together(`Day ${day}`)}${more && html`<span class="hide">${more}</span>`}</span></a></li>
`;
  };

  return inside(context, {
    title: `Week ${week}`,
    at: `/week/${week}`,
    look: 'a-week',
    // The list on the white has the same days with their titles, so a screen reader and the Tab key only find them there.
    stage: html`${when(together(`Week ${week}`), together(weekDates(course, week)))}
<ol class="seven" aria-hidden="true">${weekDays(week).map(big)}</ol>`,
    body: html`<div class="words"><h2>${title.join(' ')}</h2>
<p>${inline(intro)}</p>${weekAsPrinted(course, week) && html`
<p class="small">${weekAsPrinted(course, week)}</p>`}</div>
<ol class="longs">${weekDays(week).map(long)}</ol>
<dl class="four">${rows.map(([label, text]) => html`<div><dt>${label}</dt><dd>${text}</dd></div>
`)}</dl>
<section class="talk"><h2>${heading}</h2>
<p>${question}</p></section>
${ways(week > 1 && [`/week/${week - 1}`, `Week ${week - 1}`], week < WEEKS && [`/week/${week + 1}`, `Week ${week + 1}`])}`,
  });
}
