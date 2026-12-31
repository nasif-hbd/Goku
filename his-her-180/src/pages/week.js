import { moreOf, WEEKS, weekDays } from '../calendar.js';
import { weekAsPrinted, weekDates } from '../course.js';
import { inline } from '../blocks.js';
import { miniFlower } from '../flower.js';
import { html } from '../html.js';
import { icon } from '../icons.js';
import { coloured } from '../records.js';
import { askCard, lookOf } from './cards.js';
import { head, inside, pager } from './layout.js';

/** For the four rows that every week has. */
const ART = ['sparkles', 'dumbbell', 'footprints', 'brain'];

export async function weekPage(context, week) {
  if (week > WEEKS) return null;
  const { env, me: { who }, course, book } = context;
  const { title: [plain, accent], intro, rows, ask } = book.weeks[week - 1];
  const all = weekDays(week);
  const calendar = { ...course, done: await coloured(env, who) };

  const row = (day) => {
    const { date, month, weekday } = course.dateOf(day);
    const more = moreOf(day, calendar);
    return html`<li><a class="${lookOf(day, calendar)}" href="/day/${day}"><span class="date"><b>${date}</b> <small>${month.slice(0, 3)}</small></span>
<span><b>${book.days[day - 1].title}</b> <small>${weekday}, Day ${day}${more && html`<span class="hide">${more}</span>`}</small></span>${icon('right')}</a></li>
`;
  };

  return inside(context, {
    title: `Week ${week}`,
    at: `/week/${week}`,
    look: 'a-week',
    body: html`${head({
      kicker: html`Week ${week}, ${weekDates(course, week)}`,
      title: html`<h1>${plain} <em>${accent}</em></h1>`,
      under: weekAsPrinted(course, week),
      beside: pager(week > 1 && [`/week/${week - 1}`, `Week ${week - 1}`], week < WEEKS && [`/week/${week + 1}`, `Week ${week + 1}`]),
    })}
<div class="panel"><p class="lead">${inline(intro)}</p>
${miniFlower({ who, done: calendar.done, days: all })}</div>
<div class="columns"><div>
<section class="card"><p class="caps">Day by day</p>
<h2>${all.length === 7 ? 'Seven' : 'The last five'} days</h2>
<ol class="entries">${all.map(row)}</ol></section>
</div><div>
<section class="card"><p class="caps">All week</p>
<h2>What it’s made of</h2>
<dl class="shelf">${rows.map(([label, text], i) => html`<div><dt><span class="square">${icon(ART[i])}</span>${label}</dt><dd>${text}</dd></div>
`)}</dl></section>
${askCard(ask)}
</div></div>`,
  });
}
