// The pages anyone can open. They must never show names, book text, ticks or notes.

import { days } from '../calendar.js';
import { wordmark } from '../document.js';
import { flower, garden } from '../flower.js';
import { html, together } from '../html.js';
import { standing } from '../pace.js';
import { openFlowers } from '../records.js';
import { outside } from './layout.js';

/** Before Day 1 the accent line is "to go", and the date stands below it. Later the date itself is the accent. */
function headline(course) {
  const [large, small, line] = standing(course);
  return small === 'to go' ? html`<h1>${together(large)} <em>${small}</em></h1>
<p>${together(line)}</p>` : html`<h1>${together(`${large} ${small}`)} <em>${together(line)}</em></h1>`;
}

/** Two numbers side by side would be a score, so how many days there are is only to be heard. */
const shown = (who, open) => html`<figure class="${who}">${flower({ who, done: open?.done ?? null, current: open?.course.current, label: `The flower of ${who}180` })}
<figcaption>${wordmark(who)} ${open ? html`<span class="hide">${open.done.size} ${days(open.done.size)} coloured in</span>` : html`<span>Kept private</span>`}</figcaption></figure>
`;

export async function openPage({ env, now, me, course }) {
  const { his, her } = await openFlowers(env, now);
  return outside({
    look: 'both',
    body: html`<div class="words wrap">${headline(course)}
<a class="button" href="${me ? '/today' : '/login'}">${me ? 'Open today’s page' : 'Log in'}</a></div>
<div class="flowers">${shown('his', his)}${shown('her', her)}</div>`,
  });
}

/** A page that has only something to say: see src/messages.js. */
export const message = ({ title, says, body, passwords }) => outside({
  title,
  look: 'message',
  passwords,
  body: html`<div class="wrap stand"><h1>${says}</h1>
${body}
${garden}</div>`,
});
