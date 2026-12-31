import { html } from '../html.js';
import { inside, low } from './layout.js';

/** A page of plain sections for what a person keeps besides their days. */
export const roomPage = (context, { title, line, at, name = at, look, passwords, sections }) => inside(context, {
  title,
  at: name,
  look: `room ${look}`,
  passwords,
  body: html`${low(context.me.who, null, title, line)}
<div class="rows">
${sections.map(({ id, title: heading, body }) => html`<section${id && html` id="${id}"`}><h2>${heading}</h2>
${body}</section>
`)}</div>`,
});
