// Turns the blocks of a book's page (tools/README.md) into HTML.

import { weekDays, WEEKS } from './calendar.js';
import { html, together } from './html.js';
import { LONGEST_NOTE } from './records.js';

const address = (to) => (/^(?:day|week)-\d+$/.test(to) ? `/${to.replace('-', '/')}` : `/book/${to}`);

/** A line of text with bold parts and links in it. */
export function inline(parts) {
  return parts.map((part) => {
    if (typeof part === 'string') return together(part);
    if (part.b) return html`<b>${together(part.b)}</b>`;
    if (part.url) return html`<a href="${part.url}" target="_blank" rel="noreferrer">${together(part.x)}</a>`;
    return html`<a href="${address(part.to)}">${together(part.x)}</a>`;
  });
}

function shape({ d, c, f = 'none', s, w, cap, join, dash, o }) {
  const look = html` fill="${f}"${s && html` stroke="${s}" stroke-width="${w}"`}${cap && html` stroke-linecap="${cap}"`}${
    join && html` stroke-linejoin="${join}"`}${dash && html` stroke-dasharray="${dash}"`}${o && html` opacity="${o}"`}`;
  return d ? html`<path d="${d}"${look}/>` : html`<circle cx="${c[0]}" cy="${c[1]}" r="${c[2]}"${look}/>`;
}

const word = ({ t, x, y, z, bold, dark, end }) =>
  html`<text x="${x}" y="${y}" font-size="${z}" font-weight="${bold ? 600 : 400}" fill="${dark ? '#11302a' : '#536b64'}"${end && html` text-anchor="end"`}>${t}</text>`;

const drawing = ({ w, h, shapes, words }) =>
  html`<svg class="drawing" viewBox="0 0 ${w} ${h}">${shapes.map(shape)}${words.map(word)}</svg>`;

const figure = ({ svg, head, x, half }) => html`<figure class="${half ? 'half' : 'whole'}${svg.open && ' open'}">
${drawing(svg)}${(head || x) && html`<figcaption>${head && html`<b>${head}</b> `}${x && inline(x)}</figcaption>`}
</figure>`;

/** The colour is drawn a little beyond its picture, so that no gap is left at the edge where a width gets rounded. */
const swatch = ([name, colour, struck]) => html`<li><svg viewBox="0 0 64 20" preserveAspectRatio="none" aria-hidden="true"><rect x="-2" y="-2" width="68" height="24" fill="${colour}"/>${
  struck && html`<path d="M4 16 60 4" stroke="#11302a" vector-effect="non-scaling-stroke"/>`}</svg>${name}</li>`;

/** The skin nights of all 180 days on one page. A column has its weekday, unless a pause has moved the weeks along. */
function nights([full, ring, small], { days, course }) {
  const names = { full, ring, small };
  const weekday = (day) => course.dateOf(day).short;
  const isOne = days.every((_, i) => weekday(i + 1) === weekday(i % 7 + 1));
  return html`<ul class="key">${Object.entries(names).map(([kind, name]) => html`<li class="night ${kind}">${name}</li>`)}</ul>
<table class="nights">
<thead><tr><td></td>${weekDays(1).map((day) => html`<th scope="col">${isOne ? weekday(day) : html`<span class="hide">Day </span>${day}`}</th>`)}</tr></thead>
<tbody>${Array.from({ length: WEEKS }, (_, i) => html`<tr><th scope="row"><a href="/week/${i + 1}">Week ${i + 1}</a></th>${
  weekDays(i + 1).map((day) => days[day - 1].night).map((kind) => html`<td class="night ${kind}"><span class="hide">${names[kind]}</span></td>`)}${
  weekDays(i + 1).length < 7 && html`<td colspan="${7 - weekDays(i + 1).length}"></td>`}</tr>
`)}</tbody></table>`;
}

/** What a fill-in table holds: lines of cells, saved as one note with tabs between them. */
export const cellsOf = (text) => text.split('\n').map((line) => line.split('\t'));

function fillIn({ cols, rows }, page, { text, rev, locked }) {
  if (locked) return lockedNote;
  const cells = cellsOf(text);
  const lines = Array.from({ length: Math.max(rows, cells.length) }, (_, r) => r);
  const longest = Math.floor(LONGEST_NOTE / (lines.length * cols.length)) - 1; // so that all of them fit in one note
  return html`<table class="fill" data-note="${page}" data-rev="${rev}">
<thead><tr>${cols.map((name) => html`<th scope="col">${name}</th>`)}</tr></thead>
<tbody>${lines.map((r) => html`<tr>${cols.map((name, c) =>
    html`<td><textarea data-cell rows="1" autocomplete="off" enterkeyhint="next" maxlength="${longest}" aria-label="${name}, line ${r + 1}">${cells[r]?.[c]}</textarea></td>`)}</tr>
`)}</tbody></table>
<p class="hint">Only shown to you. <span role="status"></span></p>`;
}

export const lockedNote = html`<p class="hint">Something is written here, but it can’t be opened: the key that locks notes has changed. Putting the old key back opens it again.</p>`;

const BLOCKS = {
  p: ({ x }) => html`<p>${inline(x)}</p>`,
  small: ({ x }) => html`<p class="small">${inline(x)}</p>`,
  h: ({ x }) => html`<h2>${x}</h2>`,
  ul: ({ items }) => html`<ul class="points">${items.map((x) => html`<li>${inline(x)}</li>`)}</ul>`,
  ol: ({ items }) => html`<ol class="points">${items.map((x) => html`<li>${inline(x)}</li>`)}</ol>`,
  card: ({ title, blocks }, more) => html`<section class="tip"><h2>${title}</h2>${blocksOf(blocks, more)}</section>`,
  say: ({ title, lang, blocks }, more) => html`<section class="say" lang="${lang}"><h2>${title}</h2>${blocksOf(blocks, more)}</section>`,
  rows: ({ items, side }) => html`<dl class="${side ? 'side' : 'heads'}">${items.map(([head, x]) => html`<div><dt>${head}</dt><dd>${inline(x)}</dd></div>`)}</dl>`,
  prices: ({ items }) => html`<dl class="prices">${items.map(([name, price]) => html`<div><dt>${together(name)}</dt><dd>${price}</dd></div>`)}</dl>`,
  swatches: ({ items, cols }) => html`<ul class="swatches in-${cols}">${items.map(swatch)}</ul>`,
  fig: figure,
  nights: ({ legend }, more) => nights(legend, more),
  fill: (block, { page, saved }) => fillIn(block, page, saved),
};

/** `more` holds what some blocks need: the book's `days`, and the `page` with its `saved` note. */
export function blocksOf(blocks, more = {}) {
  const out = [];
  for (const [i, block] of blocks.entries()) {
    const made = BLOCKS[block.t](block, more);
    // Half-width figures stand two in a row.
    if (block.half && !blocks[i - 1]?.half) out.push(html`<div class="halves">`);
    out.push(made);
    if (block.half && !blocks[i + 1]?.half) out.push(html`</div>`);
  }
  return out;
}

const OWN = new Set(['card', 'say']); // these are cards already

/** The same in cards. A heading starts a new one, and so does a second big drawing. */
export function cardsOf(blocks, more) {
  const cards = [];
  for (const [i, block] of blocks.entries()) {
    const before = blocks[i - 1];
    if (!before || block.t === 'h' || OWN.has(block.t) || OWN.has(before.t) || (block.t === 'fig' && !block.half && before.t === 'fig')) cards.push([]);
    cards.at(-1).push(block);
  }
  return cards.map((group) => {
    const inside = blocksOf(group, more);
    if (OWN.has(group[0].t) || group.every(({ t }) => t === 'small')) return inside;
    return group[0].t === 'h' ? html`<section class="card">${inside}</section>` : html`<div class="card">${inside}</div>`;
  });
}
