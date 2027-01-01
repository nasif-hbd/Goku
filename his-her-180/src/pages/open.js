// The pages anyone can open. They must never show names, book text, ticks or notes.

import { days } from '../calendar.js';
import { wordmark } from '../document.js';
import { html, together } from '../html.js';
import { icon } from '../icons.js';
import { standing } from '../pace.js';
import { openFlowers } from '../records.js';
import { outside } from './layout.js';

function headline(course) {
  const [large, small, line] = standing(course);
  return html`<h1>${large} <em>${small}</em></h1>
<p class="lead">${together(line)}</p>`;
}

function shown({ drawing: { flower } }, who, open) {
  const { done = null, course } = open ?? {};
  const label = done ? `${who}180, ${done.size} ${days(done.size)} coloured in` : `${who}180, kept private`;
  return html`<figure class="card ${who}">
${flower({ who, done, current: course?.current, label, again: who === 'her' })}
<figcaption>${wordmark(who)}${!done && html` <span>${icon('lock')}Kept private</span>`}</figcaption>
</figure>`;
}

export async function openPage({ env, now, me, course, skin }) {
  const open = await openFlowers(env, now);
  return outside(skin, {
    look: 'both',
    body: html`<div class="words">
${headline(course)}
<a class="button" href="${me ? '/today' : '/login'}">${me ? 'Open today’s page' : 'Log in'}${icon('forward')}</a>
</div>
<div class="flowers">
${shown(skin, 'his', open.his)}
${shown(skin, 'her', open.her)}
</div>`,
  });
}

/** A page that has only something to say: see src/messages.js. */
export const message = (skin, { title, says, body, passwords }) => outside(skin, {
  title,
  look: 'message',
  passwords,
  body: html`<div class="words"><h1>${says}</h1>
${body}</div>
${skin.drawing.garden}`,
});
