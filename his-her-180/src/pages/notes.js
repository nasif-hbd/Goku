import { dateOf } from '../calendar.js';
import { html, raw } from '../html.js';
import { icon } from '../icons.js';
import { addressOf, dayOf, notebook, noteText } from '../notebook.js';
import { labelOf } from '../parts.js';
import { head, inside, pager } from './layout.js';

/** What a person wrote, a part at a time. */
export async function notesPage(context, asked) {
  const { book } = context;
  const found = await notebook(context, asked);
  if (!found) return null;
  const { names, part, done, entries } = found;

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
      beside: html`<div class="pager"><a class="button quiet" href="/notebook">${icon('notebook')}Notebook</a>${
        names.length > 0 && html`<a class="button quiet" href="/settings#copy">${icon('file')}Save everything as a file</a>`}</div>`,
    })}
<div class="card">
${others && html`<nav class="tabs" aria-label="Your notes by month">${names.map((name) =>
    html`<a href="${addressOf(name)}"${name === part && html` aria-current="page"`}>${name}</a>`)}</nav>`}
${at >= 0 ? entries.map(entry)
    : html`<p class="empty">${icon('notes')}Nothing written here yet. There’s space for a note on every day’s page.</p>`}</div>
${others && at >= 0 && pager(beside(names[at - 1]), beside(names[at + 1]))}`,
  });
}
