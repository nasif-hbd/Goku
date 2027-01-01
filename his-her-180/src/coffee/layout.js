// What every page of the third look has: the mark, the menu and the switch at the top, and the foot. And the two parts
// that a page is made of: a number or a title on beige, and the words on white. A phone has them one below the other,
// and a window with room has the menu at the left, and then the two as cards beside each other.

import { DAYS, weekOf } from '../calendar.js';
import { documentOf, wordmark } from '../document.js';
import { html, together } from '../html.js';
import { icon } from '../icons.js';
import { lookSwitch } from '../switch.js';

/** Every page begins with this beige, and at night with this dark roast. It is --ground in public/coffee.css. */
const page = documentOf({ css: ['coffee.css'], font: 'albert-sans', ground: { light: '#e6d5bd', dark: '#241b15' } });

/** A page that anyone can open. */
export const outside = ({ title, look, passwords, body }) => page({
  title,
  look: `outside ${look}`,
  passwords,
  body: (dark) => html`<header class="top"><p class="mark" translate="no"><a href="/"><bdi>his &amp; her <b>180</b></bdi></a></p>
${lookSwitch('coffee', dark)}</header>
<main>
${body}
</main>`,
});

const weekNow = ({ course }) => weekOf(Math.min(Math.max(course.reached, 1), DAYS));

/** A small screen has no room for the ways that are `wide`. They are at the foot of every page too. */
function menu(context, at) {
  const { book, course: { current } } = context;
  const week = weekNow(context);
  const way = (to, picture, label, wide) => {
    const isHere = to === at ? 'page' : to === '/book' && at.startsWith('/book/') && 'true';
    return html`<li${wide && html` class="wide"`}><a href="${to}"${isHere && html` aria-current="${isHere}"`}>${icon(picture)}${label}</a></li>
`;
  };
  return html`<nav aria-label="Menu"><ul>
${way('/today', 'today', 'Today')}${way(`/week/${week}`, 'week', current === null ? `Week ${week}` : 'This week', true)}${
  way('/flower', 'days', '180 days')}${way('/together', 'heart', 'Together', true)}${book.cycle && way('/cycle', 'moon', 'Your cycle', true)}${
  way('/water', 'water', 'Water')}${way('/notes', 'notes', 'Notes')}${way('/notebook', 'notebook', 'Notebook', true)}${
  way('/companion', 'companion', 'Companion', true)}${way('/book', 'book', 'Book')}${way('/settings', 'settings', 'Settings')}</ul></nav>`;
}

/**
 * A page for the person whose book it is. `at` is its address in the menu. `stage` is what stands on the beige and
 * `body` what stands on the white; `beside` is what goes back to the beige where there is room for it.
 */
export const inside = (context, { title, at = '', look, passwords, stage, body, beside }) => page({
  title,
  who: context.me.who,
  look: `inside ${look}`,
  passwords,
  body: (dark) => html`<a class="skip" href="#main">Skip the menu</a>
<header class="top"><p class="mark"><a href="/cover">${wordmark(context.me.who)}</a></p>
<p class="saved" hidden></p>
${menu(context, at)}
${lookSwitch('coffee', dark)}</header>
<main id="main" tabindex="-1">
<div class="stage">${stage}</div>
<div class="page">
${typeof body === 'function' ? body(dark) : body}
</div>${beside && html`
${beside}`}
</main>
<footer class="end"><nav class="more" aria-label="More"><ul><li><a href="/week/${weekNow(context)}">Week ${weekNow(context)}</a></li> <li><a href="/together">Together</a></li> ${context.book.cycle && html`<li><a href="/cycle">Your cycle</a></li> `}<li><a href="/notebook">Notebook</a></li> <li><a href="/companion">Companion</a></li></ul></nav>
<p>Only your login opens this book.</p>
<p><a href="/"><bdi translate="no">his &amp; her 180</bdi></a></p></footer>`,
});

/** The title of a page and a line about it. */
export const when = (title, line) => html`<div class="when"><h1>${title}</h1>${line && html`
<p>${line}</p>`}</div>`;

/** How many days are coloured in. On a day's page public/record.js counts along, and finds the number by `isLive`. */
export const count = (done, word, isLive, more) => html`<p class="count"><b${isLive && html` data-count="${done}"`}>${done}</b> <span>${word}</span> <span>coloured in</span>${more && html` ${more}`}</p>`;

/** Links to the page before and after, each [address, label] or nothing. */
export const ways = (before, after) => html`<nav class="ways" aria-label="Before and after">${
  before && html`<a rel="prev" href="${before[0]}">${together(before[1])}</a>`} ${
  after && html`<a rel="next" href="${after[0]}">${together(after[1])}</a>`}</nav>`;
