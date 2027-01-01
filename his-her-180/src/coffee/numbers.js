// The numbers of the third look, Coffee. His have corners and hers are round. A day's number stands there like an empty
// cup, and fills when the day is coloured in. All 180 days are the number 180, laid with one tile for each of them.
// public/coffee.css has the colours.

import { DAYS, lookOf, PHOTO_DAYS, saysOf } from '../calendar.js';
import { solid } from '../flower.js';
import { html, raw } from '../html.js';

const HIGH = 16; // the digits are six wide, their lines two, and there is one between them

const DIGITS = {
  his: [
    'M0 0H6V16H0ZM2 2V14H4V2Z',
    'M2 0H4V16H2V2.83L0 4.83V2Z',
    'M0 5V0H6V9H2V14H6V16H0V7H4V2H2V5Z',
    'M0 5V0H6V16H0V11H2V14H4V9H2V7H4V2H2V5Z',
    'M0 0H2V9H4V0H6V16H4V11H0Z',
    'M0 0H6V2H2V7H6V16H0V11H2V14H4V9H0Z',
    'M6 5V0H0V16H6V7H2V2H4V5ZM2 9H4V14H2Z',
    'M0 0H6V16H4V2H0Z',
    'M0 0H6V16H0ZM2 2V7H4V2ZM2 9V14H4V9Z',
    'M0 11V16H6V0H0V9H4V14H2V11ZM4 7H2V2H4Z',
  ],
  her: [
    'M0 3A3 3 0 0 1 6 3V13A3 3 0 0 1 0 13ZM2 3V13A1 1 0 0 0 4 13V3A1 1 0 0 0 2 3Z',
    'M2 0H4V16H2V4H0A4 4 0 0 0 2 0Z',
    'M0 5V3A3 3 0 0 1 6 3V6A3 3 0 0 1 3 9A1 1 0 0 0 2 10V14H6V16H0V10A3 3 0 0 1 3 7A1 1 0 0 0 4 6V3A1 1 0 0 0 2 3V5Z',
    'M0 5V3A3 3 0 0 1 6 3V6A3 3 0 0 1 5.236 8A3 3 0 0 1 6 10V13A3 3 0 0 1 0 13V11H2V13A1 1 0 0 0 4 13V10A1 1 0 0 0 3 9H2V7H3A1 1 0 0 0 4 6V3A1 1 0 0 0 2 3V5Z',
    'M0 0H2V8A1 1 0 0 0 3 9H4V0H6V16H4V11H3A3 3 0 0 1 0 8Z',
    'M0 0H6V2H2V7H3A3 3 0 0 1 6 10V13A3 3 0 0 1 0 13V11H2V13A1 1 0 0 0 4 13V10A1 1 0 0 0 3 9H0Z',
    'M6 5V3A3 3 0 0 0 0 3V13A3 3 0 0 0 6 13V10A3 3 0 0 0 3 7H2V3A1 1 0 0 1 4 3V5ZM2 10A1 1 0 0 1 4 10V13A1 1 0 0 1 2 13Z',
    'M0 0H3A3 3 0 0 1 6 3V16H4V3A1 1 0 0 0 3 2H0Z',
    'M0 3A3 3 0 0 1 6 3V6A3 3 0 0 1 5.236 8A3 3 0 0 1 6 10V13A3 3 0 0 1 0 13V10A3 3 0 0 1 .764 8A3 3 0 0 1 0 6ZM2 3V6A1 1 0 0 0 4 6V3A1 1 0 0 0 2 3ZM2 10V13A1 1 0 0 0 4 13V10A1 1 0 0 0 2 10Z',
    'M0 11V13A3 3 0 0 0 6 13V3A3 3 0 0 0 0 3V6A3 3 0 0 0 3 9H4V13A1 1 0 0 1 2 13V11ZM4 6A1 1 0 0 1 2 6V3A1 1 0 0 1 4 3Z',
  ],
};
const widthOf = (digit) => (digit === '1' ? 4 : 6);

/** The digits of a number side by side, and how wide they are together. */
function written(n, who) {
  let width = -1;
  const digits = [...String(n)].map((digit) => {
    const from = width + 1;
    width = from + widthOf(digit);
    return `<path${from ? ` transform="translate(${from})"` : ''} d="${DIGITS[who][digit]}"/>`;
  }).join('');
  return { width, digits };
}

// The number 180, a tile for each day

/** Which tiles a row of the number has: the 1 is two wide, the 8 and the 0 are six. */
const FULL = '##.######.######';
const HOLES = '##.##..##.##..##';
const ACROSS = '##.######.##..##'; // where the 8 meets in the middle
const ROWS = [FULL, FULL, ...Array(5).fill(HOLES), ACROSS, ACROSS, ...Array(5).fill(HOLES), FULL, FULL];
/** The tiles from the bottom upwards, each as [column, row]. */
const PLACES = ROWS.flatMap((row, y) => [...row].flatMap((mark, x) => (mark === '#' ? [[x, y]] : []))).sort(([x, y], [other, below]) => below - y || x - other);

/** Where a day has its tile, counted from the top left. */
export const placeOf = (day) => PLACES[day - 1];

const short = (number) => Number(number.toFixed(3));
/** A square or a disc, as large as `size`, in the middle of a tile. Its row is written once and its column too, as there are many of them. */
const shape = (isRound, name, [x, y], size) => (isRound ? `<circle class="${name}" cx="${x + 0.5}" cy="${y + 0.5}" r="${short(size / 2)}"/>`
  : `<rect class="${name}" x="${short(x + (1 - size) / 2)}" y="${short(y + (1 - size) / 2)}" width="${size}" height="${size}"/>`);

/** The scale of the coffee, from the first row of tiles to the last. `y1` and `y2` are where it begins and ends. */
const scale = (id, y1, y2) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x2="0" y1="${y1}" y2="${y2}"><stop class="s1"/><stop class="s2" offset=".5"/><stop class="s3" offset="1"/></linearGradient>`;
/** The part of the scale that a day's own tile has, as large as its number. */
const scaleOf = (id, day) => {
  const [, row] = placeOf(day);
  return scale(id, (HIGH - row) * HIGH, -row * HIGH);
};

/** Every day of a person, or of both, who share one number. */
function picture(who, { reached, current, done, here, links }) {
  const isRound = who === 'both' ? ([x]) => x > 7 : () => who === 'her';
  const day = here ?? current;
  const known = Boolean(done);
  const tile = (place, i) => {
    const look = known ? lookOf(i + 1, { reached, current, done, here }) : done === null ? 'shut' : 'on';
    const drawn = shape(isRound(place), `tile ${look}`, place, isRound(place) ? 0.93 : 0.9)
      + (known && PHOTO_DAYS.includes(i + 1) ? shape(isRound(place), 'lens', place, 0.28) : '');
    return links ? `<a class="dot ${look}" href="/day/${i + 1}" aria-label="${saysOf(i + 1, { current, done })}">${drawn}</a>` : drawn;
  };
  // The ring lies on top of the tiles around it.
  const ring = known && day ? shape(isRound(placeOf(day)), 'ring', placeOf(day), 0.96) : '';
  return `<defs>${scale(`roast-${who}`, HIGH, 0)}</defs><g fill="url(#roast-${who})">${PLACES.map(tile).join('')}</g>${ring}`;
}

const svg = (name, box, inside, label) => html`<svg class="${name}" viewBox="${box}"${raw(label ? ` role="group" aria-label="${label}"` : ' aria-hidden="true"')}>${raw(inside)}</svg>`;

/**
 * A person's 180 days. `done` are the coloured ones: null if they are private, and nothing for a number that is full.
 * `here` is the day whose page it is. With `links` every day opens its page. A `flat` one stays a drawing.
 */
export function tiles(who, { reached, current, done, here, links = false, flat = false } = {}) {
  const drawn = (name) => svg(name, '-.1 -.1 16.2 16.2', picture(who, { reached, current, done, here, links }), links && 'The 180 days');
  return flat ? drawn('tiles') : solid('tiles', drawn('all-tiles'), who);
}

const SIGN = solid('tiles', svg('all-tiles', '-.1 -.1 16.2 16.2', picture('both', {})), 'both');
/** The sign of the site: his tiles on the left, hers on the right. */
export const sign = () => SIGN;

/** A number in a person's digits. That of a `day` can have the colour of its tile. */
export function number(n, who, { day } = {}) {
  const { width, digits } = written(n, who);
  return svg('number', `0 0 ${width} ${HIGH}`, day ? `<defs>${scaleOf(`day-${day}`, day)}</defs><g fill="url(#day-${day})">${digits}</g>` : `<g>${digits}</g>`);
}

/** Waves, wider than any number, over as much as fills it. The style lets them rise. */
const LEVEL = 'M-9 1q1.5-1 3 0t3 0 3 0 3 0 3 0 3 0 3 0 3 0 3 0 3 0V20H-9Z';

/** The number of a day, to be filled. */
export function cup(day, who) {
  const { width, digits } = written(day, who);
  return svg('cup', `0 0 ${width} ${HIGH}`, `<defs><clipPath id="cup">${digits}</clipPath>${scaleOf('pour', day)}</defs><g class="china">${digits}</g>`
    + `<g clip-path="url(#cup)"><path class="level" fill="url(#pour)" d="${LEVEL}"/></g>`);
}
