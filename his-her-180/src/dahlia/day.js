import { DAYS, dateOf, days, PHOTO_DAYS, weekOf } from '../calendar.js';
import { asPrinted } from '../course.js';
import { blocksOf, inline } from '../blocks.js';
import { whole } from '../document.js';
import { noteBox } from '../forms.js';
import { html, together } from '../html.js';
import { icon } from '../icons.js';
import { runLine } from '../daily-parts.js';
import { daySections } from '../day-sections.js';
import { opens, waiting } from '../pace.js';
import { labelOf } from '../parts.js';
import { coloured, doneDays, marks, note, UNMARKED } from '../records.js';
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

/** The week that a day belongs to: its title, and what it asks the two to talk about. */
const weekOfDay = ({ weeks }, week, photo) => html`<section class="week"><h2><a href="/week/${week}">${together(`Week ${week}`)}: ${weeks[week - 1].title.join(' ')}</a></h2>
<p>${weeks[week - 1].ask.join(': ')}</p>
${photo && html`<p>${photo}</p>`}</section>`;

export async function dayPage(context, day) {
  if (day > DAYS) return null;
  const { env, me: { who }, course, book } = context;
  const { title, body, tonight, move, mind } = book.days[day - 1];
  const { reached, current } = course;
  const open = day <= reached;
  const photo = PHOTO_DAYS.includes(day);
  const nextPhoto = PHOTO_DAYS.find((other) => other >= day);
  const [all, saved, own] = await Promise.all([marks(env, who), note(env, who, `day-${day}`), open ? daySections(context, day, 'dahlia') : {}]);
  const mine = all.get(day) ?? UNMARKED;
  const done = doneDays(all);
  const date = course.dateOf(day);
  const step = { day, open };

  return inside(context, {
    title: `Day ${day}`,
    at: day === current ? '/today' : `/day/${day}`,
    look: photo ? 'a-day photo-day' : 'a-day',
    top: photo ? PHOTO_GROUND[who] : undefined,
    body: html`<section class="stage">
${when(day > 99 ? html`<span class="three">${together(`Day ${day}`)}</span>` : together(`Day ${day}`), html`${together(date.long)}${photo && html` <b>Photo day</b>`}`)}
${open ? html`<button type="button" class="petal" data-mark="done" data-day="${day}" aria-pressed="${String(mine.done)}"><span class="undone">Colour in ${together(`Day ${day}`)}</span><span class="done">Coloured in <small>Undo</small></span></button>
<p class="status" role="status"></p>`
    : html`<p class="petal closed"><span>Colour it in ${course.start === null ? 'once you’ve started' : html`from <span class="word">${together(`${date.date} ${date.month}`)}</span>`}</span></p>`}
${bloom(who, day, { reached, current, done })}
<p class="count"><b data-count="${done.size}">${done.size}</b> <span>${days(done.size)}</span> <span>coloured in</span> ${runLine(done, reached, day)}</p>
<div class="words"><h2>${whole(title)}</h2>
<p>${inline(body)}</p>${asPrinted(course, day) && html`
<p class="small">${asPrinted(course, day)}</p>`}${day === current && html`
<p><a class="onward" href="/plan">Pause for some days</a></p>`}</div></section>
<div class="under">
<section class="things"><h2>${together(`Three things for ${day === current ? 'today' : `Day ${day}`}`)}</h2>
${thing({ ...step, what: 'skin', on: mine.skin, title: tonight.head,
    says: html`<ol class="chips">${tonight.chips.map(([text, key]) => html`<li${key && html` class="main"`}>${text}</li> `)}</ol>` })}
${thing({ ...step, what: 'move', on: mine.move, title: move.head,
    says: html`<p>${inline(move.text)}${move.to && html` <a href="/book/${move.to}">${labelOf(book, move.to)}</a>`}</p>` })}
${thing({ ...step, what: 'mind', on: mine.mind, title: mind.head, says: html`<p>${inline(mind.text)}</p>` })}
${open && html`<p class="small">Ticks are only for you. Nothing adds them up.</p>`}</section>
${own.rituals}
<div class="beside">
${own.water}
${own.mood}
<section class="note">${open ? html`<h2><label for="note">Your note</label></h2>
${noteBox(day, saved)}` : html`<h2>Your note</h2>
<p>You can write one here ${together(opens(course, day))}.</p>`}</section>
${own.answers}
${weekOfDay(book, weekOf(day), nextPhoto === day ? (day === current ? 'Today is a photo day.' : together(`Day ${day} is a photo day.`))
    : html`The next photo day is <a href="/day/${nextPhoto}">${together(`Day ${nextPhoto}`)}</a>, ${together(course.dateOf(nextPhoto).long)}.`)}
${ways(day > 1 && [`/day/${day - 1}`, `Day ${day - 1}`], day < DAYS ? [`/day/${day + 1}`, `Day ${day + 1}`] : ['/closing', 'The last page'])}</div></div>`,
  });
}

/** Today's page while no day is open. Until Day 1 it has the book's own page for that time. */
export async function beforePage(context) {
  const { env, me: { who }, course, book } = context;
  const { title: here, big, heading, says, act, day, before } = waiting(context);
  const { kicker, title, blocks } = book.pages.before;
  const { title: next, body } = book.days[day - 1];
  return inside(context, {
    title: before ? title.join(' ') : here,
    at: '/today',
    look: 'a-day before',
    body: html`<section class="stage">
${when(html`<span>${together(big[0])}</span>${big[1] && html` <span>${big[1]}</span>`}`, together(dateOf(course.real).long))}
<a class="petal" href="/day/${day}"><span>${together(`Read Day ${day}`)}</span></a>
${bloom(who, day, { ...course, done: await coloured(env, who) })}
<div class="words"><h2>${together(heading)}</h2>
<p>${says}</p>
${act}</div></section>
<div class="under">
<section class="read">${before ? html`<h2>${title.join(' ')}</h2>
<p class="quiet">${together(kicker)}</p>
${blocksOf(blocks, { days: book.days, course, page: 'before' })}` : html`<h2>${next}</h2>
<p>${inline(body)}</p>`}</section>
<div class="beside">${weekOfDay(book, weekOf(day), PHOTO_DAYS.includes(day) && together(`Day ${day} is a photo day.`))}</div></div>`,
  });
}
