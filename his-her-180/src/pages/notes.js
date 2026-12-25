import { cellsOf, lockedNote } from '../blocks.js';
import { dateOf, DAYS } from '../calendar.js';
import { html } from '../html.js';
import { notes, written } from '../records.js';
import { labelOf } from './book.js';
import { foot, page, pager, theFlower, top, toToday } from './layout.js';

const FILLED_IN = 'Filled-in pages';
const PARTS = [FILLED_IN, ...new Set(Array.from({ length: DAYS }, (_, i) => dateOf(i + 1).month))];

const dayOf = (name) => Number(name.replace('day-', '')) || 0;
const partOf = (name) => (dayOf(name) ? dateOf(dayOf(name)).month : FILLED_IN);
const addressOf = (part) => `/notes/${part.toLowerCase().replaceAll(' ', '-')}`;

/**
 * What a person wrote, in the order of the book: the filled-in pages, then a month at a time. All 180 days
 * at once would take more processing than Cloudflare's free plan allows. Without a part, the newest one.
 */
export async function notesPage({ env, me, book }, asked) {
  const place = (name) => (dayOf(name) ? book.order.length + dayOf(name) : book.order.indexOf(name));
  const parts = Map.groupBy((await written(env, me.who)).sort((a, b) => place(a) - place(b)), partOf);
  const names = [...parts.keys()];
  const part = asked ? PARTS.find((name) => addressOf(name) === `/notes/${asked}`) : names.at(-1);
  if (asked && !part) return null;

  const entry = ({ page: name, text, locked }) => {
    const day = dayOf(name);
    const says = locked ? lockedNote
      : day ? html`<p class="written">${text}</p>`
        : html`<table class="kept">${cellsOf(text).filter((cells) => cells.some(Boolean)).map((cells) => html`<tr>${cells.map((cell) => html`<td>${cell}</td>`)}</tr>`)}</table>`;
    return html`<article><h2><a href="${day ? `/day/${day}` : `/book/${name}`}">${day ? `Day ${day}` : labelOf(book, name)}</a></h2>
${day > 0 && html`<p class="hint">${dateOf(day).long}</p>`}
${says}</article>
`;
  };

  const at = names.indexOf(part);
  const others = names.some((name) => name !== part);
  const beside = (name) => name && [addressOf(name), name];
  return page({
    title: 'Your notes',
    who: me.who,
    body: html`${top({ kicker: 'Only shown to you', title: ['Your', 'notes.'], look: 'one' })}
<main class="wrap written-pages">
${others && html`<nav class="parts" aria-label="Your notes by month">${names.map((name) =>
    html`<a href="${addressOf(name)}"${name === part && html` aria-current="page"`}>${name}</a>`)}</nav>`}
${at >= 0 ? (await notes(env, me.who, parts.get(part))).map(entry)
    : html`<p>Nothing written here yet. There’s space for a note on every day’s page.</p>`}
${others && at >= 0 && pager(beside(names[at - 1]), beside(names[at + 1]))}
</main>
${foot(theFlower, toToday)}`,
  });
}
