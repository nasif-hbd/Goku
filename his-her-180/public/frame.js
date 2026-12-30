// Light or dark pages, the two looks of the site, the menu of small screens, and the way through the flower with the Tab key.

const root = document.documentElement;
root.classList.add('scripted');

// Light or dark

const DARK = 'hh180-look=dark';
const looks = document.querySelectorAll('[data-look]');
const isDark = () => document.cookie.split('; ').includes(DARK);

function look(dark) {
  root.classList.toggle('dark', dark);
  for (const button of looks) button.setAttribute(button.matches('[role=switch]') ? 'aria-checked' : 'aria-pressed', String(dark));
  // The phone's own bar at the top has the colour of the page.
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.body).getPropertyValue('--ground').trim();
}

for (const button of looks) button.addEventListener('click', () => {
  const dark = !root.classList.contains('dark');
  // The site reads this, so that the next page is dark from the start. See src/http.js.
  document.cookie = `${DARK}; Max-Age=${dark ? 31_536_000 : 0}; Path=/; Secure; SameSite=Lax`;
  look(dark);
});
// It may have been changed in another tab.
document.addEventListener('visibilitychange', () => { if (!document.hidden && isDark() !== root.classList.contains('dark')) look(isDark()); });

// The two looks. Each has pages of its own, so the site has to send this one again. See src/looks.js.

const DAHLIA = 'hh180-style=dahlia';
const isDahlia = Boolean(document.querySelector('link[href$="/dahlia.css"]'));

for (const button of document.querySelectorAll('[data-style]')) button.addEventListener('click', () => {
  document.cookie = `${DAHLIA}; Max-Age=${button.dataset.style === 'dahlia' ? 31_536_000 : 0}; Path=/; Secure; SameSite=Lax`;
  scrollTo({ top: 0, behavior: 'instant' });
  location.reload();
});
// A page that the browser has kept comes back in the look it was left in.
addEventListener('pageshow', ({ persisted }) => { if (persisted && document.cookie.split('; ').includes(DAHLIA) !== isDahlia) location.reload(); });

// The menu

const menu = document.querySelector('.menu');
const opener = document.querySelector('.to-menu');
if (menu) {
  const rest = document.querySelectorAll('.skip, .bar, main, .end');
  let closer = null;

  const turn = (open) => {
    if (open === document.body.classList.contains('with-menu')) return;
    document.body.classList.toggle('with-menu', open);
    opener.setAttribute('aria-expanded', String(open));
    for (const part of rest) part.inert = open;
    (open ? menu.querySelector('.shut') : opener).focus({ preventScroll: true });
    // An Android phone's Back closes the menu, where the browser can tell the page about it.
    closer?.destroy();
    closer = open && 'CloseWatcher' in window ? new window.CloseWatcher() : null;
    closer?.addEventListener('close', () => turn(false));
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
  // In a low window the menu can be longer than the screen.
  menu.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
}

// Firefox scrolls to everything that gets the focus, except to parts of a drawing. (In Chromium a drawing that listens for
// the focus takes it itself, so this is not on the flower.) Only for the keyboard: a tap gives the focus as well, and a dot
// that moves between pressing and letting go doesn't open.
document.addEventListener('focusin', ({ target }) => {
  if (!target.matches('a.dot:focus-visible')) return;
  const { top, bottom } = target.getBoundingClientRect();
  // A bar may lie over the page. How much room it needs is in the style.
  const style = getComputedStyle(root);
  const above = top - (parseFloat(style.scrollPaddingTop) || 16);
  const below = bottom + (parseFloat(style.scrollPaddingBottom) || 16) - innerHeight;
  if (above < 0 || below > 0) scrollBy({ top: above < 0 ? above : below, behavior: 'instant' });
});
