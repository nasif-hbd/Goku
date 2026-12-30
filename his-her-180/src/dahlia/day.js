import { DAYS, dateOf, days, PHOTO_DAYS, today, weekOf } from '../calendar.js';
import { blocksOf, inline, lockedNote } from '../blocks.js';
import { whole } from '../document.js';
import { html, together } from '../html.js';
import { icon } from '../icons.js';
import { labelOf } from '../parts.js';
import { coloured, doneDays, LONGEST_NOTE, marks, note, UNMARKED } from '../records.js';
import { inside, ways, when } from './layout.js';
import { half, wheel } from './petals.js';

/** A photo day has a ground of its own colour. It is --ground of .photo-day in public/dahlia.css. */
const PHOTO_GROUND = { his: { light: '#ffb31f', dark: '#7a3300' }, her: { light: '#ff8ab4', dark: '#7a0f3d' } };

/** The petals around a day, and the whole flower small in the middle, which leads to all days. */
const bloom = (who, day, now) => html`${wheel(who, day, now)}
<a class="heart" href="/flower" tabindex="-1" aria-hidden="true">${half(who, { ...now, here: day })}</a>`;

/** One of the three things of a day, with a petal of its own. */
const thing = ({ day, open, on, what, title, says }) => html`<div class="thing"><div><h3>${title}</h3>
${says}</div>${open && html`
<button type="button" class="tick" data-mark="${what}" data-day="${day}" aria-pressed="${String(on)}" aria-label="Done: ${title}">${icon('check', 3)}</button>
<p class="status" role="status"></p>`}</div>`;

const box = (day, { text, rev, locked }) => html`${locked ? lockedNote : html`<textarea id="note" aria-describedby="hint" autocomplete="off" maxlength="${LONGEST_NOTE}" data-note="day-${day}" data-rev="${rev}">
${text}</textarea>`}
<p class="hint" id="hint">Only shown to you</p>${!locked && html`
<p class="status" role="status"></p>`}`;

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
  const photo = PHOTO_DAYS.includes(day);
  const nextPhoto = PHOTO_DAYS.find((other) => other >= day);
  const [all, saved] = await Promise.all([marks(env, who), note(env, who, `day-${day}`)]);
  const mine = all.get(day) ?? UNMARKED;
  const done = doneDays(all);
  const from = dateOf(day);
  const step = { day, open };

  return inside(context, {
    title: `Day ${day}`,
    at: day === current ? '/today' : `/day/${day}`,
    look: photo ? 'a-day photo-day' : 'a-day',
    top: photo ? PHOTO_GROUND[who] : undefined,
    body: html`<section class="stage">
${when(day > 99 ? html`<span class="three">${together(`Day ${day}`)}</span>` : together(`Day ${day}`), html`${together(date)}${photo && html` <b>Photo day</b>`}`)}
${open ? html`<button type="button" class="petal" data-mark="done" data-day="${day}" aria-pressed="${String(mine.done)}"><span class="undone">Colour in ${together(`Day ${day}`)}</span><span class="done">Coloured in <small>Undo</small></span></button>
<p class="status" role="status"></p>`
    : html`<p class="petal closed"><span>Colour it in from <span class="word">${together(`${from.date} ${from.month}`)}</span></span></p>`}
${bloom(who, day, { today: current, done })}
<p class="count"><b data-count="${done.size}">${done.size}</b> <span>${days(done.size)}</span> <span>coloured in</span></p>
<div class="words"><h2>${whole(title)}</h2>
<p>${inline(body)}</p></div></section>
<div class="under">
<section class="things"><h2>${together(`Three things for ${day === current ? 'today' : `Day ${day}`}`)}</h2>
${thing({ ...step, what: 'skin', on: mine.skin, title: tonight.head,
    says: html`<ol class="chips">${tonight.chips.map(([text, key]) => html`<li${key && html` class="main"`}>${text}</li> `)}</ol>` })}
${thing({ ...step, what: 'move', on: mine.move, title: move.head,
    says: html`<p>${inline(move.text)}${move.to && html` <a href="/book/${move.to}">${labelOf(book, move.to)}</a>`}</p>` })}
${thing({ ...step, what: 'mind', on: mine.mind, title: mind.head, says: html`<p>${inline(mind.text)}</p>` })}
${open && html`<p class="small">Ticks are only for you. Nothing adds them up.</p>`}</section>
<div class="beside">
<section class="note">${open ? html`<h2><label for="note">Your note</label></h2>
${box(day, saved)}` : html`<h2>Your note</h2>
<p>You can write one here from ${together(from.long)}.</p>`}</section>
${weekOfDay(book, weekOf(day), nextPhoto === day ? (day === current ? 'Today is a photo day.' : together(`Day ${day} is a photo day.`))
    : html`The next photo day is <a href="/day/${nextPhoto}">${together(`Day ${nextPhoto}`)}</a>, ${together(dateOf(nextPhoto).long)}.`)}
${ways(day > 1 && [`/day/${day - 1}`, `Day ${day - 1}`], day < DAYS ? [`/day/${day + 1}`, `Day ${day + 1}`] : ['/closing', 'The last page'])}</div></div>`,
  });
}

/** Today's page until Day 1: the days that are left, and the book's own page for them. */
export async function beforePage(context) {
  const { env, now, me: { who }, book } = context;
  const day = today(now);
  const left = 1 - day;
  const { kicker, title, blocks } = book.pages.before;
  return inside(context, {
    title: title.join(' '),
    at: '/today',
    look: 'a-day before',
    body: html`<section class="stage">
${when(html`<span>${together(`${left} ${days(left)}`)}</span> <span>to go</span>`, together(dateOf(day).long))}
<a class="petal" href="/day/1"><span>${together('Read Day 1')}</span></a>
${bloom(who, 1, { today: day, done: await coloured(env, who) })}
<div class="words"><h2>${together(`Day 1 opens here on ${dateOf(1).long}.`)}</h2>
<p>Until then you can read any page. Nothing can be coloured in yet.</p></div></section>
<div class="under">
<section class="read"><h2>${title.join(' ')}</h2>
<p class="quiet">${together(kicker)}</p>
${blocksOf(blocks, { days: book.days, page: 'before' })}</section>
<div class="beside">${weekOfDay(book, 1, together('Day 1 is a photo day.'))}</div></div>`,
  });
}
