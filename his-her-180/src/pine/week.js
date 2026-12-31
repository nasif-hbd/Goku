import { lookOf, PHOTO_DAYS, WEEKS, weekDays } from '../calendar.js';
import { inline } from '../blocks.js';
import { weekAsPrinted, weekDates } from '../course.js';
import { miniFlower } from '../flower.js';
import { html, together } from '../html.js';
import { coloured } from '../records.js';
import { inside, pager, theFlower, toMore, toToday } from './layout.js';

export async function weekPage(context, week) {
  if (week > WEEKS) return null;
  const { env, me: { who }, course, book } = context;
  const { title: [plain, accent], intro, rows, ask: [heading, question] } = book.weeks[week - 1];
  const all = weekDays(week);
  const done = await coloured(env, who);

  const circle = (day) => {
    const { short, long } = course.dateOf(day);
    const says = [`Day ${day}`, long, day === course.current && 'today', PHOTO_DAYS.includes(day) && 'photo day', done.has(day) && 'coloured in'].filter(Boolean).join(', ');
    return html`<li><span aria-hidden="true">${short}</span><a class="${lookOf(day, { ...course, done })}" href="/day/${day}" aria-label="${says}">${day}</a></li>`;
  };

  return inside(context, {
    title: `Week ${week}`,
    look: 'a-week',
    body: html`<div class="wrap stand"><p class="kicker"><span>${together(`Week ${week}`)}</span> <span>${together(weekDates(course, week))}</span></p>
<h1>${plain} <em>${accent}</em></h1>
<p class="intro">${inline(intro)}</p>${weekAsPrinted(course, week) && html`
<p class="small">${weekAsPrinted(course, week)}</p>`}
<ol class="circles">${all.map(circle)}</ol>
<dl class="side">${rows.map(([label, text]) => html`<div><dt>${label}</dt><dd>${text}</dd></div>`)}</dl>
<section class="ask"><h2>${heading}</h2>
<p class="talk">${question}</p>
${miniFlower({ who, done, days: all })}</section>
${pager(week > 1 && [`/week/${week - 1}`, `Week ${week - 1}`], week < WEEKS && [`/week/${week + 1}`, `Week ${week + 1}`])}</div>`,
    links: [theFlower, toToday, toMore],
  });
}
