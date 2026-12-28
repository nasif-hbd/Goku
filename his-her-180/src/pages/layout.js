// What every page has: the document around it, the header band, the foot and a few shared parts.

import { plant } from '../flower.js';
import { html, raw, together } from '../html.js';
import { icon } from '../icons.js';

const PINE = '#0f3028';
export const ACCENT = { his: '#f5dc4b', her: '#f7a9c2' };

/** What the browser's tab says. Titles from the books are sentences: "One a day." becomes "One a day, her180". */
const tab = (title, site) => (title ? title.replace(/\.$/, '') + (title.endsWith('?') ? ' ' : ', ') + site : site);

/**
 * `look` is a class for the whole page; `theme` colours the phone's own bar at the top; `passwords` is
 * true if there is one to type. What comes back still needs to know where the files are: see src/files.js.
 */
export const page = ({ title, who, look, theme = PINE, passwords = false, body }) => (files) => html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${tab(title, who ? `${who}180` : 'his & her 180')}</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="${theme}">
<link rel="manifest" href="/manifest.json">
<link rel="icon" href="/icons/flower.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icons/flower-180.png">
<link rel="stylesheet" href="${files}/app.css">
<script type="module" src="${files}/record.js"></script>
${passwords && html`<script type="module" src="${files}/account.js"></script>
`}<link rel="preload" href="/fonts/dm-sans.woff2" as="font" type="font/woff2" crossorigin>
</head>
<body class="${[who, look].filter(Boolean).join(' ')}"${who && html` data-who="${who}"`}>
${body}
</body>
</html>
`;

/** What a book is called. No browser may translate it: Bangla, for one, has the same word for "his" and "her". */
export const nameOf = (who) => html`<bdi translate="no">${who}180</bdi>`;
/** The same with "180" in the accent colour, as on the covers. */
export const wordmark = (who) => html`<bdi translate="no">${who}<b>180</b></bdi>`;

/** A title in which a word with a hyphen goes to the next line in one piece. */
export const whole = (title) => title.split(/(\S+-\S+)/).map((part, i) => (i % 2 ? html`<span class="word">${part}</span>` : part));

/** The band at the top of a page: a small line, the title and its accent line, and the flower of the person whose page it is. */
export function top({ who, kicker, title: [plain, accent], level = 1, look, id }) {
  const h = raw(`h${level}`);
  return html`<header class="top${look && ` ${look}`}"${id && html` id="${id}"`}>
<div class="wrap"><p class="kicker">${kicker}</p>
<${h}>${plain} <em>${accent}</em></${h}>${plant(who, level > 1)}</div>
</header>`;
}

export const theFlower = html`<a href="/flower">${icon('flower')}The flower</a>`;
export const toToday = html`<a href="/today">Today</a>`;
export const toPages = html`<a href="/book">Find a page</a>`;

export const foot = (...links) =>
  html`<nav class="foot" aria-label="Around the site"><div class="wrap">${links}</div></nav>`;

/** Links to the page before and after, each [address, label] or nothing. */
export const pager = (before, after) => html`<nav class="pager" aria-label="Before and after">${
  before && html`<a rel="prev" href="${before[0]}">${together(before[1])}</a>`}${
  after && html`<a rel="next" href="${after[0]}">${together(after[1])}</a>`}</nav>`;

/** A person's switch for showing their flower to everyone. */
export const flowerSwitch = (on) => html`<div class="switch">
<div><b id="show">Show your flower on the open page</b>
<p id="shows">Anyone who opens the site can then see which days you’ve coloured in, and nothing else.</p></div>
<button type="button" role="switch" data-act="flower" aria-checked="${String(on)}" aria-labelledby="show" aria-describedby="shows"></button>
<p class="status" role="status"></p>
</div>`;
