import { DAYS, dateOf, days, PHOTO_DAYS, weekDays, weekOf } from '../calendar.js';
import { asPrinted, weekDates } from '../course.js';
import { blocksOf, inline, lockedNote } from '../blocks.js';
import { whole } from '../document.js';
import { html, together } from '../html.js';
import { icon } from '../icons.js';
import { runLine } from '../daily-parts.js';
import { daySections } from '../day-sections.js';
import { opens, waiting } from '../pace.js';
import { labelOf } from '../parts.js';
import { coloured, doneDays, LONGEST_NOTE, marks, note, UNMARKED } from '../records.js';
import { askCard, cell, chapterOf, monthCard, sectionCards } from './cards.js';
import { head, inside, pager } from './layout.js';

/** Where this day is on the way through all of them. It says nothing about what has been recorded. */
const along = (day) => html`<div class="along"><p><b>Day ${day}</b> of ${DAYS}</p>
<svg viewBox="0 0 ${DAYS} 1" preserveAspectRatio="none" aria-hidden="true"><rect width="${day}" height="1"/></svg>
<a class="more" href="/flower">My 180 days${icon('out')}</a></div>`;

const flowerOf = ({ drawing: { miniFlower } }, who, done, day) => html`<div class="where">${miniFlower({ who, done, days: [day] })}</div>`;

/** One of the three things of a day. */
const step = ({ day, open, on, what, name, art, title, says }) => html`<div class="step ${what}">
${open && html`<button type="button" class="tick" data-mark="${what}" data-day="${day}" aria-pressed="${String(on)}" aria-label="Done: ${title}">${icon('check', 3)}</button>
<p class="status" role="status"></p>`}
<div><h3>${title}</h3>
<p class="meta">${name}</p>
${says}</div>
${icon(art)}</div>`;

function noteCard(day, { date, month }, { text, rev, locked }) {
  return html`<section class="card note"><h2><label for="note">Your note</label></h2>
<p class="pill" aria-hidden="true">${date} ${month.slice(0, 3)}</p>
${locked ? lockedNote : html`<textarea id="note" aria-describedby="hint" autocomplete="off" maxlength="${LONGEST_NOTE}" data-note="day-${day}" data-rev="${rev}">
${text}</textarea>`}
<p class="hint" id="hint">${icon('lock')}Only shown to you</p>${!locked && html`
<p class="status" role="status"></p>`}</section>`;
}

const stat = (title, art, big, small, more) => html`<section class="card stat"><h2>${title}</h2><span class="square">${icon(art)}</span>
<p class="big">${big}</p>
<p class="small">${small}</p>${more}</section>`;

export async function dayPage(context, day) {
  if (day > DAYS) return null;
  const { env, me: { who }, course, book, skin } = context;
  const { title, body, tonight, move, mind } = book.days[day - 1];
  const date = course.dateOf(day);
  const week = weekOf(day);
  const { title: weekTitle, ask } = book.weeks[week - 1];
  const { reached, current } = course;
  const open = day <= reached;
  const photo = PHOTO_DAYS.includes(day);
  const [all, saved, own] = await Promise.all([marks(env, who), note(env, who, `day-${day}`), open ? daySections(context, day, skin.name, 'card') : {}]);
  const mine = all.get(day) ?? UNMARKED;
  const done = doneDays(all);
  const calendar = { course, reached, current, done, here: day };
  const nextPhoto = PHOTO_DAYS.find((other) => other >= day);
  const thing = { day, open };

  return inside(context, {
    title: `Day ${day}`,
    at: day === current ? '/today' : `/day/${day}`,
    look: 'a-day',
    body: html`${head({
      kicker: html`<a href="/week/${week}">Week ${week}</a>, ${weekDates(course, week)}`,
      title: html`<p class="title">${together(date.long)}</p>`,
      under: html`${day === current ? 'Today’s page.' : html`${open ? 'An earlier day. It can still be coloured in.' : 'Still to come.'} <a href="/today">Go to today’s page</a>`}${asPrinted(course, day) && html` <span class="printed">${asPrinted(course, day)}</span>`}`,
      beside: pager(day > 1 && [`/day/${day - 1}`, `Day ${day - 1}`], day < DAYS ? [`/day/${day + 1}`, `Day ${day + 1}`] : ['/closing', 'The last page']),
    })}
<section class="hero${photo && ' photo'}"><div class="words">
<p class="label">${photo ? html`${icon('camera')}Photo day` : `${skin.drawing.nameOfPart(chapterOf(day))} of your flower`}</p>
<h1>Day ${day} <em>${whole(title)}</em></h1>
<p class="lead">${inline(body)}</p>
<div class="record">
${open ? html`<button type="button" class="button colour" data-mark="done" data-day="${day}" aria-pressed="${String(mine.done)}"><span class="undone">Colour in Day ${day}</span><span class="done">${icon('check', 3)}Coloured in <small>Undo</small></span></button>
<p class="status" role="status"></p>`
    : html`<p class="later">${icon('lock')}You can colour this day in and write a note ${together(opens(course, day))}.</p>`}
</div>
${along(day)}${day === current && html`
<p class="small"><a class="onward" href="/plan">Pause for some days</a></p>`}</div>
${flowerOf(skin, who, done, day)}</section>
<div class="stats">
<section class="card stat"><h2>Week ${week}</h2><span class="square">${icon('week')}</span>
<p class="says"><a href="/week/${week}">${weekTitle.join(' ')}</a></p>
<ol class="seven">${weekDays(week).map((other) => cell(other, calendar, course.dateOf(other).short[0]))}</ol></section>
${stat('Coloured in', 'flower', html`<span data-count="${done.size}">${done.size}</span> <small>${days(done.size)}</small>`, `Each one is a ${skin.drawing.oneDay} in your flower.`, runLine(done, reached, day))}
${stat(nextPhoto === day ? 'Photo day' : 'Next photo day', 'camera', `Day ${nextPhoto}`, together(course.dateOf(nextPhoto).long))}
</div>${open && html`
<div class="daily">${own.water}
${own.mood}</div>`}
<div class="columns"><div>
<section class="card things"><p class="caps">Skin, movement and mind</p>
<h2>Three things for ${day === current ? 'today' : `Day ${day}`}</h2>
${step({ ...thing, what: 'skin', on: mine.skin, name: 'Skin', art: 'moon', title: tonight.head,
    says: html`<ol class="chips">${tonight.chips.map(([text, key]) => html`<li${key && html` class="main"`}>${text}</li>`)}</ol>` })}
${step({ ...thing, what: 'move', on: mine.move, name: 'Movement', art: 'footprints', title: move.head,
    says: html`<p>${inline(move.text)}${move.to && html` <a href="/book/${move.to}">${labelOf(book, move.to)}</a>`}</p>` })}
${step({ ...thing, what: 'mind', on: mine.mind, name: 'Mind', art: 'brain', title: mind.head, says: html`<p>${inline(mind.text)}</p>` })}
${open && html`<p class="footnote">${icon('heart')}Ticks are only for you. Nothing adds them up.</p>`}</section>
${own.rituals}
${open && noteCard(day, date, saved)}
${own.answers}
</div><div>
${monthCard(skin, calendar)}
${askCard(ask)}
</div></div>
${sectionCards(book)}`,
  });
}

/** Today's page while no day is open. Until Day 1 it has the book's own page for that time. */
export async function beforePage(context) {
  const { env, me: { who }, course, book, skin } = context;
  const { title: here, big: [large, small], heading, says, act, day, before, over } = waiting(context);
  const { title, blocks } = book.pages.before;
  const { title: next, body } = book.days[day - 1];
  const done = await coloured(env, who);
  return inside(context, {
    title: before ? title.join(' ') : here,
    here,
    at: '/today',
    look: 'a-day',
    body: html`${head({
      kicker: here,
      title: html`<p class="title">${together(dateOf(course.real).long)}</p>`,
    })}
<section class="hero"><div class="words">
<p class="label">Your 180 days</p>
<h1>${large}${small && html` <em>${small}</em>`}</h1>
<p class="lead"><b>${together(heading)}</b> ${says}</p>
<div class="record">${act}${before && html`
<p><a class="onward" href="/day/1">Read Day 1</a></p>`}</div></div>
${flowerOf(skin, who, done, day)}</section>
<div class="columns"><div>
${before ? html`<section class="card">${over !== here && html`<p class="caps">${over}</p>
`}<h2>${title.join(' ')}</h2>
${blocksOf(blocks, { days: book.days, course, page: 'before' })}</section>` : html`<section class="card"><p class="caps">Day ${day}</p>
<h2>${next}</h2>
<p>${inline(body)}</p>
<p><a class="onward" href="/day/${day}">Read Day ${day}</a></p></section>`}
</div><div>
${monthCard(skin, { course, ...course, done, here: day })}
${askCard(book.weeks[weekOf(day) - 1].ask)}
</div></div>
${sectionCards(book)}`,
  });
}
