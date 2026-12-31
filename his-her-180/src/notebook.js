// What a person has written, for the pages that show it and the file that keeps it.

import { cellsOf, lockedNote } from './blocks.js';
import { DAYS } from './calendar.js';
import { html } from './html.js';
import { coloured, notes, written } from './records.js';

const FILLED_IN = 'Filled-in pages';

export const dayOf = (name) => Number(name.replace('day-', '')) || 0;
/** The month of a day, as its date is for the person whose `course` it is. */
export const partOf = (course, name) => (dayOf(name) ? course.dateOf(dayOf(name)).month : FILLED_IN);
/** Where the notes of a part are shown. */
export const addressOf = (part) => `/notes/${part.toLowerCase().replaceAll(' ', '-')}`;

/** Names of pages with a note: first those that were filled in, then the days. */
export function inBookOrder(book, names) {
  const place = (name) => (dayOf(name) ? book.order.length + dayOf(name) : book.order.indexOf(name));
  return names.map((name) => [place(name), name]).sort(([a], [b]) => a - b).map(([, name]) => name);
}

/** What was filled in, without the empty lines. All of them have as many cells as the longest. */
function filledIn(text) {
  const lines = cellsOf(text).filter((cells) => cells.some(Boolean));
  const longest = Math.max(...lines.map((cells) => cells.length));
  return html`<table class="kept">${lines.map((cells) => html`<tr>${Array.from({ length: longest }, (_, i) => html`<td>${cells[i]}</td>`)}</tr>`)}</table>`;
}

/** A note as it reads outside the box it was typed in. */
export const noteText = (name, { text, locked }) => (locked ? lockedNote
  : dayOf(name) ? html`<p class="written">${text}</p>` : filledIn(text));

/**
 * What a person wrote, in the order of the book: the filled-in pages, then a month at a time. All 180 days at once
 * would take more processing than Cloudflare's free plan allows. Without an `asked` part, the newest one. Gives the
 * `names` of the parts that have something in them, the `part` that is shown with its `entries`, and the days that
 * are `done`. Null for a part that doesn't exist.
 */
export async function notebook({ env, me: { who }, course, book }, asked) {
  const [pages, done] = await Promise.all([written(env, who), coloured(env, who)]);
  const parts = Map.groupBy(inBookOrder(book, pages), (name) => partOf(course, name));
  const names = [...parts.keys()];
  const all = [FILLED_IN, ...new Set(Array.from({ length: DAYS }, (_, i) => partOf(course, `day-${i + 1}`)))];
  const part = asked ? all.find((name) => addressOf(name) === `/notes/${asked}`) : names.at(-1);
  if (asked && !part) return null;
  return { names, part, done, entries: parts.has(part) ? await notes(env, who, parts.get(part)) : [] };
}
