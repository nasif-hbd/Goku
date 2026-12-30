// The pages anyone can open. They must never show names, book text, ticks or notes.

import { DAYS, dateOf, days, today } from '../calendar.js';
import { wordmark } from '../document.js';
import { flower, garden } from '../flower.js';
import { html, together } from '../html.js';
import { icon } from '../icons.js';
import { openFlowers } from '../records.js';
import { outside } from './layout.js';

function headline(day) {
  if (day < 1) return html`<h1>${1 - day} ${days(1 - day)} <em>to go</em></h1>
<p class="lead">Day 1 is ${together(dateOf(1).long)}.</p>`;
  if (day > DAYS) return html`<h1>Day ${DAYS} <em>was ${together(dateOf(DAYS).long)}</em></h1>`;
  return html`<h1>Day ${day} <em>${together(dateOf(day).long)}</em></h1>`;
}

function shown(who, done, day) {
  const label = done ? `${who}180, ${done.size} ${days(done.size)} coloured in` : `${who}180, kept private`;
  return html`<figure class="card ${who}">
${flower({ who, done, today: day, label })}
<figcaption>${wordmark(who)}${!done && html` <span>${icon('lock')}Kept private</span>`}</figcaption>
</figure>`;
}

export async function openPage({ env, now, me }) {
  const day = today(now);
  const open = await openFlowers(env);
  return outside({
    look: 'both',
    body: html`<div class="words">
${headline(day)}
<a class="button" href="${me ? '/today' : '/login'}">${me ? 'Open today’s page' : 'Log in'}${icon('forward')}</a>
</div>
<div class="flowers">
${shown('his', open.his, day)}
${shown('her', open.her, day)}
</div>`,
  });
}

/** A page that has only something to say: see src/messages.js. */
export const message = ({ title, says, body, passwords }) => outside({
  title,
  look: 'message',
  passwords,
  body: html`<div class="words"><h1>${says}</h1>
${body}</div>
${garden}`,
});
