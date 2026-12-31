// The pages anyone can open. They must never show names, book text, ticks or notes.

import { days } from '../calendar.js';
import { wordmark } from '../document.js';
import { html, together } from '../html.js';
import { standing } from '../pace.js';
import { openFlowers } from '../records.js';
import { outside } from './layout.js';
import { sign, tiles } from './numbers.js';

/** One person's number. How many days there are is only to be heard: two numbers side by side would be a score. */
const person = (who, done, drawing) => html`<div class="person ${who}">${drawing}
<p>${wordmark(who)} ${done
  ? html`<span class="hide">${done.size} ${days(done.size)} coloured in</span>` : html`<span>Kept private</span>`}</p></div>
`;

export async function openPage({ env, now, me, course }) {
  const { his, her } = await openFlowers(env, now);
  const [large, small, line] = standing(course);
  // While nobody shows any days both numbers are full, as on a cover.
  const drawn = (who, one) => (his || her ? tiles(who, { ...one?.course, done: one?.done ?? null }) : tiles(who));
  return outside({
    look: 'both',
    body: html`${person('his', his?.done, drawn('his', his))}${person('her', her?.done, drawn('her', her))}<div class="now"><h1>${together(`${large} ${small}`)}</h1>
<p>${together(line)}</p></div>
<a class="button" href="${me ? '/today' : '/login'}">${me ? 'Open today’s page' : 'Log in'}</a>`,
  });
}

/** The two parts of a page that has only something to say or to ask: the sign of the site, and the words. */
export const saying = (title, body) => html`<div class="stage">${sign()}</div>
<div class="page"><h1>${title}</h1>
${body}</div>`;

/** Such a page: see src/messages.js. */
export const message = ({ title, says, body, passwords }) => outside({ title, look: 'message', passwords, body: saying(says, body) });
