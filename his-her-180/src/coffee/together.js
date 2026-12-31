import { html } from '../html.js';
import { tiles } from './numbers.js';

/** Both numbers, on the table beside what there is to say about them. `done` has the coloured days of each, or null. */
export const pictures = (done, today) => ({ figure: html`
<div class="two">${['his', 'her'].map((who) => html`<div class="${who}">${tiles(who, { done: done[who], today })}</div>`)}</div>` });
