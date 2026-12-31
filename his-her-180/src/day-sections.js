// What a day's page has besides the book's own words and the note: a person's own things, each as a section of its own.
// They are the same in every look.

import { cycleSection } from './cycle.js';
import { dailyParts } from './daily.js';
import { nameOf } from './document.js';
import { html } from './html.js';
import { icon } from './icons.js';
import { labelOf } from './parts.js';
import { TIMES } from './plan.js';

const LONGEST_RITUAL = 120;

/** What to type for a new ritual. */
const newRitual = html`<details class="adding"><summary>${icon('plus')}<span>Add a ritual</span></summary>
<form data-daily="ritual">
<label for="ritual">What do you want to do?</label>
<input id="ritual" name="title" maxlength="${LONGEST_RITUAL}" autocomplete="off" required>
<label for="ritual-time">When?</label>
<select id="ritual-time" name="time">${Object.entries(TIMES).map(([time, label]) => html`<option value="${time}"${time === 'any' && html` selected`}>${label}</option>`)}</select>
<p class="status" role="alert"></p>
<button class="button">Add</button>
</form></details>`;

const timer = html`<div class="timer"><button type="button" class="button quiet" data-do="timer" aria-pressed="false">${icon('timer')}<span>Start a timer</span></button> <b role="timer" hidden></b>
<p class="status" role="status"></p>
<p class="small">It nudges you every five minutes, for as long as this page is open.</p></div>`;

/**
 * The sections of a day: { water, mood, rituals, answers }. `look` is the one that shows them, and `kind` a class for
 * each. The last one has the period tracker and the private questions, if the book has them.
 */
export async function daySections(context, day, look, kind = '') {
  const { book, me: { who } } = context;
  const { plan, water, mood, rituals, answers } = await dailyParts(context, day, look);
  const names = (name) => [kind, `day-${name}`].filter(Boolean).join(' ');
  const cycle = await cycleSection(context, day, names('answers'));
  return {
    water: html`<section class="${names('water')}"><h2>Water</h2>
${water}
<p><a class="onward" href="/water">Reminders and other amounts</a></p>${plan.together && html`
<p class="small">${nameOf(who === 'his' ? 'her' : 'his')} can see this and your coloured days. <a href="/together">Together</a></p>`}</section>`,
    mood: html`<section class="${names('mood')}"><h2>How do you feel?</h2>
${mood}</section>`,
    rituals: html`<section class="${names('rituals')}"><h2>Your own rituals</h2>
${rituals}
${newRitual}
${timer}</section>`,
    answers: html`${cycle}${answers && html`<section class="${names('answers')}"><details><summary><h2>${book.questions.title}</h2></summary>
<p class="small">${book.questions.line}</p>
${answers}
${book.questions.page && html`<p><a class="onward" href="/book/${book.questions.page}">${labelOf(book, book.questions.page)}</a></p>`}</details></section>`}`,
  };
}
