import { dateOf, PHOTO_DAYS, today, WEEKS, weekDays } from '../calendar.js';
import { inline } from '../blocks.js';
import { html } from '../html.js';
import { bloom } from '../icons.js';
import { marks } from '../records.js';
import { doneDays } from './day.js';
import { foot, page, pager, theFlower, toToday } from './layout.js';

export async function weekPage({ env, now, me, book }, week) {
  if (week > WEEKS) return null;
  const { dates, title: [plain, accent], intro, rows, ask: [together, question] } = book.weeks[week - 1];
  const done = doneDays(await marks(env, me.who));
  const current = today(now);

  const circle = (day) => {
    const { short, long } = dateOf(day);
    const now = day === current;
    const photo = PHOTO_DAYS.includes(day);
    const says = [`Day ${day}`, long, now && 'today', photo && 'photo day', done.has(day) && 'coloured in'].filter(Boolean).join(', ');
    const look = [now && 'now', photo && 'photo', done.has(day) && 'on'].filter(Boolean).join(' ');
    return html`<li><span aria-hidden="true">${short}</span><a class="${look}" href="/day/${day}" aria-label="${says}">${day}</a></li>`;
  };

  return page({
    title: `Week ${week}`,
    who: me.who,
    look: 'dark a-week',
    body: html`<main class="wrap">
<p class="kicker"><span>Week ${week}</span> <span>${dates}</span></p>
<h1>${plain} <em>${accent}</em></h1>
<p class="intro">${inline(intro)}</p>
<ol class="circles">${weekDays(week).map(circle)}</ol>
<dl class="side">${rows.map(([label, text]) => html`<div><dt>${label}</dt><dd>${text}</dd></div>`)}</dl>
<h2>${together}</h2>
<p class="question">${question}</p>
${pager(week > 1 && [`/week/${week - 1}`, `Week ${week - 1}`], week < WEEKS && [`/week/${week + 1}`, `Week ${week + 1}`])}
</main>
${bloom()}
${foot(theFlower, toToday)}`,
  });
}
