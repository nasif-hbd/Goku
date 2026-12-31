// The dahlia of the second look. It is one flower for two: the left half is his and the right half is hers. Every day
// has a petal, and all of them get the same room. It opens from the middle: Day 1 is at the top of the innermost row,
// every row runs from top to bottom, and Day 180 ends the outermost. public/dahlia.css has the colours.

import { DAYS, lookOf, PHOTO_DAYS, saysOf } from '../calendar.js';
import { html, raw } from '../html.js';

/** How many days each row has in one half, from the heart outwards. A row is 10 wide, and the whole flower 200. */
const ROWS = [6, 9, 13, 16, 20, 24, 27, 31, 34];
const RADIUS = 100;
const EDGE = 100.6; // where a drawing ends

/** Hers is drawn, and his is the same in a mirror. */
const SIDE = { his: -1, her: 1 };

const short = (number) => Number(number.toFixed(2));
const radians = (degrees) => degrees * Math.PI / 180;
/** The width at which `count` petals fill half a circle, `out` from its middle. */
const share = (count, out) => 2 * out * Math.tan(radians(90 / count));

/** The outline of a petal that points up, from its foot to its tip. It's widest after two thirds of the way. */
function outline(foot, tip, width, { blunt, narrow = 0.35 }) {
  const long = tip - foot;
  const widest = foot + long * 0.66;
  const half = width / 2;
  const right = [
    [half * narrow, foot], [half * 0.95, foot + long * 0.28], [half, widest - long * 0.14], [half, widest],
    [half, widest + (tip - widest) * blunt], [half * 0.42, tip - (tip - widest) * 0.02], [0, tip],
  ];
  const point = ([x, y]) => `${short(x)} ${short(-y)}`;
  const [start, ...up] = right.map(([x, y]) => point([-x, y]));
  const down = right.slice(0, -1).reverse().map(point);
  const curves = [...up, ...down];
  return `M${start}${[0, 3, 6, 9].map((i) => `C${curves.slice(i, i + 3).join(' ')}`).join('')}Z`;
}

/** A petal with a fold in the middle, which has a colour of its own. */
const petal = (id, foot, tip, width, { blunt, fold: [length, breadth] }) =>
  `<g id="${id}"><path d="${outline(foot, tip, width, { blunt })}"/><path d="${outline(foot, tip - (tip - foot) * length, width * breadth, { blunt })}" fill="currentColor" stroke="none"/></g>`;

const turned = (who, degrees) => `transform="rotate(${short(SIDE[who] * degrees)})"`;

// The two halves

const SHAPES = `<defs>${ROWS.map((count, row) => {
  const tip = (row + 2) * 10;
  const foot = Math.max(tip - 19.5, 1.5); // a petal begins under the row before
  return petal(`p${row}`, foot, tip, share(count, foot + (tip - foot) * 0.66) * 1.07, { blunt: 0.36, fold: [0.2, 0.42] });
}).join('')}</defs>`;

/** Where each day's petal and number are, on her side. */
const PLACES = ROWS.flatMap((count, row) => Array.from({ length: count }, (_, i) => {
  const turn = (i + 0.5) / count * 180;
  const out = (row + 2) * 10 - 4.6;
  return { row, turn, x: short(Math.sin(radians(turn)) * out), y: short(-Math.cos(radians(turn)) * out) };
}));

const both = (make) => ({ his: make('his'), her: make('her') });
const PETALS = both((who) => PLACES.map(({ row, turn }) => `href="#p${row}" ${turned(who, turn)}/>`));

/** The closed petals in the middle. */
const BUD = both((who) => `<g class="bud">${[[10.2, 4], [6, 2]].map(([tip, count]) => {
  const shape = outline(0, tip, Math.min(share(count, tip * 0.66) * 1.02, tip * 1.1), { blunt: 0.55, narrow: 0.1 });
  return Array.from({ length: count }, (_, i) => `<path d="${shape}" ${turned(who, (i + 0.5) / count * 180)}/>`).join('');
}).join('')}</g>`);

/** A photo day has a white disc behind its number. */
const lens = (day, x, y, size) => (PHOTO_DAYS.includes(day) ? `<circle class="lens" cx="${x}" cy="${y}" r="${size}"/>` : '');

/** One half, with `look` saying which classes a day's petal has. The outer rows lie under the inner ones. */
function drawn(who, look, quiet = '') {
  let petals = '';
  for (let row = ROWS.length - 1, last = DAYS; row >= 0; last -= ROWS[row], row--) {
    petals += `<g class="r${row + 1}">`;
    for (let day = last - ROWS[row] + 1; day <= last; day++) petals += `<use class="${look(day)}" ${PETALS[who][day - 1]}`;
    petals += '</g>';
  }
  return `<g class="${who}${quiet}">${petals}${BUD[who]}</g>`;
}

const IN_BLOOM = both((who) => drawn(who, () => 'on'));

/** Every day's number, as a link with some room around it. They lie on top of all petals, in the order of the days. */
const numbers = (who, now) => PLACES.map(({ row, x, y }, i) => {
  const at = SIDE[who] * x;
  return `<a class="dot ${lookOf(i + 1, now)}" href="/day/${i + 1}" aria-label="${saysOf(i + 1, now)}"><circle cx="${at}" cy="${y}" r="5"/>${
    lens(i + 1, at, y, 4.2)}<text x="${at}" y="${short(y + 1.3)}"${row < 4 ? ' class="deep"' : ''}>${i + 1}</text></a>`;
}).join('');

const boxOf = (who, height = 2 * EDGE) => `${who === 'his' ? -EDGE : 0} ${-EDGE} ${EDGE} ${height}`;

/**
 * One person's half. `done` are the coloured days, or nothing for a flower in full bloom; `here` is the day whose page
 * it is. With `links` every day has its number and opens its page. `top` is the upper part of it, for a low place.
 */
export const half = (who, { done, reached, current, here, links = false, top = false } = {}) => html`<svg class="half" viewBox="${boxOf(who, top ? EDGE : undefined)}"${
  raw(links ? ' role="group" aria-label="The 180 days"' : ' aria-hidden="true"')}>${
  raw(SHAPES + (done ? drawn(who, (day) => lookOf(day, { done, reached, current, here })) : IN_BLOOM[who]) + (links ? numbers(who, { done, reached, current }) : ''))}</svg>`;

/**
 * Both halves as one picture. `his` and `her` are their coloured days, or null where somebody's flower is private.
 * That half is only an outline then, but if both are private, all of it is in bloom. With `again` it uses the shapes of
 * another flower on the page.
 */
export function dahlia({ his = null, her = null, again = false } = {}) {
  const part = (who, one) => (one ? drawn(who, (day) => lookOf(day, { ...one.course, done: one.done }))
    : his || her ? drawn(who, () => 'later', ' quiet') : IN_BLOOM[who]);
  return html`<svg class="flower" viewBox="${-EDGE} ${-EDGE} ${2 * EDGE} ${2 * EDGE}" aria-hidden="true">${raw((again ? '' : SHAPES) + part('his', his) + part('her', her))}</svg>`;
}

// The days around one

const STEP = 11.6; // degrees from one of them to the next
const APART = 2.6; // and a little more on both sides of the day itself
const LEAF = `<defs>${petal('w', 34, RADIUS, 2 * (34 + 66 * 0.66) * Math.tan(radians(STEP / 2)) * 1.03, { blunt: 0.5, fold: [0.13, 0.48] })}</defs>`;

/** The seven days before and after `day`, spread around it. Its own petal lies level between them, and isn't in this drawing. */
export function wheel(who, day, now) {
  const petals = [-7, -6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6, 7].map((step) => {
    const other = day + step;
    const turn = 90 + step * STEP + Math.sign(step) * APART;
    const shape = `href="#w" ${turned(who, turn)}/>`;
    if (other < 1 || other > DAYS) return `<use class="none" ${shape}`;
    const [x, y] = [short(SIDE[who] * Math.sin(radians(turn)) * 84), short(-Math.cos(radians(turn)) * 84)];
    return `<a class="dot ${lookOf(other, now)}" href="/day/${other}" aria-label="${saysOf(other, now)}"><use ${shape}${
      lens(other, x, y, 7.4)}<text x="${x}" y="${short(y + 2.8)}"${other > 99 ? ' class="three"' : ''}>${other}</text></a>`;
  });
  return html`<svg class="wheel" viewBox="${boxOf(who)}" preserveAspectRatio="${who === 'his' ? 'xMax' : 'xMin'}YMid slice" role="group" aria-label="The days around Day ${day}">${raw(LEAF + petals.join(''))}</svg>`;
}

// The sign of the site

const SIGN = [[5, 1], [8, 4], [11, 8]].map(([count, colour], i) => {
  const tip = 34 + i * 33;
  const foot = Math.max(tip - 62, 4);
  const shape = `<path id="e${i}" d="${outline(foot, tip, share(count, foot + (tip - foot) * 0.66) * 1.06, { blunt: 0.4 })}"/>`;
  const petals = (who) => `<g class="r${colour + 1}">${Array.from({ length: count }, (_, j) => `<use class="on" href="#e${i}" ${turned(who, (j + 0.5) / count * 180)}/>`).join('')}</g>`;
  return { shape, petals };
});
const sign = (inside) => raw(`<svg class="emblem" viewBox="-100 -100 200 200" aria-hidden="true">${inside}</svg>`);
const FIRST = sign(`<defs>${SIGN.map(({ shape }) => shape).join('')}</defs><g id="emblem">${['his', 'her'].map((who) =>
  `<g class="${who}">${SIGN.toReversed().map(({ petals }) => petals(who)).join('')}<path class="heart" d="M0-13a13 13 0 0 ${who === 'his' ? 0 : 1} 0 26z"/></g>`).join('')}</g>`);
const AGAIN = sign('<use href="#emblem"/>');

/** A small flower that has fewer petals. The second one on a page is a copy of the first. */
export const emblem = (again = false) => (again ? AGAIN : FIRST);

// More flowers for the login

const FEW = [5, 8, 11, 14, 17];
const BLOOM = FEW.map((count, i) => {
  const tip = 28 + i * 18;
  const foot = Math.max(tip - 34, 2);
  return { i, count, shape: petal(`b${i}`, foot, tip, 2 * (foot + (tip - foot) * 0.66) * Math.tan(radians(180 / count)) * 1.08, { blunt: 0.4, fold: [0.2, 0.44] }) };
});
const COPIES = ['cobalt', 'cherry', 'lilac', 'coral', 'cream'];

/** Five of another kind, each in a colour of its own. They lie at the edge of the page, behind everything else. */
export const bed = html`<div class="bed" aria-hidden="true">${raw(COPIES.map((colour, n) => `<svg class="${colour}" viewBox="-101 -101 202 202">${n ? '<use href="#bloom"/>'
  : `<defs>${BLOOM.map(({ shape }) => shape).join('')}</defs><g id="bloom">${BLOOM.toReversed().map(({ i, count }) => `<g class="b${i}">${
    Array.from({ length: count }, (_, j) => `<use href="#b${i}" transform="rotate(${short((j + i % 2 / 2) * 360 / count)})"/>`).join('')}</g>`).join('')}<circle class="b5" r="7"/></g>`}</svg>`).join(''))}</div>`;
