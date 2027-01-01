// The landscape behind the login of Pine: northern lights over mountains, and a forest of pines in the snow.
// What is further away moves less when the page is looked at from another side. public/pine.css has the colours.

import { html, raw } from '../html.js';

const short = (number) => Number(number.toFixed(1));

/** A pine with its foot on `y`: six layers of branches, each a little narrower than the one below. */
function pine([x, y, high]) {
  const half = high * 0.24;
  const layers = 6;
  const left = [];
  const right = [];
  for (let i = 0; i < layers; i++) {
    const out = half * (i + 1) / layers;
    const low = y - high + high * 0.94 * (i + 1) / layers;
    left.push(`${short(x - out)} ${short(low)}L${short(x - out * 0.42)} ${short(low - high * 0.035)}`);
    right.push(`${short(x + out * 0.42)} ${short(low - high * 0.035)}L${short(x + out)} ${short(low)}`);
  }
  return `M${short(x)} ${short(y - high)}L${left.join('L')}V${y}H${short(x + half * 0.42)}L${right.toReversed().map((side) => side.split('L').toReversed().join('L')).join('L')}Z`;
}

const row = (count, from, step, make) => Array.from({ length: count }, (_, i) => pine(make(from + i * step, i))).join('');
/** Heights that look grown, and are the same every time. */
const grown = (i, least, more) => least + more * Math.abs(Math.sin(i * 2.4 + 0.7));

const STARS = [[60, 70], [150, 160], [248, 44], [330, 220], [426, 96], [520, 30], [604, 176], [690, 80], [782, 210], [860, 40], [950, 130], [1046, 60], [1130, 200], [1212, 90], [1300, 36], [1392, 150], [100, 290], [560, 290], [1000, 280], [1260, 270]];

/** A curtain of light: along its lower edge it's bright, and it fades upwards. */
const light = (name, d) => `<path class="light ${name}" d="${d}" fill="url(#${name})"/>`;
const fade = (name) => `<linearGradient id="${name}" x1="0" y1="1" x2="0" y2="0"><stop/><stop offset=".38"/><stop offset="1"/></linearGradient>`;

export const aurora = html`<svg class="scene aurora" viewBox="0 0 1440 760" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${raw(
  `<defs>${['light-1', 'light-2', 'light-3'].map(fade).join('')}</defs>` +
  `<g class="stars">${STARS.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 1.6 : 2.6}"/>`).join('')}</g><g class="far-1">` +
  light('light-1', 'M-80 420C120 300 300 440 520 360S900 180 1120 290 1400 260 1540 170V-60C1320 -20 1180 30 1000 0S640 120 460 110 120 20-80 130Z') +
  light('light-2', 'M-80 300C160 380 330 210 560 250S960 420 1200 330 1420 360 1540 300V20C1360 90 1210 50 1040 110S700 30 520-10 130 110-80 30Z') +
  light('light-3', 'M-80 440C120 500 260 330 460 420S620 480 780 410 1120 330 1300 420 1460 400 1540 380V160C1380 210 1240 140 1080 170S760 240 620 220 280 130 120 210 0 250-80 220Z') +
  '</g><path class="h1 far-1" d="M-40 560 130 440 250 520 430 372 590 500 720 420 900 540 1080 396 1240 510 1350 446 1480 530V800H-40Z"/>' +
  '<path class="snow far-1" d="M430 372 492 422 462 418 440 440 418 414 380 413ZM1080 396 1138 438 1106 434 1082 456 1060 430 1034 432ZM130 440 176 471 150 468 130 484 112 466 92 467ZM720 420 764 447 738 445 722 458 704 442 690 440Z"/>' +
  `<g class="far-2"><path class="h2" d="M-40 590C220 548 420 590 680 570S1180 540 1480 584V800H-40Z"/><path class="h2" d="${row(34, -20, 45, (x, i) => [x, 606, grown(i, 64, 62)])}"/></g>` +
  `<g class="far-3"><path class="h3" d="M-40 664C240 628 460 668 720 650S1200 632 1480 664V800H-40Z"/><path class="h3" d="${row(19, -30, 84, (x, i) => [x, 684, grown(i + 9, 118, 96)])}"/></g>` +
  '<path class="h4 far-4" d="M-60 712C240 678 470 706 730 694S1210 676 1500 706V820H-60Z"/>')}</svg>`;
