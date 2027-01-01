// The landscape behind the login of Garden: fields of flowers up to the sky, a sun that is the moon at night, and flowers in every colour.
// The two tall ones that belong to the books stand in front of it, see src/pages/login.js. public/app.css has the colours.

import { html, raw } from '../html.js';

const short = (number) => Number(number.toFixed(1));
const circle = (x, y, r, name = '') => `<circle${name && ` class="${name}"`} cx="${short(x)}" cy="${short(y)}" r="${r}"/>`;
/** `count` of something around the middle of a flower. */
const around = (count, make) => Array.from({ length: count }, (_, i) => make(i * 2 * Math.PI / count, i * 360 / count)).join('');

/** The heads of the flowers, about 60 wide. The first one is the books' own. */
const HEADS = {
  four: [[-15, -15], [15, -15], [15, 15], [-15, 15]].map(([x, y]) => circle(x, y, 16)).join('') + circle(0, 0, 6, 'eye'),
  five: around(5, (turn) => circle(Math.sin(turn) * 17, -Math.cos(turn) * 17, 14)) + circle(0, 0, 9, 'eye'),
  daisy: around(11, (turn, degrees) => `<ellipse cy="-20" rx="5.6" ry="13" transform="rotate(${short(degrees)})"/>`) + circle(0, 0, 9.5, 'eye'),
  tulip: '<path d="M-20-24C-24 8-13 22 0 22S24 8 20-24L9-9 0-29-9-9Z"/>',
  spike: Array.from({ length: 7 }, (_, i) => circle(i % 2 ? 5 : -5, i * 11 - 44, 6.5 + i * 0.5)).join(''),
};

/** A flower that stands at `x` with its foot on `y`: which head, how high, how large, its colour, and how far it leans. */
const stands = ([kind, x, y, high, size, colour, lean = 0]) => `<g class="c${colour}" transform="translate(${x} ${y}) rotate(${lean})">` +
  `<path class="stalk" d="M0 10Q${lean * 2 + 4}-${short(high / 2)} 0-${high}"/>` +
  `<path class="blade" d="M1-${short(high * 0.12)}Q${short(high * 0.24)}-${short(high * 0.2)} ${short(high * 0.26)}-${short(high * 0.52)}Q4-${short(high * 0.4)} 1-${short(high * 0.12)}Z"/>` +
  `<g transform="translate(0-${high}) scale(${size})">${HEADS[kind]}</g></g>`;

const FAR = [
  ['four', 60, 560, 70, 0.62, 1, -3], ['daisy', 150, 552, 88, 0.6, 5, 2], ['tulip', 236, 540, 66, 0.62, 3], ['five', 330, 532, 84, 0.6, 2, -4],
  ['four', 742, 548, 74, 0.6, 2, 3], ['daisy', 806, 552, 66, 0.6, 1, -3], ['tulip', 876, 548, 84, 0.62, 5, 2],
  ['spike', 962, 540, 62, 0.62, 4], ['five', 1050, 530, 86, 0.62, 3, 3], ['four', 1136, 522, 70, 0.6, 5, -3], ['daisy', 1226, 520, 84, 0.6, 2, 2],
  ['tulip', 1316, 522, 64, 0.62, 1, -3], ['five', 1398, 528, 84, 0.6, 4, 2],
];
const NEAR = [
  ['spike', 20, 668, 130, 1.05, 4, 4], ['five', 104, 672, 104, 1.05, 1, -5], ['daisy', 190, 676, 160, 1.1, 2, 3], ['tulip', 268, 676, 98, 1, 3, -3],
  ['daisy', 730, 668, 100, 1.05, 3, 4], ['spike', 812, 670, 164, 1.1, 4, -2], ['four', 888, 674, 108, 1.05, 1, 4],
  ['tulip', 968, 676, 150, 1.1, 2, 2], ['five', 1052, 676, 112, 1.05, 5, -4], ['daisy', 1134, 672, 168, 1.1, 1, 3], ['tulip', 1214, 670, 104, 1.05, 4, -3],
  ['four', 1292, 672, 150, 1.05, 3, 4], ['five', 1374, 670, 108, 1.05, 2, -3], ['spike', 1434, 668, 150, 1.05, 5, -4],
];
const STARS = [[70, 92], [356, 34], [298, 132], [420, 58], [548, 150], [640, 46], [742, 120], [866, 34], [968, 142], [1088, 62], [1204, 128], [1330, 48], [1408, 158], [220, 214], [480, 236], [820, 226], [1120, 230]];

export const meadow = html`<svg class="scene meadow" viewBox="0 0 1440 760" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${raw(
  `<g class="stars">${STARS.map(([x, y], i) => circle(x, y, i % 3 ? 2 : 3)).join('')}</g><g class="far-1"><circle class="glow" cx="610" cy="380" r="150"/><circle class="sun" cx="610" cy="380" r="92"/></g>` +
  '<path class="h1 far-1" d="M-40 470C180 390 330 400 520 452S900 520 1080 442 1340 392 1480 420V800H-40Z"/>' +
  '<g class="far-2"><path class="h2" d="M-40 560C200 500 420 520 640 546S1120 520 1480 500V800H-40Z"/>' + FAR.map(stands).join('') + '</g>' +
  '<g class="far-3"><path class="h3" d="M-40 640C240 672 420 676 640 652S1160 700 1480 640V800H-40Z"/>' + NEAR.map(stands).join('') + '</g>' +
  '<path class="h4 far-4" d="M-60 690C260 664 480 668 720 682S1200 660 1500 684V820H-60Z"/>')}</svg>`;
