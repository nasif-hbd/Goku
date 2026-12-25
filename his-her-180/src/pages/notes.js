import { cellsOf, lockedNote } from '../blocks.js';
import { dateOf } from '../calendar.js';
import { html } from '../html.js';
import { notes } from '../records.js';
import { labelOf } from './book.js';
import { foot, page, theFlower, top, toToday } from './layout.js';

/** Everything a person wrote, in the order of the book. */
export async function notesPage({ env, me, book }) {
  const dayOf = (name) => Number(name.replace('day-', '')) || 0;
  const place = (name) => (dayOf(name) ? book.order.length + dayOf(name) : book.order.indexOf(name));
  const all = (await notes(env, me.who)).sort((a, b) => place(a.page) - place(b.page));

  const written = ({ page: name, text, locked }) => {
    const day = dayOf(name);
    const says = locked ? lockedNote
      : day ? html`<p class="written">${text}</p>`
        : html`<table class="kept">${cellsOf(text).filter((cells) => cells.some(Boolean)).map((cells) => html`<tr>${cells.map((cell) => html`<td>${cell}</td>`)}</tr>`)}</table>`;
    return html`<article><h2><a href="${day ? `/day/${day}` : `/book/${name}`}">${day ? `Day ${day}` : labelOf(book, name)}</a></h2>
${day > 0 && html`<p class="hint">${dateOf(day).long}</p>`}
${says}</article>
`;
  };

  return page({
    title: 'Your notes',
    who: me.who,
    body: html`${top({ kicker: 'Only shown to you', title: ['Your', 'notes.'], look: 'one' })}
<main class="wrap written-pages">
${all.length ? all.map(written) : html`<p>Nothing written yet. There’s space for a note on every day’s page.</p>`}
</main>
${foot(theFlower, toToday)}`,
  });
}
