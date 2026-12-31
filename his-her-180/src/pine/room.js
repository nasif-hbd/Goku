import { html, together } from '../html.js';
import { inside, theFlower, toMore, top, toToday } from './layout.js';

/** "Your cycle" has its last words as the accent line, like the titles of the books. A single word stands alone. */
function accented(title) {
  const [plain, accent] = title.split(/ (.*)/, 2);
  return [plain, accent && `${accent}.`];
}

/** A page of cards for what a person keeps besides their days. */
export const roomPage = (context, { title, line, look, passwords, sections }) => inside(context, {
  title,
  look: `room ${look}`,
  passwords,
  band: top({ who: context.me.who, kicker: typeof line === 'string' ? together(line) : line, title: accented(title), look: 'in-line', again: look === 'together' }),
  body: sections.map(({ id, title: heading, body }) => html`<section class="card"${id && html` id="${id}"`}><h2>${heading}</h2>
${body}</section>
`),
  links: [theFlower, toToday, toMore],
});
