import { DAYS, today } from '../calendar.js';
import { flower } from '../flower.js';
import { html } from '../html.js';
import { marks } from '../records.js';
import { doneDays } from './day.js';
import { foot, page, toToday } from './layout.js';

/** A person's own flower: the way to every other page. */
export async function flowerPage({ env, now, me, book }) {
  const day = today(now);
  const done = doneDays(await marks(env, me.who));
  // Colouring today in hides its dark dot. No later day can be coloured in, so it is then the last one.
  const find = done.has(day) ? 'Today is the last one coloured in.' : 'Today is the dark one.';
  return page({
    title: 'Your flower',
    who: me.who,
    look: 'a-flower',
    body: html`<main class="wrap">
<h1 class="hide">Your flower</h1>
${flower({ who: me.who, done, today: day, link: true, numbers: true })}
<div>
<p class="caption">${book.flower.slice(0, 2).join(' ')} Photo days have a thicker ring.${day >= 1 && day <= DAYS && ` ${find}`}</p>
<ul class="list">
<li><a href="/">Both flowers</a></li>
<li><a href="/book">Find a page</a></li>
<li><a href="/book#weeks">Find a week</a></li>
<li><a href="/notes">Your notes</a></li>
<li><a href="/settings">Settings</a></li>
</ul>
</div>
</main>
${foot(html`<a href="/book">Find a page</a>`, toToday)}`,
  });
}
