import { DAYS, dateOf, PHOTO_DAYS, today, weekOf } from '../calendar.js';
import { inline, lockedNote } from '../blocks.js';
import { miniFlower } from '../flower.js';
import { html, together } from '../html.js';
import { icon } from '../icons.js';
import { LONGEST_NOTE, marks, note } from '../records.js';
import { labelOf } from './book.js';
import { ACCENT, foot, page, pager, theFlower, toToday, whole } from './layout.js';

const NONE = { done: false, skin: false, move: false, mind: false };

export const doneDays = (all) => new Set([...all].filter(([, m]) => m.done).map(([day]) => day));

const step = ({ art, head, says, tick }) => html`<div class="step"><span class="badge">${icon(art)}</span>
<div><h2>${head}</h2>
${says}</div>${tick && html`${tick}<p class="status" role="status"></p>`}</div>`;

const noteBox = (day, { text, rev, locked }) => html`<section class="note">
<label for="note">Your note</label> <span class="hint" id="hint">Only shown to you</span>
${locked ? lockedNote : html`<textarea id="note" aria-describedby="hint" autocomplete="off" maxlength="${LONGEST_NOTE}" data-note="day-${day}" data-rev="${rev}">
${text}</textarea>
<p class="status" role="status"></p>`}
</section>`;

export async function dayPage({ env, now, me, book }, day) {
  if (day > DAYS) return null;
  const { who } = me;
  const { date, title, body, tonight, move, mind } = book.days[day - 1];
  const current = today(now);
  const open = day <= current;
  const photo = PHOTO_DAYS.includes(day);
  const [all, saved] = await Promise.all([marks(env, who), note(env, who, `day-${day}`)]);
  const mine = all.get(day) ?? NONE;

  const tick = (what, head) => open && html`<button type="button" class="tick" data-mark="${what}" data-day="${day}" aria-pressed="${String(mine[what])}" aria-label="Done: ${head}">${icon('check', 3)}</button>`;

  return page({
    title: `Day ${day}`,
    who,
    look: 'a-day',
    theme: photo ? ACCENT[who] : undefined,
    body: html`<header class="top${photo && ' photo'}"><div class="wrap">
<p class="kicker">${date}</p>
<h1>Day ${day} <em>${whole(title)}</em></h1>
<a class="where" href="/flower" aria-label="Your flower">${miniFlower({ who, done: doneDays(all), days: [day] })}</a>
</div></header>
<main class="wrap">
<p class="lead">${inline(body)}</p>
<section class="card steps" aria-label="Skin, movement and mind">
${step({ art: 'moon', head: tonight.head, tick: tick('skin', tonight.head),
    says: html`<ol class="chips">${tonight.chips.map(([text, key]) => html`<li${key && html` class="key"`}>${text}</li>`)}</ol>` })}
${step({ art: 'footprints', head: move.head, tick: tick('move', move.head),
    says: html`<p>${inline(move.text)}${move.to && html` <a href="/book/${move.to}">${labelOf(book, move.to)}</a>`}</p>` })}
${step({ art: 'brain', head: mind.head, tick: tick('mind', mind.head), says: html`<p>${inline(mind.text)}</p>` })}
</section>
<div class="record">
${open ? html`<button type="button" class="colour" data-mark="done" data-day="${day}" aria-pressed="${String(mine.done)}"><span class="spot">${day}</span>
<span class="undone">Colour in Day ${day}</span><span class="done">Coloured in <small>Undo</small></span></button>
<p class="status" role="status"></p>
${noteBox(day, saved)}`
    : html`<p class="later">You can colour this day in and write a note from ${together(date)}.</p>`}
</div>
${pager(day > 1 && [`/day/${day - 1}`, `Day ${day - 1}`], day < DAYS ? [`/day/${day + 1}`, `Day ${day + 1}`] : ['/closing', 'The last page'])}
</main>
${foot(theFlower, day !== current && toToday, html`<a href="/week/${weekOf(day)}">Week ${weekOf(day)}</a>`)}`,
  });
}
