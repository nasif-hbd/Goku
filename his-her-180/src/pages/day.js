import { DAYS, dateOf, days, PHOTO_DAYS, today, weekDays, weekOf } from '../calendar.js';
import { blocksOf, inline, lockedNote } from '../blocks.js';
import { whole } from '../document.js';
import { miniFlower } from '../flower.js';
import { html, together } from '../html.js';
import { icon } from '../icons.js';
import { runLine } from '../daily-parts.js';
import { daySections } from '../day-sections.js';
import { labelOf } from '../parts.js';
import { coloured, doneDays, LONGEST_NOTE, marks, note, UNMARKED } from '../records.js';
import { askCard, cell, chapterOf, monthCard, sectionCards } from './cards.js';
import { head, inside, pager } from './layout.js';

/** Where this day is on the way through all of them. It says nothing about what has been recorded. */
const along = (day) => html`<div class="along"><p><b>Day ${day}</b> of ${DAYS}</p>
<svg viewBox="0 0 ${DAYS} 1" preserveAspectRatio="none" aria-hidden="true"><rect width="${day}" height="1"/></svg>
<a class="more" href="/flower">My 180 days${icon('out')}</a></div>`;

const flowerOf = (who, done, day) => html`<div class="where">${miniFlower({ who, done, days: [day] })}</div>`;

/** One of the three things of a day. */
const step = ({ day, open, on, what, name, art, title, says }) => html`<div class="step ${what}">
${open && html`<button type="button" class="tick" data-mark="${what}" data-day="${day}" aria-pressed="${String(on)}" aria-label="Done: ${title}">${icon('check', 3)}</button>
<p class="status" role="status"></p>`}
<div><h3>${title}</h3>
<p class="meta">${name}</p>
${says}</div>
${icon(art)}</div>`;

function noteCard(day, { text, rev, locked }) {
  const { date, month } = dateOf(day);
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
  const { env, now, me: { who }, book } = context;
  const { date, title, body, tonight, move, mind } = book.days[day - 1];
  const week = weekOf(day);
  const { dates, title: weekTitle, ask } = book.weeks[week - 1];
  const current = today(now);
  const open = day <= current;
  const photo = PHOTO_DAYS.includes(day);
  const [all, saved, own] = await Promise.all([marks(env, who), note(env, who, `day-${day}`), open ? daySections(context, day, 'garden', 'card') : {}]);
  const mine = all.get(day) ?? UNMARKED;
  const done = doneDays(all);
  const calendar = { today: current, done, here: day };
  const nextPhoto = PHOTO_DAYS.find((other) => other >= day);
  const thing = { day, open };

  return inside(context, {
    title: `Day ${day}`,
    at: day === current ? '/today' : `/day/${day}`,
    look: 'a-day',
    body: html`${head({
      kicker: html`<a href="/week/${week}">Week ${week}</a>, ${dates}`,
      title: html`<p class="title">${together(date)}</p>`,
      under: day === current ? 'Today’s page.' : html`${open ? 'An earlier day. It can still be coloured in.' : 'Still to come.'} <a href="/today">Go to today’s page</a>`,
      beside: pager(day > 1 && [`/day/${day - 1}`, `Day ${day - 1}`], day < DAYS ? [`/day/${day + 1}`, `Day ${day + 1}`] : ['/closing', 'The last page']),
    })}
<section class="hero${photo && ' photo'}"><div class="words">
<p class="label">${photo ? html`${icon('camera')}Photo day` : `${chapterOf(day).name} of your flower`}</p>
<h1>Day ${day} <em>${whole(title)}</em></h1>
<p class="lead">${inline(body)}</p>
<div class="record">
${open ? html`<button type="button" class="button colour" data-mark="done" data-day="${day}" aria-pressed="${String(mine.done)}"><span class="undone">Colour in Day ${day}</span><span class="done">${icon('check', 3)}Coloured in <small>Undo</small></span></button>
<p class="status" role="status"></p>`
    : html`<p class="later">${icon('lock')}You can colour this day in and write a note from ${together(date)}.</p>`}
</div>
${along(day)}</div>
${flowerOf(who, done, day)}</section>
<div class="stats">
<section class="card stat"><h2>Week ${week}</h2><span class="square">${icon('week')}</span>
<p class="says"><a href="/week/${week}">${weekTitle.join(' ')}</a></p>
<ol class="seven">${weekDays(week).map((other) => cell(other, calendar, dateOf(other).short[0]))}</ol></section>
${stat('Coloured in', 'flower', html`<span data-count="${done.size}">${done.size}</span> <small>${days(done.size)}</small>`, 'Each one is a dot in your flower.', runLine(done, current, day))}
${stat(nextPhoto === day ? 'Photo day' : 'Next photo day', 'camera', `Day ${nextPhoto}`, together(dateOf(nextPhoto).long))}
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
${open && noteCard(day, saved)}
${own.answers}
</div><div>
${monthCard(calendar)}
${askCard(ask)}
</div></div>
${sectionCards(book)}`,
  });
}

/** Today's page until Day 1: the days that are left, and the book's own page for them. */
export async function beforePage(context) {
  const { env, now, me: { who }, book } = context;
  const day = today(now);
  const left = 1 - day;
  const { kicker, title, blocks } = book.pages.before;
  const done = await coloured(env, who);
  return inside(context, {
    title: title.join(' '),
    here: 'Before Day 1',
    at: '/today',
    look: 'a-day',
    body: html`${head({
      kicker: 'Before Day 1',
      title: html`<p class="title">${together(dateOf(day).long)}</p>`,
      under: 'Nothing can be coloured in yet. Every page can be read already.',
    })}
<section class="hero"><div class="words">
<p class="label">Your 180 days</p>
<h1>${left} ${days(left)} <em>to go</em></h1>
<p class="lead">Day 1 opens here on ${together(dateOf(1).long)}. Until then you can read any page.</p>
<div class="record"><a class="button" href="/day/1">Read Day 1${icon('forward')}</a></div></div>
${flowerOf(who, done, 1)}</section>
<div class="columns"><div>
<section class="card"><p class="caps">${kicker}</p>
<h2>${title.join(' ')}</h2>
${blocksOf(blocks, { days: book.days, page: 'before' })}</section>
</div><div>
${monthCard({ today: day, done })}
${askCard(book.weeks[0].ask)}
</div></div>
${sectionCards(book)}`,
  });
}
