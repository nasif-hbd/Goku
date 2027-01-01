// Depth. Two things on this site can be looked at from another side:
//   - the days: a flower, the tiles of Coffee and its big number are solid things that can be turned with a finger or the
//     mouse, and where the drawing has links a tap on a day opens it. Each is made from the drawing that the page
//     already has, and the drawing stays for the keyboard, for paper, and wherever a browser can't do this;
//   - cards and landscapes, which lean towards the finger or the mouse. The styles say how far, see --x and --y there.
// Nothing here moves by itself for somebody who asked their device for less motion.

import { clamp } from './measure.js';

// Cards and landscapes lean

const LEANING = '.stat, .cards a, .quote, .chapter, .each, .flowers .card, .pick > span, .stage .pick, .panel';
const landscape = document.querySelector('.story, .table');
let leaning = null;

function lean(element, x, y) {
  element.style.setProperty('--x', x.toFixed(3));
  element.style.setProperty('--y', y.toFixed(3));
}

function level() {
  if (!leaning) return;
  leaning.classList.remove('leans');
  lean(leaning, 0, 0);
  leaning = null;
}

function follow({ target, clientX, clientY }) {
  const card = target.closest?.(LEANING);
  if (card !== leaning) level();
  if (card) {
    // Where it lies level, or it would lean away from itself. A card that leans already is nearly as large.
    const { left, top, width, height } = card.getBoundingClientRect();
    leaning = card;
    card.classList.add('leans');
    lean(card, clamp((clientX - left) / width * 2 - 1, -1, 1), clamp((clientY - top) / height * 2 - 1, -1, 1));
  }
  if (landscape) lean(landscape, clientX / innerWidth * 2 - 1, clientY / innerHeight * 2 - 1);
}

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  let last = null;
  const soon = (event) => {
    if (!last) requestAnimationFrame(() => { follow(last); last = null; });
    last = event;
  };
  document.addEventListener('pointermove', (event) => { if (event.pointerType === 'mouse') soon(event); }, { passive: true });
  document.addEventListener('pointerdown', (event) => { if (event.pointerType !== 'mouse') soon(event); }, { passive: true });
  for (const end of ['pointerup', 'pointercancel']) document.addEventListener(end, ({ pointerType }) => { if (pointerType !== 'mouse') setTimeout(level, 160); });
  document.documentElement.addEventListener('pointerleave', level);
}

// Each solid thing is made when it comes near the screen, and what that takes is fetched only then, so that nothing else
// on the page waits for it. It comes all at once, so that the next page has it, whatever is solid there. Where colours are
// the device's own the drawing is better.

async function make(place) {
  const [{ hold }, { days }, { number }] = await Promise.all([import('./hold.js'), import('./days.js'), import('./number.js')]);
  if (place.isConnected) hold(place, place.classList.contains('pour-in') ? number : days);
}

if (!matchMedia('(forced-colors: active)').matches && 'IntersectionObserver' in window && 'ResizeObserver' in window) {
  const coming = new IntersectionObserver((places) => {
    for (const { target, isIntersecting } of places) {
      if (!isIntersecting) continue;
      coming.unobserve(target);
      make(target).catch(() => {}); // Without a connection the drawing stays
    }
  }, { rootMargin: '300px' });
  for (const place of document.querySelectorAll('.solid')) coming.observe(place);
}
