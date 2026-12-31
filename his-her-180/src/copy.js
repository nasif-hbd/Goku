// Everything a person has recorded, as one file to keep. It opens without the site and without a
// connection. All of it at once would take more processing than Cloudflare's free plan allows for
// one request, so it is made in parts, and public/record.js puts them together.

import { lockedNote } from './blocks.js';
import { DAYS, dateOf, days, isoDate, today } from './calendar.js';
import { listOf } from './companion.js';
import { cycleCopy } from './cycle.js';
import { inLitres } from './daily-parts.js';
import { wordmark } from './document.js';
import { drawers, namesOf } from './drawers.js';
import { entries, madeOn } from './entries.js';
import { flower } from './flower.js';
import { html, raw } from './html.js';
import { reply } from './http.js';
import { dayOf, inBookOrder, noteText, partOf } from './notebook.js';
import { labelOf } from './parts.js';
import { MOODS } from './plan.js';
import { doneDays, marks, notes, written } from './records.js';

// Part 0 is the top with the flower, part 1 the filled-in pages, then ten days each. After those come the cycle and the notebook, and
// the conversations with the companion, five to a part.
const NOTEBOOK = 2 + DAYS / 10;
const CHATS = 5;
export const COPY_PARTS = NOTEBOOK + 1 + 4;
const partOfCopy = (name) => (dayOf(name) ? 2 + Math.floor((dayOf(name) - 1) / 10) : 1);

const TICKS = { skin: 'skin', move: 'movement', mind: 'mind' };

// The colours of public/app.css. This file may be printed, and paper gets no backgrounds: what has to be seen on it
// is drawn with borders.
const STYLE = raw(`
.his { --petal: #fbeebc; --lit: #b57f0c; --on-lit: #1a1203; --heart: #dc93a0; }
.her { --petal: #fbe3e1; --lit: #b04f66; --on-lit: #fff; --heart: #e2b74e; }
*, ::before, ::after { box-sizing: border-box; margin: 0; }
body { background: #f7f7f3; color: #343731; font: 400 1rem/1.6 'DM Sans', system-ui, sans-serif; overflow-wrap: break-word; -webkit-text-size-adjust: 100%; }
header, main { padding: 1.6rem max(1.25rem, 50% - 20rem); }
header { background: #f0e2d7; }
h1 { font-size: 2.2rem; line-height: 1.2; letter-spacing: -.036em; }
h1 b { margin-left: .12em; color: #93534a; font-size: .52em; font-weight: 600; vertical-align: .72em; }
h2 { margin: 2.2rem 0 .9rem; font-size: 1.4rem; letter-spacing: -.022em; break-after: avoid; }
article { margin-bottom: .8rem; padding: 1.05rem 1.25rem 1.15rem; border: 1px solid #e7e8df; border-radius: .9rem; background: #fffefa; break-inside: avoid; }
h3 { font-size: 1.06rem; line-height: 1.5; }
.day h3 { position: relative; padding-left: 1.6rem; }
.day h3::before { content: ''; position: absolute; left: 0; top: .32rem; width: 1rem; height: 1rem; border: 1.5px solid #878d7b; border-radius: 50%; }
.on h3::before { border: .5rem solid var(--lit); }
.quiet { color: #676e60; font-size: .875rem; }
.written, .kept { margin-top: .45rem; }
.written { white-space: pre-wrap; }
.kept { width: 100%; border-spacing: 0; }
.kept td { padding: .3rem .7rem .15rem 0; vertical-align: top; }
.flower { display: block; width: 100%; max-width: 22rem; margin: .4rem auto 0; }
.petals { fill: var(--petal); stroke: var(--lit); stroke-opacity: .55; stroke-width: 1.5; }
.leaves { fill: #dbe5cf; stroke: #7e8f69; stroke-width: 1.5; }
.flower text { fill: #343731; font-size: 7.95px; text-anchor: middle; }
.heart circle { fill: var(--heart); }
.heart text { font-size: 13.5px; font-weight: 700; }
.dot circle { fill: #fffefa; stroke: #7a6a4a; stroke-opacity: .5; stroke-width: .8; }
.dot.photo circle { stroke: var(--lit); stroke-opacity: 1; stroke-width: 2.4; }
.dot.on circle { fill: var(--lit); }
.dot.on text { fill: var(--on-lit); font-weight: 700; }
@media print {
  body, header, article { background: none; }
  header { padding-block: 0; }
}
`);

const front = ({ now, me }, done, empty) => {
  const saved = dateOf(today(now));
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${me.who}180, saved on ${saved.long} ${saved.year}</title>
<style>${STYLE}</style>
</head>
<body class="${me.who}">
<header><h1>${wordmark(me.who)}</h1><p>Saved on ${saved.long} ${saved.year}</p></header>
<main>
${flower({ who: me.who, done, numbers: true, label: `${done.size} ${days(done.size)} coloured in` })}
${empty && html`<p>Nothing is recorded yet.</p>`}
`;
};

const END = raw(`</main>
</body>
</html>
`);

/** What else is kept of a day: { water, mood, done, answers }, a line for each. */
function kept(book, { water, mood, done, answers }, rituals) {
  const ml = water.reduce((sum, glass) => sum + glass.ml, 0);
  const asked = book.questions?.list.filter(({ id }) => answers[id] !== undefined).map(({ id, ask, answers: some }) => `${ask} ${some[answers[id]]}`) ?? [];
  const own = rituals.filter(({ id }) => done.includes(id)).map(({ title }) => title).join(', ');
  return [ml > 0 && `Water: ${inLitres(ml)}`, mood && `Felt: ${MOODS[mood]}`, own && `Own rituals: ${own}`, ...asked]
    .filter(Boolean).map((line) => html`<p>${line}</p>
`);
}

/** What is recorded on one page. `mine` is a day's { done, skin, move, mind }, and `more` what else is kept of it. */
function entry({ book, course }, name, mine, text, more) {
  const day = dayOf(name);
  const ticks = Object.keys(TICKS).filter((what) => mine?.[what]).map((what) => TICKS[what]).join(', ');
  const marked = [mine?.done && 'Coloured in', ticks && `Ticked: ${ticks}`].filter(Boolean).join('. ');
  return html`<article${day > 0 && raw(` class="day${mine?.done ? ' on' : ''}"`)}><h3>${day ? `Day ${day}` : labelOf(book, name)}</h3>
${day > 0 && html`<p class="quiet">${course.dateOf(day).long}</p>`}
${marked && html`<p>${marked}.</p>`}
${more}${text && noteText(name, text)}</article>
`;
}

/** The notebook, all of it. */
async function notebookPart({ env, me }) {
  const { all, locked } = await entries(env, me.who);
  return html`${(all.length > 0 || locked) && html`<h2>Notebook</h2>
`}${locked && lockedNote}${all.map((page) => html`<article><h3>${page.title}</h3>
<p class="quiet">${[page.topic, madeOn(page)].filter(Boolean).join(', ')}</p>${page.link && html`
<p><a href="${page.link}">${page.link}</a></p>`}
<p class="written">${page.text}</p></article>
`)}`;
}

/** Five of the conversations with the companion. */
async function chatsPart({ env, me }, number) {
  const { value, locked } = await listOf(env, me.who);
  const some = (value ?? []).slice(number * CHATS, (number + 1) * CHATS);
  const all = await drawers(env, me.who, some.map(({ id }) => `chat-${id}`));
  return html`${number === 0 && (some.length > 0 || locked) && html`<h2>Companion</h2>
`}${number === 0 && locked && lockedNote}${some.map(({ at }, i) => html`<article><p class="quiet">${dateOf(today(at)).long}</p>
${all[i].locked ? lockedNote : (all[i].value?.turns ?? []).map((turn) => html`<h3 class="written">${turn.ask}</h3>
<p class="written">${turn.reply}</p>
`)}</article>
`)}`;
}

async function copy(context) {
  const { env, now, me, body, course, bookOf } = context;
  const number = body?.part;
  if (!Number.isInteger(number) || number < 0 || number >= COPY_PARTS) return reply(400);
  const book = await bookOf(env, me.who);
  const answer = (...pieces) => reply(200, { name: `${me.who}180-${isoDate(now)}.html`, html: String(html`${pieces}`) });

  if (number === NOTEBOOK) return answer(book.cycle && await cycleCopy(context), await notebookPart(context));
  if (number > NOTEBOOK) return answer(await chatsPart(context, number - NOTEBOOK - 1), number === COPY_PARTS - 1 && END);
  const [all, withNote, withMore] = await Promise.all([marks(env, me.who), written(env, me.who), namesOf(env, me.who, 'day')]);
  const marked = [...all].filter(([, mine]) => Object.values(mine).some(Boolean)).map(([day]) => `day-${day}`);
  const recorded = inBookOrder(book, [...new Set([...withNote, ...marked, ...withMore])]);
  if (number === 0) return answer(front(context, doneDays(all), !recorded.length));

  const here = recorded.filter((name) => partOfCopy(name) === number);
  const [found, [{ value: rituals }, ...drawn]] = await Promise.all([notes(env, me.who, here), drawers(env, me.who, ['rituals', ...here])]);
  const texts = new Map(found.map((note) => [note.page, note]));
  const more = new Map(drawn.map(({ name, value, locked }) => [name, locked ? lockedNote : value && kept(book, value, rituals ?? [])]));
  // A month's heading stands above the first day that is recorded in it, which can be in an earlier part.
  let last = recorded[recorded.indexOf(here[0]) - 1];
  const list = here.map((name) => {
    const heading = (!last || partOf(course, last) !== partOf(course, name)) && html`<h2>${partOf(course, name)}</h2>
`;
    last = name;
    return [heading, entry({ book, course }, name, all.get(dayOf(name)), texts.get(name), more.get(name))];
  });
  return answer(list);
}

/** Requests that need a login; handlers get it as `me`. */
export const members = { '/api/copy': copy };
