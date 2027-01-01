// The flower of Dahlia: 180 petals, one for each day. It opens from the middle. Day 1 is at the top of the innermost
// row, every row goes round once, and Day 180 ends the outermost. It has the same drawings as src/flower.js, and
// public/dahlia.css has the colours. public/solid.js makes a solid flower of it, from the same numbers.

import { DAYS, PHOTO_DAYS, saysOf } from './calendar.js';
import { solid } from './flower.js';
import { html, raw } from './html.js';

/** How many petals each row has, from the heart outwards. */
const COUNTS = [8, 13, 18, 22, 26, 29, 31, 33];
const SIZE = 100;
const VIEW = `${-SIZE - 1} ${-SIZE - 1} ${2 * SIZE + 2} ${2 * SIZE + 2}`;

const short = (number) => Number(number.toFixed(2));
const radians = (degrees) => degrees * Math.PI / 180;

/** Each row with its petals' foot, tip and width. They begin under the row before and lie a little over each other. */
export const ROWS = COUNTS.map((count, row) => {
  const tip = 26 + row * (SIZE - 26) / (COUNTS.length - 1);
  const foot = Math.max(tip - 25, 3);
  return { count, foot: short(foot), tip: short(tip), width: short(2 * (foot + (tip - foot) * 0.66) * Math.tan(Math.PI / count) * 1.1) };
});

/** Where each day's petal is, and its number on it. */
export const PLACES = ROWS.flatMap(({ count, tip }, row) => Array.from({ length: count }, (_, i) => {
  const turn = i / count * 360;
  return { row, turn: short(turn), x: short(Math.sin(radians(turn)) * (tip - 6.2)), y: short(-Math.cos(radians(turn)) * (tip - 6.2)) };
}));

/** The outline of a petal that points up, from its foot to its tip. It's widest after two thirds of the way. */
function outline({ foot, tip, width }) {
  const long = tip - foot;
  const widest = foot + long * 0.66;
  const half = width / 2;
  const right = [
    [half * 0.35, foot], [half * 0.95, foot + long * 0.28], [half, widest - long * 0.14], [half, widest],
    [half, widest + (tip - widest) * 0.45], [half * 0.5, tip], [0, tip],
  ];
  const point = ([x, y]) => `${short(x)} ${short(-y)}`;
  const [start, ...up] = right.map(([x, y]) => point([-x, y]));
  const curves = [...up, ...right.slice(0, -1).reverse().map(point)];
  return `M${start}${[0, 3, 6, 9].map((i) => `C${curves.slice(i, i + 3).join(' ')}`).join('')}Z`;
}

/** The shapes of the petals. The second flower on a page uses those of the first. */
const SHAPES = `<defs>${ROWS.map((row, i) => `<path id="petal-${i}" d="${outline(row)}"/>`).join('')}</defs>`;
const USES = PLACES.map(({ row, turn }) => `href="#petal-${row}" transform="rotate(${turn})"/>`);
const HEART = '<circle class="heart" r="9.5"/>';

/** All petals, the outer rows under the inner ones. `look` says which classes the petal of a day has besides its own. */
function petals(look) {
  const rows = [];
  let first = 0;
  for (const { count } of ROWS) {
    const from = first;
    rows.unshift(`<g>${USES.slice(from, from + count).map((use, i) => `<use class="${['petal', look(from + i + 1)].filter(Boolean).join(' ')}" ${use}`).join('')}</g>`);
    first += count;
  }
  return rows.join('') + HEART;
}

const marked = (day, { done, current = null, here = [] }) =>
  [PHOTO_DAYS.includes(day) && 'photo', day === current && 'now', here.includes(day) && 'here', done.has(day) && 'on'].filter(Boolean).join(' ');

const drawn = (inside, role = raw(' aria-hidden="true"')) => html`<svg viewBox="${VIEW}"${role}>${raw(inside)}</svg>`;

/** The full flower. With `link` every petal opens its day; without it the flower is a picture described by `label`. `done` is null for one that is kept private,
    and the second flower on a page is drawn `again`, with the shapes of the first. */
export function flower({ who, done, current = null, link = false, numbers = false, label = '', again = false }) {
  const now = { done, current };
  const shapes = again ? '' : SHAPES;
  if (!link) return solid('flower', drawn(shapes + petals((day) => (done ? marked(day, now) : 'quiet')), html` role="img" aria-label="${label}"`), who);
  const links = PLACES.map(({ x, y }, i) => `<a class="dot ${marked(i + 1, now)}" href="/day/${i + 1}" aria-label="${saysOf(i + 1, now)}"><circle cx="${x}" cy="${y}" r="6.2"/>${
    numbers ? `<text x="${x}" y="${short(y + 1.7)}">${i + 1}</text>` : ''}</a>`);
  return solid('flower', drawn(shapes + petals((day) => marked(day, now)) + links.join(''), raw(` role="group" aria-label="The ${DAYS} days"`)), who);
}

/** The small flower that shows where a page's `days` are. Decorative: the page says them in words. */
export const miniFlower = ({ who, done, days }) => solid('mini', drawn(SHAPES + petals((day) => marked(day, { done, here: days }))), who);

/** Which thirty of the days a card is about: one of six rings. */
export function partOfFlower(who, first) {
  const ring = (i) => {
    const r = 12 + i * 15;
    return `<circle class="${i * 30 + 1 === first ? 'is' : ''}" r="${r}" stroke-dasharray="0 ${short(2 * Math.PI * r / (6 + 6 * i))}"/>`;
  };
  return html`<svg class="part" viewBox="${VIEW}" aria-hidden="true">${raw([0, 1, 2, 3, 4, 5].map(ring).join(''))}</svg>`;
}

const IN_BLOOM = petals(() => 'on');

/** A flower without days, to stand beside a title. The second one on a page uses the shapes of the first. */
export const plant = (who, again = false) => solid('plant', drawn((again ? '' : SHAPES) + IN_BLOOM), who);

/** Both of them, for the pages that belong to nobody. */
export const garden = html`<div class="garden"><span class="his">${plant('his')}</span><span class="her">${plant('her', true)}</span></div>`;

/** What thirty of the days, one of them, and the whole are called in this flower. */
export const nameOfPart = ({ first, last }) => `Petals ${first} to ${last}`;
export const oneDay = 'petal';
export const howItGrows = 'It opens from the middle: Day 1 is at the top of the innermost row, and Day 180 ends the outermost.';
