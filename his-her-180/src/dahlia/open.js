// The pages anyone can open. They must never show names, book text, ticks or notes.

import { days } from '../calendar.js';
import { wordmark } from '../document.js';
import { html, together } from '../html.js';
import { standing } from '../pace.js';
import { openFlowers } from '../records.js';
import { outside } from './layout.js';
import { dahlia } from './petals.js';

/** How many days there are is only to be heard. Two numbers side by side would be a score. */
const half = (who, open) => html`<p class="${who}">${wordmark(who)} ${open
  ? html`<span class="hide">${open.done.size} ${days(open.done.size)} coloured in</span>` : html`<span>Kept private</span>`}</p>
`;

export async function openPage({ env, now, me, course }) {
  const { his, her } = await openFlowers(env, now);
  const [left, right, line] = standing(course); // the two big words around the flower, and the line below it
  return outside({
    look: typeof left === 'string' && left !== 'Day' ? 'both before' : 'both',
    body: html`<h1><span>${left}</span> <span>${right}</span></h1>
${dahlia({ his, her })}
<div class="whose">${half('his', his)}${half('her', her)}</div>
<p class="then">${together(line)}</p>
<a class="button" href="${me ? '/today' : '/login'}">${me ? 'Open today’s page' : 'Log in'}</a>`,
  });
}

/** A page that has only something to say: see src/messages.js. */
export const message = ({ title, says, body, passwords }) => outside({
  title,
  look: 'message',
  passwords,
  body: html`<div class="words"><h1>${says}</h1>
${body}</div>
${dahlia()}`,
});
