// Everything a person has recorded, as one file to keep. It opens without the site and without a
// connection. All of it at once would take more processing than Cloudflare's free plan allows for
// one request, so it is made in parts, and public/record.js puts them together.

import { DAYS, dateOf, isoDate, today } from '../calendar.js';
import { flower } from '../flower.js';
import { html, raw } from '../html.js';
import { reply } from '../http.js';
import { marks, notes, written } from '../records.js';
import { labelOf } from './book.js';
import { doneDays } from './day.js';
import { wordmark } from './layout.js';
import { dayOf, inBookOrder, noteText, partOf } from './notes.js';
import { days } from './open.js';

// Part 0 is the top with the flower, part 1 the filled-in pages, then ten days each.
export const COPY_PARTS = 2 + DAYS / 10;
const partOfCopy = (name) => (dayOf(name) ? 2 + Math.floor((dayOf(name) - 1) / 10) : 1);

const TICKS = { skin: 'skin', move: 'movement', mind: 'mind' };

// The colours of public/app.css.
const STYLE = raw(`
.his { --accent: #f5dc4b; --pale: #f8ec9c; --fill: #f5dc4b; --on-fill: #0f3028; }
.her { --accent: #f7a9c2; --pale: #fbe3ec; --fill: #c2255c; --on-fill: #fff; }
* { box-sizing: border-box; margin: 0; }
body { background: #eef2ee; color: #11302a; font: 400 1rem/1.52 'DM Sans', system-ui, sans-serif; overflow-wrap: break-word; -webkit-text-size-adjust: 100%; }
header, main { padding: 1.6rem max(1.6rem, 50% - 18rem); }
header { background: #0f3028; color: #fff; }
header b { color: var(--accent); }
h1 { font-size: 2.1rem; line-height: 1.2; }
h2 { margin-top: 2.4rem; font-size: 1.5rem; }
h3 { font-size: 1.06rem; }
article { padding: 1rem 0; border-bottom: 1px solid #d8e2dc; break-inside: avoid; }
.quiet { color: #536b64; font-size: .9rem; }
.written { margin-top: .4rem; white-space: pre-wrap; }
.kept { width: 100%; border-spacing: 0; }
.kept td { padding: .3rem .7rem .15rem 0; vertical-align: top; }
.flower { display: block; width: 100%; max-width: 22rem; margin: 0 auto; }
.flower circle, .flower path, .flower rect { stroke: #11302a; stroke-width: 1.8; }
.petals * { fill: var(--pale); }
.leaves * { fill: #cfe0d4; }
.flower text { fill: #11302a; font-size: 7.95px; text-anchor: middle; }
.heart circle { fill: var(--fill); }
.heart text { fill: var(--on-fill); font-size: 13.5px; font-weight: 700; }
.dot circle { fill: #fff; stroke-width: .9; }
.dot.photo circle { stroke-width: 2.3; }
.dot.on circle { fill: var(--fill); }
.dot.on text { fill: var(--on-fill); font-weight: 700; }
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
${flower({ who: me.who, done, numbers: true, label: `${days(done.size)} coloured in` })}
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
  return html`<article><h3>${day ? `Day ${day}` : labelOf(book, name)}</h3>
${day > 0 && html`<p class="quiet">${dateOf(day).long}</p>`}
${marked && html`<p>${marked}.</p>`}
${text && noteText(name, text)}</article>
`;
}

async function copy(context) {
  const { env, now, me, body, books } = context;
  const number = body?.part;
  if (!Number.isInteger(number) || number < 0 || number >= COPY_PARTS) return reply(400);
  const answer = (...pieces) => reply(200, { name: `${me.who}180-${isoDate(now)}.html`, html: String(html`${pieces}`) });

  const [all, withNote] = await Promise.all([marks(env, me.who), written(env, me.who)]);
  const marked = [...all].filter(([, mine]) => Object.values(mine).some(Boolean)).map(([day]) => `day-${day}`);
  const recorded = inBookOrder(books[me.who], [...new Set([...withNote, ...marked])]);
  if (number === 0) return answer(front(context, doneDays(all), !recorded.length));

  const here = recorded.filter((name) => partOfCopy(name) === number);
  const texts = new Map((await notes(env, me.who, here)).map((note) => [note.page, note]));
  // A month's heading stands above the first day that is recorded in it, which can be in an earlier part.
  let last = recorded[recorded.indexOf(here[0]) - 1];
  const entries = here.map((name) => {
    const heading = (!last || partOf(last) !== partOf(name)) && html`<h2>${partOf(name)}</h2>
`;
    last = name;
    return [heading, entry(books[me.who], name, all.get(dayOf(name)), texts.get(name))];
  });
  return answer(entries, number === COPY_PARTS - 1 && END);
}

/** Requests that need a login; handlers get it as `me`. */
export const members = { '/api/copy': copy };
