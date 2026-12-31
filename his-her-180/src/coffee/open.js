// The pages anyone can open. They must never show names, book text, ticks or notes.

import { DAYS, dateOf, days, today } from '../calendar.js';
import { wordmark } from '../document.js';
import { html, together } from '../html.js';
import { openFlowers } from '../records.js';
import { outside } from './layout.js';
import { sign, tiles } from './numbers.js';

/** Which day it is, and the line below that. */
function headline(day) {
  if (day < 1) return [`${1 - day} ${days(1 - day)} to go`, `Day 1 is ${dateOf(1).long}.`];
  if (day > DAYS) return [`Day ${DAYS}`, `The last day was ${dateOf(DAYS).long}.`];
  return [`Day ${day}`, dateOf(day).long];
}

/** One person's number. How many days there are is only to be heard: two numbers side by side would be a score. */
const person = (who, done, drawing) => html`<div class="person ${who}">${drawing}
<p>${wordmark(who)} ${done
  ? html`<span class="hide">${done.size} ${days(done.size)} coloured in</span>` : html`<span>Kept private</span>`}</p></div>
`;

export async function openPage({ env, now, me }) {
  const day = today(now);
  const { his, her } = await openFlowers(env);
  const [title, line] = headline(day);
  // While nobody shows any days both numbers are full, as on a cover.
  const drawn = (who, done) => (his || her ? tiles(who, { today: day, done }) : tiles(who));
  return outside({
    look: 'both',
    body: html`${person('his', his, drawn('his', his))}${person('her', her, drawn('her', her))}<div class="now"><h1>${together(title)}</h1>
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
