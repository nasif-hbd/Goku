import { DAYS, days, today } from '../calendar.js';
import { runsLine } from '../daily-parts.js';
import { html, together } from '../html.js';
import { months } from '../months.js';
import { coloured } from '../records.js';
import { inside, when } from './layout.js';
import { half } from './petals.js';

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
<p class="count"><b>${count}</b> <span>${days(count)}</span> <span>coloured in</span> ${runsLine(calendar.done, day)}</p>
<div class="words"><p class="lead">${book.flower.slice(0, 2).join(' ')}</p>
<p>${together(`Day 1 is at the top of the innermost row, and Day ${DAYS} ends the outermost.`)}${day >= 1 && day <= DAYS && ' Today stands out in white.'} A photo day has a round spot.</p>
<p>This is half a flower. Hold your two phones side by side, <span translate="no">his180</span> on the left, and it’s whole.</p>
<p><a class="apart" href="/settings#copy">Save a copy</a></p></div></section>
${months(calendar)}`,
  });
}
