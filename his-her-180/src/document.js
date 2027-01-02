// What the pages of every look have in common: the document around them, and how the books' names are written.

import { html, raw } from './html.js';

/** What the site and its apps are called. */
export const NAME = 'Holy Glow Up';

/** The name with its icon, for the top of a page that anyone can open. No browser may translate it. */
export const brand = html`<a href="/"><img src="/icons/glow-96.png" alt="" width="36" height="36"><bdi>${NAME}</bdi></a>`;

/** What the browser's tab says. Titles from the books are sentences: "One a day." becomes "One a day, Holy Glow Up". */
const tab = (title) => (title ? title.replace(/\.$/, '') + (title.endsWith('?') ? ' ' : ', ') + NAME : NAME);

/**
 * Makes the pages of a look. `css` are its styles, `font` the one that comes with every page, and `ground` the colour
 * at the top of its pages, light and dark, for the phone's own bar up there.
 *
 * Of a page, `look` is a class for the whole of it; `passwords` is true if there is one to type; `top` is the colour of
 * its own ground, if it has one; `body` is what is on it, or makes that if it has to know whether this device shows dark
 * pages. What comes back still needs to know that too, and where the files are: see src/http.js.
 */
export const documentOf = ({ css, font, ground }) => ({ title, who, look, passwords = false, top = ground, body }) => (files, dark = false) => html`<!doctype html>
<html lang="en"${dark && raw(' class="dark"')}>
<head>
<meta charset="utf-8">
<title>${tab(title || (who && `${who}180`))}</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="${dark ? top.dark : top.light}">
<link rel="manifest" href="/manifest.json">
<link rel="icon" href="/icons/glow-96.png" type="image/png">
<link rel="apple-touch-icon" href="/icons/glow-apple-180.png">
${css.map((name) => html`<link rel="stylesheet" href="${files}/${name}">
`)}<script type="module" src="${files}/frame.js"></script>
<script type="module" src="${files}/record.js"></script>
${who && html`<script type="module" src="${files}/daily.js"></script>
`}${passwords && html`<script type="module" src="${files}/account.js"></script>
`}<script type="module" src="${files}/solid.js"></script>
<link rel="preload" href="/fonts/${font}.woff2" as="font" type="font/woff2" crossorigin>
</head>
<body class="${[who, look].filter(Boolean).join(' ')}"${who && html` data-who="${who}"`}>
${typeof body === 'function' ? body(dark) : body}
</body>
</html>
`;

/** What a book is called. No browser may translate it: Bangla, for one, has the same word for "his" and "her". */
export const nameOf = (who) => html`<bdi translate="no">${who}180</bdi>`;
/** The same with a "180" that has its own size and colour. */
export const wordmark = (who) => html`<bdi translate="no">${who}<b>180</b></bdi>`;

/** A title in which a word with a hyphen, or a few words in quotes, go to the next line in one piece. */
export const whole = (title) => title.split(/(“[^”]{1,16}”|\S+-\S+)/).map((part, i) => (i % 2 ? html`<span class="word">${part}</span>` : part));
