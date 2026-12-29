// The page anyone can open. It must never show names, book text, ticks or notes.

import { DAYS, dateOf, today } from '../calendar.js';
import { flower, garden } from '../flower.js';
import { html, together } from '../html.js';
import { openFlowers } from '../records.js';
import { page, wordmark } from './layout.js';

export const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;

function headline(day) {
  if (day < 1) return html`<h1>${days(1 - day)} <em>to go</em></h1>
<p>Day 1 is ${together(dateOf(1).long)}.</p>`;
  if (day > DAYS) return html`<h1>Day ${DAYS} <em>was ${dateOf(DAYS).long}</em></h1>`;
  return html`<h1>Day ${day} <em>${dateOf(day).long}</em></h1>`;
}

function shown(who, done, day) {
  const label = done ? `${who}180, ${days(done.size)} coloured in` : `${who}180, kept private`;
  return html`<figure class="${who}">
${flower({ who, done, today: day, label })}
<figcaption>${wordmark(who)}${!done && html` <span>Kept private</span>`}</figcaption>
</figure>`;
}

export async function openPage({ env, now, me }) {
  const day = today(now);
  const open = await openFlowers(env);
  return page({
    look: 'dark both',
    body: html`<main>
<div class="words wrap">
<p class="brand" translate="no">his &amp; her <b>180</b></p>
${headline(day)}
${me ? html`<a class="button" href="/today">Open today’s page</a>` : html`<a class="button" href="/login">Log in</a>`}
</div>
<div class="flowers">
${shown('his', open.his, day)}
${shown('her', open.her, day)}
</div>
</main>`,
  });
}

/** For addresses that lead nowhere. */
export const lostPage = () => page({
  title: 'Not found',
  look: 'dark message',
  body: html`<main class="wrap"><h1>There’s no page here</h1><p>The address may have a typing mistake in it.</p>
<a class="button" href="/">Go to the first page</a>
${garden}</main>`,
});

export const brokenPage = () => page({
  title: 'Try again',
  look: 'dark message',
  body: html`<main class="wrap"><h1>This page can’t be opened right now</h1>
<p>The site couldn’t reach its records. What you’ve saved is still there. Try again in a few minutes.</p>
<a class="button" href="/">Go to the first page</a>
${garden}</main>`,
});

/** For somebody whose book needs a new set-up link first. See src/upload.js. */
export const lockedPage = () => page({
  title: 'Your book is locked',
  look: 'dark message',
  body: html`<main class="wrap"><h1>Your book is still locked</h1>
<p>This version of the site came with new set-up links. Open yours and choose a password. Your days and notes are still there.</p>
<a class="button" href="/">Go to the first page</a>
${garden}</main>`,
});
