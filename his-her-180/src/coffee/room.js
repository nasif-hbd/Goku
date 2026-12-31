import { html } from '../html.js';
import { inside, when } from './layout.js';

/** A page of plain sections for what a person keeps besides their days. `figure` is a picture that belongs to all of it. */
export const roomPage = (context, { title, line, at, name = at, look, passwords, figure, sections }) => inside(context, {
  title,
  at: name,
  look: `room ${look}`,
  passwords,
  stage: html`${when(title, line)}${figure}`,
  body: html`<div class="rows">
${sections.map(({ id, title: heading, body }) => html`<section${id && html` id="${id}"`}><h2>${heading}</h2>
${body}</section>
`)}</div>`,
});
