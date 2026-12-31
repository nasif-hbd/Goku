import { DAYS, dateOf, days, PHOTO_DAYS, today, weekOf } from '../calendar.js';
import { blocksOf, inline } from '../blocks.js';
import { whole } from '../document.js';
import { noteBox } from '../forms.js';
import { html, together } from '../html.js';
import { icon } from '../icons.js';
import { runLine } from '../daily-parts.js';
import { daySections } from '../day-sections.js';
import { labelOf } from '../parts.js';
import { coloured, doneDays, marks, note, UNMARKED } from '../records.js';
import { count, inside, ways, when } from './layout.js';
import { cup, number, tiles } from './numbers.js';

/** All days, small, which lead to the page that has them large. The one that is open has a ring. */
const all = (who, now) => html`<a class="all" href="/flower" aria-label="All 180 days">${tiles(who, now)}</a>`;

/** One of the three things of a day. */
const thing = ({ day, open, on, what, title, says }) => html`<div class="thing"><div><h3>${title}</h3>
${says}</div>${open && html`
<button type="button" class="tick" data-mark="${what}" data-day="${day}" aria-pressed="${String(on)}" aria-label="Done: ${title}">${icon('check', 3)}</button>
<p class="status" role="status"></p>`}</div>`;

/** The week that a day belongs to: its title, and what it asks the two to talk about. */
const weekOfDay = ({ weeks }, week, photo) => html`<section class="week"><h2><a href="/week/${week}">${together(`Week ${week}`)}: ${weeks[week - 1].title.join(' ')}</a></h2>
<p>${weeks[week - 1].ask.join(': ')}</p>
<p>${photo}</p></section>`;

export async function dayPage(context, day) {
  if (day > DAYS) return null;
  const { env, now, me: { who }, book } = context;
  const { date, title, body, tonight, move, mind } = book.days[day - 1];
  const current = today(now);
  const open = day <= current;
  const nextPhoto = PHOTO_DAYS.find((other) => other >= day);
  const [found, saved, own] = await Promise.all([marks(env, who), note(env, who, `day-${day}`), open ? daySections(context, day, 'coffee') : {}]);
  const mine = found.get(day) ?? UNMARKED;
  const done = doneDays(found);
  const from = dateOf(day);
  const step = { day, open };

  return inside(context, {
    title: `Day ${day}`,
    at: day === current ? '/today' : `/day/${day}`,
    look: 'a-day',
    stage: html`${when(together(`Day ${day}`), html`${together(date)}${nextPhoto === day && html` <b>Photo day</b>`}`)}
${count(done.size, days(done.size), true, runLine(done, current, day))}
${all(who, { today: current, done, here: day })}
${open ? html`<button type="button" class="pour" data-mark="done" data-day="${day}" aria-pressed="${String(mine.done)}">${cup(day, who)}<span class="label"><span class="undone">Colour in ${together(`Day ${day}`)}</span> <span class="done">Coloured in <small>Undo</small></span></span></button>
<p class="status" role="status"></p>`
    : html`<p class="pour closed">${number(day, who)}<span class="label">Colour it in from ${together(`${from.date} ${from.month}`)}</span></p>`}`,
    body: html`<div class="words"><h2>${whole(title)}</h2>
<p>${inline(body)}</p></div>
<section class="things"><h2 class="hide">Three things for ${day === current ? 'today' : `Day ${day}`}</h2>
${thing({ ...step, what: 'skin', on: mine.skin, title: tonight.head,
    says: html`<ol class="chips">${tonight.chips.map(([text, key]) => html`<li${key && html` class="main"`}>${text}</li> `)}</ol>` })}
${thing({ ...step, what: 'move', on: mine.move, title: move.head,
    says: html`<p>${inline(move.text)}${move.to && html` <a href="/book/${move.to}">${labelOf(book, move.to)}</a>`}</p>` })}
${thing({ ...step, what: 'mind', on: mine.mind, title: mind.head, says: html`<p>${inline(mind.text)}</p>` })}
${open && html`<p class="small">Ticks are only for you. Nothing adds them up.</p>`}</section>
${own.water}
${own.mood}
${own.rituals}
<section class="note">${open ? html`<h2><label for="note">Your note</label></h2>
${noteBox(day, saved)}` : html`<h2>Your note</h2>
<p>You can write one here from ${together(from.long)}.</p>`}</section>
${own.answers}
${weekOfDay(book, weekOf(day), nextPhoto === day ? (day === current ? 'Today is a photo day.' : together(`Day ${day} is a photo day.`))
    : html`The next photo day is <a href="/day/${nextPhoto}">${together(`Day ${nextPhoto}`)}</a>, ${together(dateOf(nextPhoto).long)}.`)}
${ways(day > 1 && [`/day/${day - 1}`, `Day ${day - 1}`], day < DAYS ? [`/day/${day + 1}`, `Day ${day + 1}`] : ['/closing', 'The last page'])}`,
  });
}

/** Today's page until Day 1: how many days are left, and the book's own page for them. */
export async function beforePage(context) {
  const { env, now, me: { who }, book } = context;
  const day = today(now);
  const left = 1 - day;
  const { kicker, title, blocks } = book.pages.before;
  return inside(context, {
    title: title.join(' '),
    at: '/today',
    look: 'a-day before',
    stage: html`${when(`${left} ${days(left)} to go`, together(dateOf(day).long))}
${all(who, { today: day, done: await coloured(env, who) })}
<a class="pour" href="/day/1">${number(left, who)}<span class="label">${together('Read Day 1')}</span></a>`,
    body: html`<div class="words"><h2>${together(`Day 1 opens here on ${dateOf(1).long}.`)}</h2>
<p>Until then you can read any page. Nothing can be coloured in yet.</p></div>
<section class="read"><h2>${title.join(' ')}</h2>
<p class="quiet">${together(kicker)}</p>
${blocksOf(blocks, { days: book.days, page: 'before' })}</section>
${weekOfDay(book, 1, together('Day 1 is a photo day.'))}`,
  });
}
