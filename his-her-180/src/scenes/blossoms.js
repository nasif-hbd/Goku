// What is behind the login of Dahlia: blossoms in neon colours that float in the evening light, near ones and far ones.
// What is further away moves less when the page is looked at from another side. public/dahlia.css has the colours.

import { html, raw } from '../html.js';

const short = (number) => Number(number.toFixed(1));

/** The rows of one blossom, from the outside: how many petals, how far out they begin and end, and how wide they are. */
const ROWS = [[16, 42, 100, 25], [13, 30, 78, 24], [10, 18, 57, 22], [7, 6, 36, 19]];
const PETAL = ([, foot, tip, wide]) => `M0 ${-foot}C${short(wide * 0.3)} ${short(-foot - (tip - foot) * 0.3)} ${short(wide * 0.62)} ${short(-tip + (tip - foot) * 0.34)} 0 ${-tip}` +
  `C${short(-wide * 0.62)} ${short(-tip + (tip - foot) * 0.34)} ${short(-wide * 0.3)} ${short(-foot - (tip - foot) * 0.3)} 0 ${-foot}Z`;
const BLOSSOM = `<g id="blossom">${ROWS.map((row, i) => `<g class="ring-${i + 1}">${
  Array.from({ length: row[0] }, (_, j) => `<path d="${PETAL(row)}" transform="rotate(${short((j + (i % 2) / 2) * 360 / row[0])})"/>`).join('')}</g>`).join('')}<circle class="middle" r="9"/></g>`;

/** Each is [x, y, size, turn, colour]. The first ones are the furthest. */
const FAR = [[250, 470, 0.5, 8, 3], [640, 70, 0.34, 20, 1], [960, 640, 0.5, 4, 2], [1330, 330, 0.46, 15, 4], [520, 660, 0.4, 12, 5]];
const MIDDLE = [[760, 560, 0.78, 10, 4], [1180, 90, 0.74, 24, 2], [640, 330, 0.5, 5, 1]];
const NEAR = [[1390, 640, 1.5, 12, 1], [40, 720, 1.25, 18, 2], [620, 790, 1.05, 3, 3]];
const floats = ([x, y, size, turn, colour]) => `<use class="c${colour}" href="#blossom" transform="translate(${x} ${y}) scale(${size}) rotate(${turn})"/>`;

export const blossoms = html`<svg class="scene blossoms" viewBox="0 0 1440 760" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${raw(
  `<defs>${BLOSSOM}</defs><g class="far-1">${FAR.map(floats).join('')}</g><g class="far-2">${MIDDLE.map(floats).join('')}</g><g class="far-4">${NEAR.map(floats).join('')}</g>`)}</svg>`;
