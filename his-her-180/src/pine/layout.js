// What every page of the look Pine has: the thin line at the very top, the band of night with a flower standing in it, and
// the foot. This is the look that the site began with. Its flower is the way to everything, so there is no menu.

import { documentOf, wordmark } from '../document.js';
import { plant } from '../flower.js';
import { html, raw, together } from '../html.js';
import { icon } from '../icons.js';
import { lookSwitch } from '../switch.js';

/** Every page begins with the night, light or dark. It is --ground in public/pine.css. */
const NIGHT = '#0f3028';
const page = documentOf({ css: 'pine.css', font: 'dm-sans', ground: { light: NIGHT, dark: NIGHT } });
/** A photo day begins with the colour of its book. */
const PHOTO = { his: '#f5dc4b', her: '#f7a9c2' };

/** A page that anyone can open. */
export const outside = ({ title, look, passwords, body }) => page({
  title,
  look: `all-night ${look}`,
  passwords,
  body: (dark) => html`<header class="bar"><p class="brand" translate="no"><a href="/">his &amp; her <b>180</b></a></p>
${lookSwitch('pine', dark)}</header>
<main>
${body}
</main>`,
});

/**
 * A page for the person whose book it is. `band` is what stands in the night above it, and `body` what is on the page
 * itself. Without a band the whole page is night. `links` are the ways at its foot.
 */
export const inside = (context, { title, look, passwords, isPhoto, isCover, band, body, links }) => {
  const { who } = context.me;
  return page({
    title,
    who,
    look: [!band && 'all-night', look, isPhoto && 'photo-day'].filter(Boolean).join(' '),
    passwords,
    top: isPhoto ? { light: PHOTO[who], dark: PHOTO[who] } : undefined,
    body: (dark) => html`<a class="skip" href="#main">Skip to the page</a>
<header class="bar">${!isCover && html`<p class="brand"><a href="/cover">${wordmark(who)}</a></p>
`}<p class="saved" hidden></p>
${lookSwitch('pine', dark)}</header>
<main id="main" tabindex="-1">
${band && html`${band}
<div class="wrap page">
`}${typeof body === 'function' ? body(dark) : body}
${band && raw('</div>\n')}</main>
<footer class="foot"><nav class="wrap" aria-label="Around the site">${links}</nav></footer>`,
  });
};

/** What is in the band: a small line, the title and its accent line, and the flower of the person whose page it is.
 *  `again` when the page has the same flower somewhere else, too: see src/flower.js. */
export function top({ who, kicker, title: [plain, accent], level = 1, look, id, again = level > 1 }) {
  const h = raw(`h${level}`);
  return html`<div class="top${look && ` ${look}`}"${id && html` id="${id}"`}><div class="wrap"><p class="kicker">${kicker}</p>
<${h}>${plain}${accent && html`${plain && ' '}<em>${accent}</em>`}</${h}>
${plant(who, again)}</div></div>`;
}

export const theFlower = html`<a href="/flower">${icon('flower')}The flower</a>`;
export const toToday = html`<a href="/today">Today</a>`;
export const toPages = html`<a href="/book">Find a page</a>`;
/** The list under the flower. */
export const toMore = html`<a href="/flower#more">More</a>`;

/** Links to the page before and after, each [address, label] or nothing. */
export const pager = (before, after) => html`<nav class="pager" aria-label="Before and after">${
  before && html`<a rel="prev" href="${before[0]}">${together(before[1])}</a>`}${
  after && html`<a rel="next" href="${after[0]}">${together(after[1])}</a>`}</nav>`;

/** How many days are coloured in. On a day's page public/record.js counts along, and finds the number by `isLive`. */
export const count = (done, word, isLive, more) => html`<p class="count"><b${isLive && html` data-count="${done}"`}>${done}</b> <span>${word}</span> <span>coloured in</span>${more && html` ${more}`}</p>`;
