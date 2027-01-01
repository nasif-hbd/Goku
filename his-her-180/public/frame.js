// How the site looks on this device, the menu of small screens, and the way through the flower with the Tab key.

const root = document.documentElement;
root.classList.add('scripted');

/** Lets the Back of an Android phone close something, where the browser can tell the page about it. Gives what takes that away again. */
function closedByBack(close) {
  if (!('CloseWatcher' in window)) return () => {};
  const watcher = new window.CloseWatcher();
  watcher.addEventListener('close', close);
  return () => watcher.destroy();
}

// The one switch for how the site looks. src/switch.js has its buttons, which stand at the top of every page and in the
// settings. The site reads these cookies, so that the next page is right from the start: see src/http.js.

const keep = (cookie, isOn) => { document.cookie = `${cookie}; Max-Age=${isOn ? 31_536_000 : 0}; Path=/; Secure; SameSite=Lax`; };
const kept = () => document.cookie.split('; ');

const DARK = 'hh180-look=dark';
const tones = document.querySelectorAll('[data-dark]');

function paint(dark) {
  root.classList.toggle('dark', dark);
  for (const tone of tones) tone.setAttribute('aria-pressed', String(tone.dataset.dark === String(dark)));
  // The phone's own bar at the top has the colour of the page.
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.body).getPropertyValue('--ground').trim();
}

for (const tone of tones) {
  tone.addEventListener('click', () => {
    const dark = tone.dataset.dark === 'true';
    keep(DARK, dark);
    paint(dark);
  });
}
// It may have been changed in another tab.
document.addEventListener('visibilitychange', () => {
  const dark = kept().includes(DARK);
  if (!document.hidden && dark !== root.classList.contains('dark')) paint(dark);
});

// Each of the four looks has pages of its own, so the site has to send this one again. See src/looks.js.
const looks = document.querySelectorAll('[data-style]');
const own = document.querySelector('[data-style][aria-pressed=true]').dataset.style;

for (const look of looks) {
  look.addEventListener('click', () => {
    const { style } = look.dataset;
    keep(`hh180-style=${style}`, style !== 'pine'); // Pine is what a device has that has chosen nothing
    if (style === own) return;
    // It begins at the top. Left to itself, the browser would look for a part that was in view before.
    history.scrollRestoration = 'manual';
    scrollTo({ top: 0, behavior: 'instant' });
    location.reload();
  });
}
addEventListener('pageshow', ({ persisted }) => {
  history.scrollRestoration = 'auto';
  // A page that the browser has kept comes back in the look it was left in.
  const style = kept().find((cookie) => cookie.startsWith('hh180-style='))?.slice('hh180-style='.length) ?? 'pine';
  if (persisted && style !== own) location.reload();
});

// At the top of a page the switch opens and closes without a script. This closes it as well when somebody goes on.
const panel = document.querySelector('.look-switch');
const shut = () => { panel.open = false; };
let forgetBack = () => {};
panel.addEventListener('toggle', () => {
  forgetBack();
  forgetBack = panel.open ? closedByBack(shut) : () => {};
});
// An iPhone sends no click for a tap on something that can't be tapped.
document.addEventListener('pointerdown', ({ target }) => { if (!panel.contains(target)) shut(); });
panel.addEventListener('focusout', ({ relatedTarget }) => { if (relatedTarget && !panel.contains(relatedTarget)) shut(); });
panel.addEventListener('keydown', ({ key }) => {
  if (key !== 'Escape' || !panel.open) return;
  shut();
  panel.querySelector('summary').focus();
});
addEventListener('pageshow', ({ persisted }) => { if (persisted) shut(); });

// The menu

// Coffee's menu beside a page can be longer than a low window too.
const ways = document.querySelector('.top nav');
const way = ways?.querySelector('[aria-current]');
if (way) {
  const show = () => { ways.scrollTop += Math.max(0, way.getBoundingClientRect().bottom + 8 - ways.getBoundingClientRect().bottom); };
  show();
  if (document.readyState !== 'complete') addEventListener('load', show);
}

const menu = document.querySelector('.menu');
const opener = document.querySelector('.to-menu');
if (menu) {
  const rest = document.querySelectorAll('.skip, .bar, main, .end');
  let forget = () => {};

  const turn = (open) => {
    if (open === document.body.classList.contains('with-menu')) return;
    document.body.classList.toggle('with-menu', open);
    opener.setAttribute('aria-expanded', String(open));
    for (const part of rest) part.inert = open;
    (open ? menu.querySelector('.shut') : opener).focus({ preventScroll: true });
    forget();
    forget = open ? closedByBack(() => turn(false)) : () => {};
  };

  opener.setAttribute('aria-expanded', 'false');
  opener.addEventListener('click', (event) => {
    event.preventDefault();
    turn(true);
  });
  for (const way of document.querySelectorAll('.shut, .shade')) {
    way.addEventListener('click', (event) => {
      event.preventDefault();
      turn(false);
    });
  }
  addEventListener('keydown', ({ key }) => { if (key === 'Escape') turn(false); });
  addEventListener('pageshow', () => turn(false)); // the browser may keep a page the way it was left
  matchMedia('(min-width: 43.76rem)').addEventListener('change', () => turn(false));
  // In a low window the menu can be longer than the screen. Safari may get here before the style of the page, when the menu
  // is still a part of the page, so only the menu is moved and never what is around it.
  const show = () => {
    const here = menu.querySelector('[aria-current]')?.getBoundingClientRect();
    if (!here) return;
    const { top } = menu.getBoundingClientRect();
    const end = menu.querySelector('ul:last-of-type'); // it stays in view, above the rest
    if (end.querySelector('[aria-current]')) return;
    const bottom = end.getBoundingClientRect().top;
    const [above, below] = [here.top - 16 - top, here.bottom + 16 - bottom];
    if (above < 0 || below > 0) menu.scrollTop += above < 0 ? above : below;
  };
  show();
  if (document.readyState !== 'complete') addEventListener('load', show);
}

// Firefox scrolls to what gets the focus, but not to parts of a drawing, and not to a button that shows only in part. Only
// for the keyboard: a tap gives the focus as well, and what moves between pressing and letting go doesn't open.
function showWhole(one) {
  const { top, bottom } = one.getBoundingClientRect();
  // A bar may lie over the page. How much room it needs is in the style.
  const style = getComputedStyle(root);
  const above = top - (parseFloat(style.scrollPaddingTop) || 16);
  const below = bottom + (parseFloat(style.scrollPaddingBottom) || 16) - innerHeight;
  if (above < 0 || below > 0) scrollBy({ top: above < 0 ? above : below, behavior: 'instant' });
}
document.addEventListener('focusin', ({ target }) => {
  // In Chromium a drawing that listens for the focus takes it itself, so this is not on the flower. What is in the menu
  // doesn't move with the page. This comes before the browser scrolls, which then has nothing left to do.
  if (!target.matches(':is(main, .end) :is(a, button, summary):focus-visible')) return;
  const { top, bottom } = target.getBoundingClientRect();
  if (target.matches('.dot') || (top < innerHeight && bottom > 0)) showWhole(target);
});
