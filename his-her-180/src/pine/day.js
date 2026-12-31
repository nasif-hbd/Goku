import { DAYS, dateOf, days, PHOTO_DAYS, weekOf } from '../calendar.js';
import { blocksOf, inline, lockedNote } from '../blocks.js';
import { asPrinted } from '../course.js';
import { runLine } from '../daily-parts.js';
import { daySections } from '../day-sections.js';
import { whole } from '../document.js';
import { miniFlower } from '../flower.js';
import { html, together } from '../html.js';
import { icon } from '../icons.js';
import { opens, waiting } from '../pace.js';
import { labelOf } from '../parts.js';
import { doneDays, LONGEST_NOTE, marks, note, UNMARKED } from '../records.js';
import { count, inside, pager, theFlower, toMore, top, toPages, toToday } from './layout.js';

const step = ({ art, head, says, tick }) => html`<div class="step"><span class="badge">${icon(art)}</span>
<div><h2>${head}</h2>
${says}</div>${tick && html`${tick}
<p class="status" role="status"></p>`}</div>`;

const noteBox = (day, { text, rev, locked }) => html`<div class="note"><label for="note">Your note</label> <span class="hint" id="hint">Only shown to you</span>
${locked ? lockedNote : html`<textarea id="note" aria-describedby="hint" autocomplete="off" maxlength="${LONGEST_NOTE}" data-note="day-${day}" data-rev="${rev}">
${text}</textarea>
<p class="status" role="status"></p>`}</div>`;

/** The week that a day belongs to: its title, and what it asks the two to talk about. */
const weekOfDay = ({ weeks }, week, more) => html`<section class="card day-week"><h2><a href="/week/${week}">${together(`Week ${week}`)}: ${weeks[week - 1].title.join(' ')}</a></h2>
<p>${weeks[week - 1].ask.join(': ')}</p>
${more}</section>`;

export async function dayPage(context, day) {
  if (day > DAYS) return null;
  const { env, me: { who }, course, book } = context;
  const { title, body, tonight, move, mind } = book.days[day - 1];
  const { reached, current } = course;
  const open = day <= reached;
  const nextPhoto = PHOTO_DAYS.find((other) => other >= day);
  const isPhoto = nextPhoto === day;
  const [found, saved, own] = await Promise.all([marks(env, who), note(env, who, `day-${day}`), open ? daySections(context, day, 'pine', 'card') : {}]);
  const mine = found.get(day) ?? UNMARKED;
  const done = doneDays(found);
  const week = weekOf(day);

  const tick = (what, head) => open && html`<button type="button" class="tick" data-mark="${what}" data-day="${day}" aria-pressed="${String(mine[what])}" aria-label="Done: ${head}">${icon('check', 3)}</button>`;

  return inside(context, {
    title: `Day ${day}`,
    look: 'a-day',
    isPhoto,
    band: html`<div class="top"><div class="wrap"><p class="kicker">${together(course.dateOf(day).long)}${isPhoto && html` <span class="hide">Photo day</span>`}</p>
<h1>${together(`Day ${day}`)} <em>${whole(title)}</em></h1>
<a class="where" href="/flower" aria-label="Your flower">${miniFlower({ who, done, days: [day] })}</a></div></div>`,
    body: html`<div class="lead"><p>${inline(body)}</p>${asPrinted(course, day) && html`
<p class="small">${asPrinted(course, day)}</p>`}</div>
<div class="today">
<section class="card steps">
${step({ art: 'moon', head: tonight.head, tick: tick('skin', tonight.head),
    says: html`<ol class="chips">${tonight.chips.map(([text, key]) => html`<li${key && html` class="main"`}>${text}</li> `)}</ol>` })}
${step({ art: 'footprints', head: move.head, tick: tick('move', move.head),
    says: html`<p>${inline(move.text)}${move.to && html` <a href="/book/${move.to}">${labelOf(book, move.to)}</a>`}</p>` })}
${step({ art: 'brain', head: mind.head, tick: tick('mind', mind.head), says: html`<p>${inline(mind.text)}</p>` })}
</section>
<div class="record">
${open ? html`<button type="button" class="colour" data-mark="done" data-day="${day}" aria-pressed="${String(mine.done)}"><span class="spot">${day}</span>
<span class="undone">Colour in ${together(`Day ${day}`)}</span> <span class="done">Coloured in <small>Undo</small></span></button>
<p class="status" role="status"></p>
${count(done.size, days(done.size), true, runLine(done, reached, day))}
${noteBox(day, saved)}`
    : html`<p class="later">You can colour this day in and write a note ${together(opens(course, day))}.</p>
${count(done.size, days(done.size), true, runLine(done, reached, day))}`}
</div>
</div>
<div class="others">
${own.water}
${own.mood}
${own.rituals}
${own.answers}
${weekOfDay(book, week, html`<p>${isPhoto ? (day === current ? 'Today is a photo day.' : together(`Day ${day} is a photo day.`))
    : html`The next photo day is <a href="/day/${nextPhoto}">${together(`Day ${nextPhoto}`)}</a>, ${together(course.dateOf(nextPhoto).long)}.`}</p>${day === current && html`
<p><a class="onward" href="/plan">Pause for some days</a></p>`}`)}
</div>
${pager(day > 1 && [`/day/${day - 1}`, `Day ${day - 1}`], day < DAYS ? [`/day/${day + 1}`, `Day ${day + 1}`] : ['/closing', 'The last page'])}`,
    links: [theFlower, day !== current && toToday, html`<a href="/week/${week}">Week ${week}</a>`, toMore],
  });
}

/** Today's page while no day is open. Until Day 1 it is the book's own page for that time. */
export function beforePage(context) {
  const { me: { who }, course, book } = context;
  const { title: here, big: [large, small], heading, says, act, day, before } = waiting(context);
  const { kicker, title, blocks } = book.pages.before;
  const next = book.days[day - 1];
  return inside(context, {
    title: before ? title.join(' ') : here,
    look: 'before',
    band: top({ who, kicker: before ? together(kicker) : together(dateOf(course.real).long), title: before ? title : [together(`Day ${day}`), 'waits for you.'] }),
    body: html`<section class="wait"><h2>${together(large)}${small && html` <em>${small}</em>`}</h2>
<p>${before && html`${together(heading)} `}${says}</p>
${act}
<p><a class="onward" href="/day/${day}">Read ${together(`Day ${day}`)}</a></p></section>
${before ? html`<div class="reading">${blocksOf(blocks, { days: book.days, course, page: 'before' })}</div>`
    : html`<section class="card"><h2>${next.title}</h2>
<p>${inline(next.body)}</p></section>`}
${weekOfDay(book, weekOf(day), PHOTO_DAYS.includes(day) && html`<p>${together(`Day ${day} is a photo day.`)}</p>`)}`,
    links: [theFlower, toPages, toMore],
  });
}
