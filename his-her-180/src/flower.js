// The flower both books are built around, as Pine and Garden have it. Dahlia has its own. Its dots are the 180 days: the stem is
// Days 1 to 30, the leaves 31 to 60, and each petal thirty more.
// tools/flower.py reads these positions from a book.

import { DAYS, PHOTO_DAYS, saysOf } from './calendar.js';
import { html, raw } from './html.js';

const VIEW = '0 0 287 522';

/** A drawing in a place where public/solid.js can put the same flower as a solid thing, which can be turned. */
export const solid = (name, drawing, who) => html`<span class="${name} solid" data-solid="${who}">${drawing}</span>`;

/** Centre of each day's dot; Day 1 is first. */
export const DOTS = [
  [124.4, 480.1], [143.5, 480.1], [162.5, 480.1], [124.4, 461.4], [143.5, 461.4],
  [162.5, 461.4], [124.4, 442.6], [143.5, 442.6], [162.5, 442.6], [124.4, 423.9],
  [143.5, 423.9], [162.5, 423.9], [124.4, 405.1], [143.5, 405.1], [162.5, 405.1],
  [124.4, 386.4], [143.5, 386.4], [162.5, 386.4], [124.4, 367.6], [143.5, 367.6],
  [162.5, 367.6], [124.4, 348.9], [143.5, 348.9], [162.5, 348.9], [124.4, 330.1],
  [143.5, 330.1], [162.5, 330.1], [124.4, 311.4], [143.5, 311.4], [162.5, 311.4],
  [99.5, 473.8], [89.5, 457.6], [80.5, 473.1], [79.4, 441.4], [70.4, 457],
  [61.4, 472.5], [69.4, 425.2], [60.4, 440.8], [51.4, 456.3], [42.4, 471.9],
  [50.3, 424.6], [41.4, 440.2], [32.3, 455.7], [31.3, 424], [22.3, 439.5],
  [187.5, 473.8], [197.5, 457.6], [206.5, 473.1], [207.5, 441.4], [216.5, 457],
  [225.5, 472.5], [217.6, 425.2], [226.6, 440.8], [235.6, 456.3], [244.6, 471.9],
  [236.6, 424.6], [245.6, 440.2], [254.6, 455.7], [255.7, 424], [264.7, 439.5],
  [87.8, 214.4], [73, 229.2], [58.2, 214.4], [73, 199.6], [97.4, 190],
  [107.2, 209], [103.8, 230.2], [88.7, 245.2], [67.6, 248.6], [48.5, 238.9],
  [38.8, 219.8], [42.2, 198.7], [57.2, 183.6], [78.4, 180.2], [118.3, 184.2],
  [126.4, 203.8], [126.4, 225.1], [118.3, 244.6], [103.2, 259.7], [83.6, 267.8],
  [62.3, 267.8], [42.8, 259.7], [27.7, 244.6], [19.6, 225.1], [19.6, 203.8],
  [27.7, 184.2], [42.8, 169.1], [62.3, 161], [83.6, 161], [103.2, 169.1],
  [73, 88.2], [58.2, 73.4], [73, 58.6], [87.8, 73.4], [97.4, 97.9],
  [78.4, 107.6], [57.2, 104.2], [42.2, 89.2], [38.8, 68], [48.5, 49],
  [67.6, 39.2], [88.7, 42.6], [103.8, 57.7], [107.2, 78.8], [103.2, 118.7],
  [83.6, 126.8], [62.3, 126.8], [42.8, 118.7], [27.7, 103.6], [19.6, 84.1],
  [19.6, 62.8], [27.7, 43.2], [42.8, 28.1], [62.3, 20], [83.6, 20],
  [103.2, 28.1], [118.3, 43.2], [126.4, 62.8], [126.4, 84.1], [118.3, 103.6],
  [199.2, 73.4], [214, 58.6], [228.8, 73.4], [214, 88.2], [189.5, 97.9],
  [179.8, 78.8], [183.2, 57.7], [198.2, 42.6], [219.4, 39.2], [238.4, 49],
  [248.2, 68], [244.8, 89.2], [229.7, 104.2], [208.6, 107.6], [168.7, 103.6],
  [160.6, 84.1], [160.6, 62.8], [168.7, 43.2], [183.8, 28.1], [203.3, 20],
  [224.7, 20], [244.2, 28.1], [259.3, 43.2], [267.4, 62.8], [267.4, 84.1],
  [259.3, 103.6], [244.2, 118.7], [224.7, 126.8], [203.3, 126.8], [183.8, 118.7],
  [214, 199.6], [228.8, 214.4], [214, 229.2], [199.2, 214.4], [189.5, 190],
  [208.6, 180.2], [229.7, 183.6], [244.8, 198.7], [248.2, 219.8], [238.4, 238.9],
  [219.4, 248.6], [198.2, 245.2], [183.2, 230.2], [179.8, 209], [183.8, 169.1],
  [203.3, 161], [224.7, 161], [244.2, 169.1], [259.3, 184.2], [267.4, 203.8],
  [267.4, 225.1], [259.3, 244.6], [244.2, 259.7], [224.7, 267.8], [203.3, 267.8],
  [183.8, 259.7], [168.7, 244.6], [160.6, 225.1], [160.6, 203.8], [168.7, 184.2],
];

const HEART = [143.5, 143.9];

/** Colour runs from the heart outwards, and from the top of the stem down. public/app.css says which colours. */
const shades = (who) => `<defs><radialGradient id="petals-${who}" gradientUnits="userSpaceOnUse" cx="${HEART[0]}" cy="${HEART[1]}" r="205">` +
  '<stop/><stop offset="1"/></radialGradient>' +
  `<linearGradient id="leaves-${who}" gradientUnits="userSpaceOnUse" x1="0" y1="279" x2="0" y2="510"><stop/><stop offset="1"/></linearGradient></defs>`;

const outline = (stem, petals = '', leaves = '') => `<g class="petals"${petals}>` +
  '<circle cx="73" cy="214.4" r="70.5"/><circle cx="73" cy="73.4" r="70.5"/>' +
  '<circle cx="214" cy="73.4" r="70.5"/><circle cx="214" cy="214.4" r="70.5"/></g>' +
  `<g class="leaves"${leaves}><path d="M115.7 483.1C118 415.1 62.4 383.1 4.7 419 2.4 487 58 519.1 115.7 483.1Z"/>` +
  '<path d="M171.2 483.1C169 415.1 224.6 383.1 282.3 419 284.6 487 229 519.1 171.2 483.1Z"/>' +
  `<rect x="113" y="278.9" width="60.9" height="${stem}" rx="30.4"/></g>`;

/** On the site the stem goes on into the ground. The second flower on a page uses the shades of the first. */
const planted = (who, again) => raw((again ? '' : shades(who)) + outline(260, ` fill="url(#petals-${who})"`, ` fill="url(#leaves-${who})"`));
const PLANTED = { his: planted('his'), her: planted('her') };

/** In the saved file it ends where the books' does, in colours that src/copy.js chose for paper. */
const ON_PAPER = raw(outline(212.6));

/** What a flower has in place of its days, where they are kept private or don't matter. */
const LINES = raw('<g class="lines"><path d="' +
  'M119 183Q111 224 93 260M114 179Q85 220 55 258M109 174Q68 202 29 233M104 168Q64 176 28 194' +
  'M104 120Q64 111 28 94M109 114Q68 86 29 55M114 109Q85 68 55 29M119 105Q111 64 93 28' +
  'M168 105Q176 64 194 28M173 109Q202 68 232 29M178 114Q219 86 258 55M183 120Q223 111 259 94' +
  'M183 168Q223 176 259 194M178 174Q219 202 258 233M173 179Q202 220 232 258M168 183Q176 224 194 260"/>' +
  '<path class="vein" d="M106 474C84 460 52 448 24 436M181 474C203 460 235 448 263 436M143.5 318V488"/></g>');

const [HEART_X, HEART_Y] = HEART;
const heart = (inside = '') => html`<g class="heart"><circle cx="${HEART_X}" cy="${HEART_Y}" r="21.7"/>${inside}</g>`;
const LAST_DAY = html`<text x="${HEART_X}" y="148.7">${DAYS}</text>`;

/**
 * The full flower. `link` makes every dot open its day; without it the flower
 * is a single picture described by `label`. `done` is null for one that is kept private.
 * (That a flower is the second one on its page matters to src/dahlia.js only: here each person's has its own shades.)
 */
export function flower({ who, done, current = null, link = false, numbers = false, label = '' }) {
  const dots = done && DOTS.map(([x, y], i) => {
    const day = i + 1;
    const classes = ['dot', PHOTO_DAYS.includes(day) && 'photo', day === current && 'now', done.has(day) && 'on'];
    const name = classes.filter(Boolean).join(' ');
    const mark = html`<circle cx="${x}" cy="${y}" r="8.5"/>${numbers && html`<text x="${x}" y="${(y + 2.8).toFixed(1)}">${day}</text>`}`;
    if (!link) return html`<g class="${name}">${mark}</g>`;
    return html`<a href="/day/${day}" class="${name}" aria-label="${saysOf(day, { current, done })}">${mark}</a>`;
  });
  const role = link ? raw(' role="group" aria-label="The 180 days"') : html` role="img" aria-label="${label}"`;
  const inside = html`${heart(numbers && LAST_DAY)}${dots ?? LINES}</svg>`;
  if (numbers && !link) return html`<svg class="flower" viewBox="${VIEW}"${role}>${ON_PAPER}${inside}`;
  return solid('flower', html`<svg viewBox="${VIEW}"${role}>${PLANTED[who]}${inside}`, who);
}

/** The small flower that shows where a page's `days` are. Decorative: the page says them in words. */
export function miniFlower({ who, done, days }) {
  const dot = (day, look, r) => html`<circle class="dot${look}${done.has(day) && ' on'}" cx="${DOTS[day - 1][0]}" cy="${DOTS[day - 1][1]}" r="${r}"/>`;
  const rest = DOTS.map((_, i) => !days.includes(i + 1) && dot(i + 1, '', 7.6));
  // Drawn last, because they are bigger than their neighbours: seven in a row a little, a single one a lot.
  const here = days.map((day) => dot(day, ' here', days.length > 1 ? 9 : 11.7));
  return solid('mini', html`<svg viewBox="${VIEW}" aria-hidden="true">${PLANTED[who]}${heart()}${rest}${here}</svg>`, who);
}

/** Which part of the flower thirty of its days are. It uses the shades of the flower before it. */
export const partOfFlower = (who, first) => html`<svg class="part" viewBox="${VIEW}" aria-hidden="true">${planted(who, true)}${heart()}<g>${
  DOTS.slice(first - 1, first + 29).map(([x, y]) => html`<circle cx="${x}" cy="${y}" r="9"/>`)}</g></svg>`;

const beside = (who, again = false) => solid('plant', html`<svg viewBox="${VIEW}" aria-hidden="true">${planted(who, again)}${heart()}${LINES}</svg>`, who);
const [PLANT, SECOND_PLANT] = [false, true].map((again) => ({ his: beside('his', again), her: beside('her', again) }));

/** A flower without days, to stand beside a title. The second one on a page uses the colours of the first. */
export const plant = (who, again = false) => (again ? SECOND_PLANT : PLANT)[who];

/** Both of them, for the pages that belong to nobody. */
export const garden = html`<div class="garden"><span class="his">${PLANT.his}</span><span class="her">${PLANT.her}</span></div>`;

/** What thirty of the days, one of them, and the whole are called in this flower. */
export const nameOfPart = ({ name }) => name;
export const oneDay = 'dot';
export const howItGrows = 'The stem is Days 1 to 30, the leaves are Days 31 to 60, and each petal is thirty more.';
