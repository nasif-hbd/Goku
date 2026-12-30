// The pages anyone can open. They must never show names, book text, ticks or notes.

import { DAYS, dateOf, days, today } from '../calendar.js';
import { wordmark } from '../document.js';
import { html, together } from '../html.js';
import { openFlowers } from '../records.js';
import { outside } from './layout.js';
import { dahlia } from './petals.js';

/** The two big words around the flower, and the line below it. */
function headline(day) {
  if (day < 1) return [`${1 - day} ${days(1 - day)}`, 'to go', `Day 1 is ${dateOf(1).long}.`];
  if (day > DAYS) return ['Day', DAYS, `The last day was ${dateOf(DAYS).long}.`];
  return ['Day', day, dateOf(day).long];
}

/** How many days there are is only to be heard. Two numbers side by side would be a score. */
const half = (who, done) => html`<p class="${who}">${wordmark(who)} ${done
  ? html`<span class="hide">${done.size} ${days(done.size)} coloured in</span>` : html`<span>Kept private</span>`}</p>
`;

export async function openPage({ env, now, me }) {
  const day = today(now);
  const { his, her } = await openFlowers(env);
  const [left, right, line] = headline(day);
  return outside({
    look: day < 1 ? 'both before' : 'both',
    body: html`<h1><span>${left}</span> <span>${right}</span></h1>
${dahlia({ his, her, today: day })}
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
