import { DAYS, today } from '../calendar.js';
import { flower } from '../flower.js';
import { html } from '../html.js';
import { icon } from '../icons.js';
import { coloured } from '../records.js';
import { foot, page, toPages, toToday } from './layout.js';

const RING = { his: 'yellow', her: 'pink' };

const WAYS = [
  ['/', 'flower', 'Both flowers'], ['/book', 'book', 'Find a page'], ['/book#weeks', 'calendar', 'Find a week'],
  ['/notes', 'notes', 'Your notes'], ['/settings', 'settings', 'Settings'],
];

/** A person's own flower: the way to every other page. */
export async function flowerPage({ env, now, me, book }) {
  const day = today(now);
  const done = await coloured(env, me.who);
  return page({
    title: 'Your flower',
    who: me.who,
    look: 'dark a-flower',
    body: html`<main class="wrap">
<h1 class="hide">Your flower</h1>
${flower({ who: me.who, done, today: day, link: true, numbers: true })}
<div>
<p class="caption">${book.flower.slice(0, 2).join(' ')} Photo days have a ${RING[me.who]} ring${day >= 1 && day <= DAYS && ', today has a white one'}.</p>
<ul class="list">${WAYS.map(([to, art, label]) => html`<li><a href="${to}">${icon(art)}${label}</a></li>
`)}</ul>
</div>
</main>
${foot(toPages, toToday)}`,
  });
}
