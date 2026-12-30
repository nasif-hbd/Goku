// What every page of the first look has: the bar at the top and, once someone is logged in, the menu and the foot.
// And the parts that several pages share.

import { DAYS, today, weekOf } from '../calendar.js';
import { documentOf, nameOf, wordmark } from '../document.js';
import { html, together } from '../html.js';
import { icon } from '../icons.js';
import { groupOf, sectionsOf } from '../parts.js';

/** The colours of the ground are the same as in public/app.css. */
export const page = documentOf({ css: 'app.css', font: 'dm-sans', ground: { light: '#f7f7f3', dark: '#1e2421' } });

/** Turns the pages of this device dark or light again. public/frame.js does it. */
const darkButton = (dark) => html`<button type="button" class="round" data-look aria-pressed="${String(dark)}" aria-label="Dark colours">${icon('moon')}${icon('sun')}</button>`;

/** A page that anyone can open. */
export const outside = ({ title, look, passwords, body }) => page({
  title,
  look: ['outside', look].filter(Boolean).join(' '),
  passwords,
  body: (dark) => html`<header class="bar"><p class="brand" translate="no"><a href="/">${icon('flower', 1.8)}<bdi>his &amp; her <b>180</b></bdi></a></p>
<button type="button" class="to-look" data-style="dahlia">Dahlia look</button>
${darkButton(dark)}</header>
<main>
${body}
</main>`,
});

/** The ways to all the rest. `at` is the page that is open now. */
function menu({ now, me, book }, at) {
  const day = today(now);
  const week = weekOf(Math.min(Math.max(day, 1), DAYS));
  const section = at.startsWith('/book/') && `/book/${groupOf(book, at.slice('/book/'.length))[0]}`;
  const way = (to, art, label) => {
    const current = to === at ? 'page' : to === section && 'true';
    return html`<li><a href="${to}"${current && html` aria-current="${current}"`}>${icon(art)}${label}</a></li>
`;
  };
  const { tag, kicker, foot } = book.cover;
  return html`<nav class="menu" id="menu" aria-label="Menu">
<p class="brand"><a href="/cover">${icon('flower', 1.8)}${wordmark(me.who)}</a></p>
<p class="tag">${tag}</p>
<a class="round shut" href="#main" aria-label="Close the menu">${icon('close')}</a>
<ul>
${way('/today', 'today', 'My day')}${way(`/week/${week}`, 'week', day < 1 || day > DAYS ? `Week ${week}` : 'This week')}${
  way('/flower', 'days', 'My 180 days')}${way('/notes', 'notes', 'My notes')}</ul>
<p class="caps">Your book</p>
<ul>
${sectionsOf(book).map(({ id, art, label }) => way(`/book/${id}`, art, label))}${way('/book', 'book', 'All pages')}</ul>
<div class="motto">${icon('leaf')}<p>${kicker}</p></div>
<ul>
${way('/settings', 'settings', 'Settings')}</ul>
<p class="promise">${icon('shield')}${foot}</p>
</nav>`;
}

/** A page for the person whose book it is. `at` is its address in the menu and `here` what the bar at the top calls it. */
export const inside = (context, { title, here = title, at = '', look, passwords, body }) => page({
  title,
  who: context.me.who,
  look: ['inside', look].filter(Boolean).join(' '),
  passwords,
  body: (dark) => html`<a class="skip" href="#main">Skip the menu</a>
${menu(context, at)}
<a class="shade" href="#main" tabindex="-1" aria-hidden="true"></a>
<header class="bar"><a class="round to-menu" href="#menu" aria-label="Menu">${icon('menu')}</a>
<p class="crumbs"><a href="/today">${nameOf(context.me.who)}</a> ${icon('right')}<b>${here}</b></p>
<p class="saved" hidden></p>
${darkButton(dark)}
<a class="me" href="/settings" aria-label="${context.me.who}, settings" translate="no">${context.me.who}</a></header>
<main id="main" tabindex="-1">
${typeof body === 'function' ? body(dark) : body}
</main>
<footer class="end"><p><a href="/flower" aria-label="My 180 days">${icon('flower')}</a>Only your login opens this book.</p>
<p class="caps"><a href="/">Both flowers</a></p></footer>`,
});

/** The top of a page: a small line, its title, a line about it, and what can be done there. */
export const head = ({ kicker, title, under, beside }) => html`<div class="head"><div><p class="kicker">${icon('star')}<span>${kicker}</span></p>
${title}${under && html`
<p class="under">${under}</p>`}</div>${beside}</div>`;

/** Links to the page before and after, each [address, label] or nothing. */
export const pager = (before, after) => html`<nav class="pager" aria-label="Before and after">${
  before && html`<a class="button quiet" rel="prev" href="${before[0]}">${icon('left')}<span>${together(before[1])}</span></a>`}${
  after && html`<a class="button quiet" rel="next" href="${after[0]}"><span>${together(after[1])}</span>${icon('right')}</a>`}</nav>`;
