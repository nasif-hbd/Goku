// What every page has: the document around it and, once someone is logged in, the menu, the bar at the top
// and the foot. And the parts that several pages share.

import { DAYS, today, weekOf } from '../calendar.js';
import { html, raw, together } from '../html.js';
import { icon } from '../icons.js';
import { groupOf, sectionsOf } from '../parts.js';

/** What the browser's tab says. Titles from the books are sentences: "One a day." becomes "One a day, her180". */
const tab = (title, site) => (title ? title.replace(/\.$/, '') + (title.endsWith('?') ? ' ' : ', ') + site : site);

/** The colour of the ground, for the phone's own bar at the top. The same as in public/app.css. */
const GROUND = { light: '#f7f7f3', dark: '#1e2421' };

/**
 * `look` is a class for the whole page; `passwords` is true if there is one to type; `body` is what is on it,
 * or makes that if it has to know whether this device shows dark pages. What comes back still needs to know
 * that too, and where the files are: see src/http.js.
 */
export const page = ({ title, who, look, passwords = false, body }) => (files, dark = false) => html`<!doctype html>
<html lang="en"${dark && raw(' class="dark"')}>
<head>
<meta charset="utf-8">
<title>${tab(title, who ? `${who}180` : 'his & her 180')}</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="${dark ? GROUND.dark : GROUND.light}">
<link rel="manifest" href="/manifest.json">
<link rel="icon" href="/icons/his-her.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icons/his-her-180.png">
<link rel="stylesheet" href="${files}/app.css">
<script type="module" src="${files}/frame.js"></script>
<script type="module" src="${files}/record.js"></script>
${passwords && html`<script type="module" src="${files}/account.js"></script>
`}<link rel="preload" href="/fonts/dm-sans.woff2" as="font" type="font/woff2" crossorigin>
</head>
<body class="${[who, look].filter(Boolean).join(' ')}"${who && html` data-who="${who}"`}>
${typeof body === 'function' ? body(dark) : body}
</body>
</html>
`;

/** What a book is called. No browser may translate it: Bangla, for one, has the same word for "his" and "her". */
export const nameOf = (who) => html`<bdi translate="no">${who}180</bdi>`;
/** The same with "180" small and in the accent colour. */
export const wordmark = (who) => html`<bdi translate="no">${who}<b>180</b></bdi>`;

/** A title in which a word with a hyphen, or a few words in quotes, go to the next line in one piece. */
export const whole = (title) => title.split(/(“[^”]{1,16}”|\S+-\S+)/).map((part, i) => (i % 2 ? html`<span class="word">${part}</span>` : part));

/** Turns the pages of this device dark or light again. public/frame.js does it. */
const darkButton = (dark) => html`<button type="button" class="round" data-look aria-pressed="${String(dark)}" aria-label="Dark colours">${icon('moon')}${icon('sun')}</button>`;

/** A page that anyone can open. */
export const outside = ({ title, look, passwords, body }) => page({
  title,
  look: ['outside', look].filter(Boolean).join(' '),
  passwords,
  body: (dark) => html`<header class="bar"><p class="brand" translate="no"><a href="/">${icon('flower', 1.8)}<bdi>his &amp; her <b>180</b></bdi></a></p>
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

/** A person's switch for showing their flower to everyone. */
export const flowerSwitch = (on) => html`<div class="switch">
<div><b id="show">Show your flower on the open page</b>
<p id="shows">Anyone who opens the site can then see which days you’ve coloured in, and nothing else.</p></div>
<button type="button" role="switch" data-act="flower" aria-checked="${String(on)}" aria-labelledby="show" aria-describedby="shows"></button>
<p class="status" role="status"></p>
</div>`;
