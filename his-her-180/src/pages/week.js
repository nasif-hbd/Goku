import { dateOf, PHOTO_DAYS, today, WEEKS, weekDays } from '../calendar.js';
import { inline } from '../blocks.js';
import { miniFlower } from '../flower.js';
import { html } from '../html.js';
import { coloured } from '../records.js';
import { foot, page, pager, theFlower, toToday } from './layout.js';

export async function weekPage({ env, now, me, book }, week) {
  if (week > WEEKS) return null;
  const { dates, title: [plain, accent], intro, rows, ask: [together, question] } = book.weeks[week - 1];
  const days = weekDays(week);
  const done = await coloured(env, me.who);
  const current = today(now);

  const circle = (day) => {
    const { short, long } = dateOf(day);
    const isToday = day === current;
    const photo = PHOTO_DAYS.includes(day);
    const says = [`Day ${day}`, long, isToday && 'today', photo && 'photo day', done.has(day) && 'coloured in'].filter(Boolean).join(', ');
    const look = [isToday && 'now', photo && 'photo', done.has(day) && 'on'].filter(Boolean).join(' ');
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
<ol class="circles">${days.map(circle)}</ol>
<dl class="side">${rows.map(([label, text]) => html`<div><dt>${label}</dt><dd>${text}</dd></div>`)}</dl>
<section class="ask"><h2>${together}</h2>
<p class="question">${question}</p>
${miniFlower({ who: me.who, done, days })}</section>
${pager(week > 1 && [`/week/${week - 1}`, `Week ${week - 1}`], week < WEEKS && [`/week/${week + 1}`, `Week ${week + 1}`])}
</main>
${foot(theFlower, toToday)}`,
  });
}
