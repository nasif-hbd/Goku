import { cellsOf, lockedNote } from '../blocks.js';
import { dateOf, DAYS } from '../calendar.js';
import { html, raw } from '../html.js';
import { icon } from '../icons.js';
import { labelOf } from '../parts.js';
import { coloured, notes, written } from '../records.js';
import { head, inside, pager } from './layout.js';

const FILLED_IN = 'Filled-in pages';
const PARTS = [FILLED_IN, ...new Set(Array.from({ length: DAYS }, (_, i) => dateOf(i + 1).month))];

export const dayOf = (name) => Number(name.replace('day-', '')) || 0;
export const partOf = (name) => (dayOf(name) ? dateOf(dayOf(name)).month : FILLED_IN);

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

const addressOf = (part) => `/notes/${part.toLowerCase().replaceAll(' ', '-')}`;

/**
 * What a person wrote, in the order of the book: the filled-in pages, then a month at a time. All 180 days
 * at once would take more processing than Cloudflare's free plan allows. Without a part, the newest one.
 */
export async function notesPage(context, asked) {
  const { env, me, book } = context;
  const [pages, done] = await Promise.all([written(env, me.who), coloured(env, me.who)]);
  const parts = Map.groupBy(inBookOrder(book, pages), partOf);
  const names = [...parts.keys()];
  const part = asked ? PARTS.find((name) => addressOf(name) === `/notes/${asked}`) : names.at(-1);
  if (asked && !part) return null;

  // The comments keep Cloudflare from rewriting e-mail addresses in what was written, which it does unless it's told not to.
  const entry = ({ page: name, ...saved }) => {
    const day = dayOf(name);
    const { date, month, long } = dateOf(day);
    return html`<article${done.has(day) && raw(' class="on"')}><p class="date" aria-hidden="true">${day ? html`<b>${date}</b> <small>${month.slice(0, 3)}</small>` : icon('notes')}</p>
<h2><a href="${day ? `/day/${day}` : `/book/${name}`}">${day ? `Day ${day}` : labelOf(book, name)}</a></h2>
${day > 0 && html`<p class="hint">${long}${done.has(day) && html`<span class="hide">, coloured in</span>`}</p>`}
<!--email_off-->${noteText(name, saved)}<!--/email_off--></article>
`;
  };

  const at = names.indexOf(part);
  const others = names.some((name) => name !== part);
  const beside = (name) => name && [addressOf(name), name];
  return inside(context, {
    title: 'My notes',
    at: '/notes',
    look: 'all-notes',
    body: html`${head({
      kicker: 'Only shown to you',
      title: html`<h1>My notes</h1>`,
      under: 'You don’t need the right words. Just your own.',
      beside: names.length > 0 && html`<a class="button quiet" href="/settings#copy">${icon('file')}Save everything as a file</a>`,
    })}
<div class="card">
${others && html`<nav class="tabs" aria-label="Your notes by month">${names.map((name) =>
    html`<a href="${addressOf(name)}"${name === part && html` aria-current="page"`}>${name}</a>`)}</nav>`}
${at >= 0 ? (await notes(env, me.who, parts.get(part))).map(entry)
    : html`<p class="empty">${icon('notes')}Nothing written here yet. There’s space for a note on every day’s page.</p>`}</div>
${others && at >= 0 && pager(beside(names[at - 1]), beside(names[at + 1]))}`,
  });
}
