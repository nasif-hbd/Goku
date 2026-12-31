import { nameOf } from '../document.js';
import { html } from '../html.js';
import { head, inside } from './layout.js';

/**
 * A page of cards for what a person keeps besides their days. Each section is { title, body }, with a small line above
 * it, and those with `side` stand on the right where there is room.
 */
export function roomPage(context, { title, line, at, name = at, look, passwords, says = title, sections }) {
  const card = ({ id, kicker, title: heading, body }) => html`<section class="card"${id && html` id="${id}"`}>${kicker && html`<p class="caps">${kicker}</p>
`}<h2>${heading}</h2>
${body}</section>
`;
  const [side, main] = [true, false].map((on) => sections.filter((section) => Boolean(section.side) === on));
  return inside(context, {
    title,
    at: name,
    look: `room ${look}`,
    passwords,
    body: html`${head({ kicker: line ?? nameOf(context.me.who), title: html`<h1>${says}</h1>` })}
${side.length ? html`<div class="columns even"><div>
${main.map(card)}</div><div>
${side.map(card)}</div></div>` : main.map(card)}`,
  });
}
