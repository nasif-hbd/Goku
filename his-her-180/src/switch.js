// The one switch for how the site looks: its four looks, and light or dark. Every page has it at the top, in every
// look, and the settings have it as well. public/frame.js does what its buttons say, and each look has a style for it.

import { html, raw } from './html.js';
import { icon } from './icons.js';

const picture = (ground, inside) => raw(`<svg viewBox="0 0 60 40" aria-hidden="true"><rect width="60" height="40" fill="${ground}"/>${inside}</svg>`);

/** The petals of a small dahlia: `count` on each side, his colour on the left and hers on the right. */
const petals = (count, out, [width, length], [his, her]) => Array.from({ length: 2 * count }, (_, i) =>
  `<ellipse cx="30" cy="${20 - out}" rx="${width}" ry="${length}" fill="${i < count ? her : his}" transform="rotate(${(i + 0.5) * 180 / count} 30 20)"/>`).join('');

/** A small flower of four petals on its stem, `x` from the left. */
const bloom = (x, petals, heart) => `<path d="M${x - 0.9} 16h1.8v20h-1.8z" fill="#4fc3ff"/><g fill="${petals}">${
  [[-4, -4], [4, -4], [-4, 4], [4, 4]].map(([right, down]) => `<circle cx="${x + right}" cy="${15 + down}" r="4.7"/>`).join('')}</g><circle cx="${x}" cy="15" r="2.2" fill="${heart}"/>`;

/** The looks, each with its name and a small picture in its own colours, light or dark. */
const LOOKS = {
  pine: ['Pine', picture('#14104a', '<path d="M0 20C12 10 20 24 34 15S52 6 60 10V0H0z" fill="#3fe0f0" opacity=".55"/><path d="M0 12c16 10 26-6 38 4s16 2 22 0V0H0z" fill="#b44dff" opacity=".5"/>'
    + '<path d="M0 34 8 20l6 10 7-15 9 17 8-13 7 11 8-14 7 12v22H0z" fill="#23256b"/>' + bloom(20, '#ffe64d', '#ff74bd') + bloom(40, '#ff8ccd', '#ffe04d'))],
  garden: ['Garden', picture('#f7f7f3', '<path d="M28.6 20h2.8v20h-2.8z" fill="#a7b692"/><path d="M28.6 37C28 29.5 21.5 27.5 15.5 31c0 7 7.5 9.5 13.1 6zM31.4 37C32 29.5 38.5 27.5 44.5 31c0 7-7.5 9.5-13.1 6z" fill="#c5d0b5"/>'
    + '<g fill="#f3c6c5"><circle cx="24" cy="9.5" r="7"/><circle cx="36" cy="9.5" r="7"/><circle cx="24" cy="21.5" r="7"/><circle cx="36" cy="21.5" r="7"/></g>'
    + '<g fill="#b04f66"><circle cx="24" cy="9.5" r="1.7"/><circle cx="36" cy="9.5" r="1.7"/><circle cx="24" cy="21.5" r="1.7"/><circle cx="36" cy="21.5" r="1.7"/></g><circle cx="30" cy="15.5" r="2.6" fill="#e2b74e"/>')],
  dahlia: ['Dahlia', picture('#3a0f45', petals(6, 12, [3.4, 6.6], ['#ffa72b', '#ff5cab']) + petals(4, 6.2, [2.9, 5.2], ['#ffc85c', '#ff92c9']))],
  coffee: ['Coffee', picture('#e0cfb8', '<g transform="translate(13.75 6) scale(1.75)"><path d="M2 0h2v16H2V2.83l-2 2V2zM5 0h6v16H5zm2 2v5h2V2zm0 7v5h2V9zM12 0h6v16h-6zm2 2v12h2V2z" fill="#fff" fill-rule="evenodd"/>'
    + '<path d="M2 6h2v10H2zM5 6h2v1h2V6h2v10H5zm2 3v5h2V9zM12 6h2v8h2V6h2v10h-6z" fill="#7b5238" fill-rule="evenodd"/></g>')],
};

const lookButton = (name, isOn) => {
  const [label, art] = LOOKS[name];
  return html`
<button type="button" data-style="${name}" aria-pressed="${String(isOn)}">${art}<span>${label}</span></button>`;
};

const colourButton = (isDark, isOn) => html`
<button type="button" data-dark="${String(isDark)}" aria-pressed="${String(isOn)}">${icon(isDark ? 'moon' : 'sun')}<span>${isDark ? 'Dark' : 'Light'}</span></button>`;

/** All of it. `look` is the one this page has, and `dark` says whether it's dark. */
export const lookChoices = (look, dark) => html`<div class="look-names" role="group" aria-label="Look">${Object.keys(LOOKS).map((name) => lookButton(name, name === look))}</div>
<div class="look-colours" role="group" aria-label="Light or dark">${[false, true].map((isDark) => colourButton(isDark, isDark === dark))}</div>
<p>This device remembers it.</p>`;

/** The same behind one button, for the top of a page. It opens without a script. */
export const lookSwitch = (look, dark) => html`<details class="look-switch"><summary>${icon('palette')}<span>Look</span></summary>
<div class="look-panel">${lookChoices(look, dark)}</div></details>`;
