// Everything a person has recorded, as one file to keep. It opens without the site and without a
// connection. All of it at once would take more processing than Cloudflare's free plan allows for
// one request, so it is made in parts, and public/record.js puts them together.

import { DAYS, dateOf, days, isoDate, today } from '../calendar.js';
import { flower } from '../flower.js';
import { html, raw } from '../html.js';
import { reply } from '../http.js';
import { labelOf } from '../parts.js';
import { marks, notes, written } from '../records.js';
import { doneDays } from './day.js';
import { wordmark } from './layout.js';
import { dayOf, inBookOrder, noteText, partOf } from './notes.js';

// Part 0 is the top with the flower, part 1 the filled-in pages, then ten days each.
export const COPY_PARTS = 2 + DAYS / 10;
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

/** What is recorded on one page. `mine` is a day's { done, skin, move, mind }. */
function entry(book, name, mine, text) {
  const day = dayOf(name);
  const ticks = Object.keys(TICKS).filter((what) => mine?.[what]).map((what) => TICKS[what]).join(', ');
  const marked = [mine?.done && 'Coloured in', ticks && `Ticked: ${ticks}`].filter(Boolean).join('. ');
  return html`<article${day > 0 && raw(` class="day${mine?.done ? ' on' : ''}"`)}><h3>${day ? `Day ${day}` : labelOf(book, name)}</h3>
${day > 0 && html`<p class="quiet">${dateOf(day).long}</p>`}
${marked && html`<p>${marked}.</p>`}
${text && noteText(name, text)}</article>
`;
}

async function copy(context) {
  const { env, now, me, body, bookOf } = context;
  const number = body?.part;
  if (!Number.isInteger(number) || number < 0 || number >= COPY_PARTS) return reply(400);
  const book = await bookOf(env, me.who);
  if (!book) return reply(503);
  const answer = (...pieces) => reply(200, { name: `${me.who}180-${isoDate(now)}.html`, html: String(html`${pieces}`) });

  const [all, withNote] = await Promise.all([marks(env, me.who), written(env, me.who)]);
  const marked = [...all].filter(([, mine]) => Object.values(mine).some(Boolean)).map(([day]) => `day-${day}`);
  const recorded = inBookOrder(book, [...new Set([...withNote, ...marked])]);
  if (number === 0) return answer(front(context, doneDays(all), !recorded.length));

  const here = recorded.filter((name) => partOfCopy(name) === number);
  const texts = new Map((await notes(env, me.who, here)).map((note) => [note.page, note]));
  // A month's heading stands above the first day that is recorded in it, which can be in an earlier part.
  let last = recorded[recorded.indexOf(here[0]) - 1];
  const entries = here.map((name) => {
    const heading = (!last || partOf(last) !== partOf(name)) && html`<h2>${partOf(name)}</h2>
`;
    last = name;
    return [heading, entry(book, name, all.get(dayOf(name)), texts.get(name))];
  });
  return answer(entries, number === COPY_PARTS - 1 && END);
}

/** Requests that need a login; handlers get it as `me`. */
export const members = { '/api/copy': copy };
