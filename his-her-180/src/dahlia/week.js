import { lookOf, moreOf, WEEKS, weekDays } from '../calendar.js';
import { weekAsPrinted, weekDates } from '../course.js';
import { inline } from '../blocks.js';
import { html, together } from '../html.js';
import { coloured } from '../records.js';
import { inside, ways, when } from './layout.js';
import { emblem } from './petals.js';

/** A week: its days as petals that lie one below the other, and what it's made of. */
export async function weekPage(context, week) {
  if (week > WEEKS) return null;
  const { env, me: { who }, course, book } = context;
  const { title, intro, rows, ask: [heading, question] } = book.weeks[week - 1];
  const calendar = { ...course, done: await coloured(env, who) };

  const petal = (day) => {
    const more = moreOf(day, calendar);
    return html`<li><a class="long ${lookOf(day, calendar)}" href="/day/${day}"><b>${book.days[day - 1].title}</b> <span>${course.dateOf(day).weekday}, ${together(`Day ${day}`)}${more && html`<span class="hide">${more}</span>`}</span></a></li>
`;
  };

  return inside(context, {
    title: `Week ${week}`,
    at: `/week/${week}`,
    look: 'a-week',
    body: html`<section class="stage">
${when(together(`Week ${week}`), together(weekDates(course, week)))}
<div class="words"><h2>${title.join(' ')}</h2>
<p>${inline(intro)}</p>${weekAsPrinted(course, week) && html`
<p class="small">${weekAsPrinted(course, week)}</p>`}</div>
<ol class="petals">${weekDays(week).map(petal)}</ol></section>
<dl class="four">${rows.map(([label, text]) => html`<div><dt>${label}</dt><dd>${text}</dd></div>
`)}</dl>
<section class="talk">${emblem(true)}<h2>${heading}</h2>
<p>${question}</p></section>
${ways(week > 1 && [`/week/${week - 1}`, `Week ${week - 1}`], week < WEEKS && [`/week/${week + 1}`, `Week ${week + 1}`])}`,
  });
}
