// What every page of the second look has: the mark and the menu at the top, and the foot. In his book the flower grows
// from the right edge of the screen, in hers from the left edge, and everything else is on the other side of it.
// Two phones side by side make the whole flower.

import { DAYS, today, weekOf } from '../calendar.js';
import { documentOf, wordmark } from '../document.js';
import { html, together } from '../html.js';
import { lookSwitch } from '../switch.js';
import { emblem, half } from './petals.js';

/** Every page of a book begins with the same green, in the light and in the dark. It is --ground in public/dahlia.css. */
const page = documentOf({ css: 'dahlia.css', font: 'anek-latin', ground: { light: '#004b3a', dark: '#004b3a' } });
/** The pages that anyone can open are green from edge to edge, and at night that is a deeper one. */
const OUTSIDE = { light: '#004b3a', dark: '#00382b' };

/** A page that anyone can open. */
export const outside = ({ title, look, passwords, body }) => page({
  title,
  look: `outside ${look}`,
  passwords,
  top: OUTSIDE,
  body: (dark) => html`<header class="top"><p class="mark" translate="no"><a href="/"><bdi>his &amp; her <b>180</b></bdi></a></p>
${lookSwitch('dahlia', dark)}</header>
<main>
${body}
</main>`,
});

const weekNow = ({ now }) => weekOf(Math.min(Math.max(today(now), 1), DAYS));

/** A small screen has no room for the ways that are `wide`. They are at the foot of every page too. */
function menu(at) {
  const way = (to, label, wide) => {
    const current = to === at ? 'page' : to === '/book' && at.startsWith('/book/') && 'true';
    return html`<li${wide && html` class="wide"`}><a href="${to}"${current && html` aria-current="${current}"`}>${label}</a></li>
`;
  };
  return html`<nav aria-label="Menu"><ul>
${way('/today', 'Today')}${way('/together', 'Together', true)}${way('/water', 'Water')}${way('/flower', html`${emblem()}180 days`)}${way('/notes', 'Notes')}${
  way('/companion', 'Companion', true)}${way('/book', 'Book')}${way('/settings', 'Settings')}</ul></nav>`;
}

/** A page for the person whose book it is. `at` is its address in the menu, and `top` the colour of its ground if it isn't green. */
export const inside = (context, { title, at = '', look, passwords, top, body }) => page({
  title,
  who: context.me.who,
  look: `inside ${look}`,
  passwords,
  top,
  body: (dark) => html`<a class="skip" href="#main">Skip the menu</a>
<header class="top"><p class="mark"><a href="/cover">${wordmark(context.me.who)}</a></p>
<p class="saved" hidden></p>
${menu(at)}
${lookSwitch('dahlia', dark)}</header>
<main id="main" tabindex="-1">
${typeof body === 'function' ? body(dark) : body}
</main>
<footer class="end"><nav class="more" aria-label="More"><ul><li><a href="/week/${weekNow(context)}">Week ${weekNow(context)}</a></li> <li><a href="/together">Together</a></li> ${context.book.cycle && html`<li><a href="/cycle">Your cycle</a></li> `}<li><a href="/notebook">Notebook</a></li> <li><a href="/companion">Companion</a></li></ul></nav>
<p><a class="home" href="/flower">${emblem(true)}My 180 days</a></p>
<p>Only your login opens this book.</p>
<p><a href="/">Both flowers</a></p></footer>`,
});

/** The title of a page and a quiet line about it, beside the flower. */
export const when = (title, line) => html`<div class="when"><h1>${title}</h1>${line && html`
<p>${line}</p>`}</div>`;

/** The top of a page to read or to look something up in: its title, with the flower rising behind it. */
export const low = (who, now, title, line) => html`<div class="stage low">${when(title, line)}
${half(who, { ...now, top: true })}</div>`;

/** Links to the page before and after, each [address, label] or nothing. */
export const ways = (before, after) => html`<nav class="ways" aria-label="Before and after">${
  before && html`<a rel="prev" href="${before[0]}">${together(before[1])}</a>`} ${
  after && html`<a rel="next" href="${after[0]}">${together(after[1])}</a>`}</nav>`;
