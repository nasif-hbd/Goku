import { dateOf } from '../calendar.js';
import { html, raw, together } from '../html.js';
import { addressOf, dayOf, notebook, noteText } from '../notebook.js';
import { labelOf } from '../parts.js';
import { inside, ways, when } from './layout.js';
import { number } from './numbers.js';

/** What a person wrote, a part at a time. */
export async function notesPage(context, asked) {
  const { me: { who }, book } = context;
  const found = await notebook(context, asked);
  if (!found) return null;
  const { names, part, done, entries } = found;

  // The comments keep Cloudflare from rewriting e-mail addresses in what was written, which it does unless it's told not to.
  const entry = ({ page: name, ...saved }) => {
    const day = dayOf(name);
    return html`<article${done.has(day) && raw(' class="on"')}>${day > 0 && number(day, who, { day })}
<h2><a href="${day ? `/day/${day}` : `/book/${name}`}">${day ? together(`Day ${day}`) : labelOf(book, name)}</a></h2>
${day > 0 && html`<p class="quiet">${together(dateOf(day).long)}${done.has(day) && html`<span class="hide">, coloured in</span>`}</p>`}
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
    stage: html`${when('My notes', 'Only shown to you')}${others && html`
<nav class="parts" aria-label="Your notes by month"><ul>${names.map((name) =>
    html`<li><a href="${addressOf(name)}"${name === part && html` aria-current="page"`}>${name}</a></li>`)}</ul></nav>`}`,
    body: html`<div class="written-down">
${at >= 0 ? entries.map(entry)
    : html`<p class="lead">Nothing written here yet. There’s space for a note on every day’s page.</p>`}
<p class="quiet">You don’t need the right words. Just your own.</p>
<p>For everything that isn’t about a day, there’s your <a href="/notebook">notebook</a>.</p>
${names.length > 0 && html`<p><a class="apart" href="/settings#copy">Save everything as a file</a></p>`}</div>
${others && at >= 0 && ways(beside(names[at - 1]), beside(names[at + 1]))}`,
  });
}
