import { html } from '../html.js';
import { tiles } from './numbers.js';

/** Both numbers, on the table beside what there is to say about them. `both` has { done, course } of each, or null. */
export const pictures = (both) => ({ figure: html`
<div class="two">${['his', 'her'].map((who) => html`<div class="${who}">${tiles(who, { ...both[who]?.course, done: both[who]?.done ?? null })}</div>`)}</div>` });
