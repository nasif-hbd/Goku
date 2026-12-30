// The second look, Dahlia, in a real browser: choosing it, its menu, the petal of a day, light and dark, and what windows
// of every size, large letters, high contrast and the keyboard make of every screen.

import assert from 'node:assert/strict';
import { answer, becomes, box, chosen, colour, ENGINE, expect, isOn, LAPTOP, marksOf, movingAfter, noteOf, NOT_SAVED, NOT_SAVED_YET, open, PASSWORD,
  phone as anyPhone, press, saved, says, SCREENS, site, test, tick, turn, write } from './browser.js';
import { at } from './helpers.js';

const phone = (who, options) => anyPhone(who, { look: 'dahlia', ...options });
const STILL = { reducedMotion: 'reduce' };
/** Every kind of page, and in both books, because his is hers in a mirror. */
const PAGES = [SCREENS[0], ['his', SCREENS[1][1]], SCREENS[1]];

// Choosing it

const isIn = (page, look) => expect(page.locator('link[rel=stylesheet]')).toHaveAttribute('href', look === 'dahlia' ? /\/dahlia\.css$/ : /\/app\.css$/);

test('one tap gives a device the other look on every page from then on, and another tap gives the first one back', async () => {
  const context = await anyPhone('her', { look: 'garden' });
  const page = await open(context, '/');
  await isIn(page, 'garden');
  await press(page, 'Dahlia look');
  await isIn(page, 'dahlia');
  await expect(page).toHaveURL('/');

  // The next pages have it from the start, before any script has run.
  await context.route('**/*.js', (route) => route.abort());
  for (const path of ['/today', '/login', '/nothing-here']) await isIn(await open(context, path), 'dahlia');
  await context.unrouteAll();
  const style = async () => (await context.cookies()).find(({ name }) => name === 'hh180-style');
  assert.ok((await style()).expires - Date.now() / 1000 > 360 * 86_400, 'for a year');

  // The settings have the way to the other look, the same in both.
  await page.goto('/settings');
  for (const [name, look] of [['Garden look', 'garden'], ['Dahlia look', 'dahlia'], ['Garden look', 'garden']]) {
    await page.getByRole('main').getByRole('button', { name }).click();
    await isIn(page, look);
    await expect(page).toHaveURL('/settings');
  }
  assert.equal(await style(), undefined);
});

test('the other look begins at the top of the page, also when it was chosen at the foot', async () => {
  const page = await open(await phone('his'), '/day/9');
  await page.getByRole('contentinfo').getByRole('button', { name: 'Garden look' }).click();
  await isIn(page, 'garden');
  await expect(page).toHaveURL('/day/9');
  assert.equal(await page.evaluate(() => scrollY), 0);
});

test('changing the look loses nothing that was just typed, also when it couldn’t be saved at once', async () => {
  const context = await phone('her');
  const page = await open(context, '/today');
  let tries = 0;
  await context.route('**/api/note', (route) => (tries++ ? route.continue() : route.abort()));
  await box(page).fill('typed a moment ago');
  await page.getByRole('contentinfo').getByRole('button', { name: 'Garden look' }).click();
  await isIn(page, 'garden');
  await expect(box(page)).toHaveValue('typed a moment ago');
  await saved(page);
  assert.equal(await noteOf('her'), 'typed a moment ago');
});

test('a page that the browser has kept comes back in the look that was chosen since', async () => {
  const page = await open(await anyPhone('her', { look: 'garden', keepsPages: true }), '/week/2');
  await page.goto('/settings');
  await page.getByRole('main').getByRole('button', { name: 'Dahlia look' }).click();
  await isIn(page, 'dahlia');
  await page.goBack();
  await expect(page).toHaveURL('/week/2');
  await isIn(page, 'dahlia');

  // Today's browsers load a page like these again once a cookie has changed. One that doesn't would say this.
  const context = await anyPhone(null, { look: 'garden' });
  const login = await open(context, '/login');
  await press(await open(context, '/'), 'Dahlia look');
  await expect.poll(async () => (await context.cookies()).length).toBe(1);
  await isIn(login, 'garden');
  await login.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await isIn(login, 'dahlia');
});

// Around every page

const menuOf = (page) => page.getByRole('navigation', { name: 'Menu' });

test('all of the menu is in view: at the foot of a phone however far one reads, beside the name in a wide window', async () => {
  for (const who of ['his', 'her']) {
    const page = await open(await phone(who, STILL), '/day/9');
    for (const [width, height] of [[320, 568], [390, 844], [430, 932], [820, 1180], [667, 375], [844, 390], [1024, 640], [1366, 599]]) {
      await page.setViewportSize({ width, height });
      const isWide = width > height && (width >= 960 || height <= 480);
      for (const down of isWide ? [0] : [0, 9999]) {
        const [bar, ...links] = await page.evaluate((down) => {
          scrollTo(0, down);
          const nav = document.querySelector('header nav');
          return [nav, ...nav.querySelectorAll('a')].map((e) => {
            const { left, right, top, bottom } = e.getBoundingClientRect();
            const [x, y] = [(left + right) / 2, bottom - 14];
            return { left, right, top, bottom, onTop: e.contains(document.elementFromPoint(x, y)) };
          });
        }, down);
        const where = `${who} at ${width} × ${height}, ${down}`;
        assert.equal(links.length, 6);
        assert.ok(isWide ? bar.bottom < 100 : Math.abs(bar.bottom - height) < 1, `${where}: the menu ends at ${bar.bottom}`);
        for (const [i, { left, right, bottom, onTop }] of links.entries()) {
          assert.ok(onTop && left >= 0 && right <= width && bottom <= height, `${where}: entry ${i + 1}`);
          assert.ok(!i || left >= links[i - 1].right - 1, `${where}: entries ${i} and ${i + 1} lie on top of each other`);
        }
      }
    }
  }
});

test('the menu leads on, and stays where it is while the page changes', async () => {
  const page = await open(await phone('her'), '/today');
  await expect(menuOf(page).getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');
  assert.equal(await menuOf(page).evaluate((nav) => getComputedStyle(nav).viewTransitionName ?? 'menu'), 'menu');
  await menuOf(page).getByRole('link', { name: 'Notes' }).click();
  await page.waitForURL('/notes');
  const still = await open(await phone('her', STILL), '/today');
  assert.equal(await menuOf(still).evaluate((nav) => getComputedStyle(nav).viewTransitionName ?? 'none'), 'none', 'for a phone that asks for less motion');
});

test('a small tab says that what was just tapped is saved, and goes; that something isn’t saved stays, on every page', async () => {
  const context = await phone('her');
  const page = await open(context, '/today');
  const tab = page.locator('.saved');
  await expect(tab).toBeHidden();
  await site.slow(500);
  await tick(page, 'move').click();
  await expect(tab).toHaveText('Saving…');
  await expect(tab).toBeInViewport({ ratio: 1 });
  await expect(tab).toHaveText('All saved');
  await expect(tab).toBeInViewport({ ratio: 1 });
  await expect(tab).toBeHidden({ timeout: 6000 });
  await site.slow(0);

  await context.route('**/api/note', (route) => route.abort());
  await write(page, 'typed on the bus');
  await says(page, NOT_SAVED_YET);
  const other = await open(context, '/book');
  for (const one of [page, other]) {
    await expect(one.locator('.saved')).toHaveText('Not saved yet');
    await expect(one.locator('.saved')).toBeInViewport({ ratio: 1 });
  }
  const [mark, bar] = await Promise.all([tab, menuOf(page)].map((part) => part.boundingBox()));
  assert.ok(mark.y + mark.height <= bar.y + 1, 'it stands on the menu');
  await context.unrouteAll();
  await turn(page, 'visible');
  await saved(page);
  await expect(other.locator('.saved')).toHaveText('All saved');
});

// Light and dark

test('dark colours: at once, on every page from then on, and light again the same way', async () => {
  const [LIGHT, DARK] = ['rgb(231, 241, 223)', 'rgb(0, 56, 43)'];
  const ground = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const bar = (page) => page.locator('meta[name=theme-color]').getAttribute('content');
  const dark = (page) => page.getByRole('contentinfo').getByRole('switch', { name: 'Dark colours' });
  const context = await phone('her');
  const page = await open(context, '/day/30');
  assert.deepEqual([await ground(page), await bar(page)], [LIGHT, '#ff8ab4']);
  await expect(dark(page)).not.toBeChecked();
  await dark(page).click();
  await expect(dark(page)).toBeChecked();
  assert.deepEqual([await ground(page), await bar(page)], [DARK, '#7a0f3d'], 'a photo day has a ground of its own, and so has the phone’s bar');

  // The next page is dark from the start, before any script has run.
  const next = await context.newPage();
  await next.route('**/*.js', (route) => route.abort());
  await next.goto('/week/2');
  assert.deepEqual([await ground(next), await bar(next)], [DARK, '#004b3a']);
  await next.close();

  await page.goto('/settings');
  const other = page.getByRole('main').getByRole('switch', { name: 'Dark colours' });
  await expect(other).toBeChecked();
  await other.click();
  for (const one of [other, dark(page)]) await expect(one).not.toBeChecked();
  assert.equal(await ground(page), LIGHT);
  assert.equal(await ground(await open(context, '/today')), LIGHT);
});

// The flower

test('his half grows from the right edge and hers from the left, both at the same height, so that two phones make it whole', async () => {
  for (const path of ['/today', '/flower', '/cover', '/closing', '/settings']) {
    const [his, her] = await Promise.all(['his', 'her'].map(async (who) => (await open(await phone(who, STILL), path)).evaluate(() => {
      const drawing = document.querySelector('.wheel') ?? document.querySelector('.half');
      const { left, right, top, bottom } = drawing.getBoundingClientRect();
      return [left, innerWidth - right, top, bottom].map(Math.round);
    })));
    assert.equal(his[1], 0, `${path}: his is ${his[1]} px away from the edge`);
    assert.deepEqual(her, [his[1], his[0], his[2], his[3]], path);
  }
});

test('a petal has another colour once its day comes, once that is over, and once it is coloured in', async () => {
  for (const who of ['his', 'her']) for (const dark of [false, true]) {
    await site.setNow(at('2027-01-09 20:00'));
    // In WebKit, Playwright puts a style of its own into the page for a picture, which the site would refuse.
    const context = await phone(who, { ...STILL, bypassCSP: true });
    if (dark) await context.addCookies([chosen('hh180-look', 'dark')]);
    const colourIn = (days) => site.sql('UPDATE accounts SET coloured = ? WHERE who = ?', JSON.stringify(days), who);
    const seen = [];
    for (const change of [() => colourIn([]), () => site.setNow(at('2027-01-10 20:00')), () => site.setNow(at('2027-01-11 20:00')), () => colourIn([10])]) {
      await change();
      const page = await open(context, '/flower');
      const clip = await page.locator('.half a[href="/day/10"]').evaluate((dot) => {
        const { x, y, width, height } = dot.getBoundingClientRect();
        return { x: Math.round(x + width * .2), y: Math.round(y + height / 2), width: 1, height: 1 }; // beside its number
      });
      seen.push((await page.screenshot({ clip })).toString('base64'));
    }
    assert.equal(new Set(seen).size, 4, `${who}, ${dark ? 'dark' : 'light'}: still to come, today, over, coloured in`);
  }
});

test('one tap colours the day in everywhere on its page, and a failed one takes all of it back', async () => {
  const context = await phone('his');
  const other = await open(context, '/day/3');
  await colour(other).click();
  await becomes(async () => (await marksOf('his', 3)).done, true);
  const page = await open(context, '/today');
  const count = page.locator('.count');
  const petal = page.locator('.heart .here');
  await expect(count).toHaveText('1 day coloured in');
  await expect(petal).not.toHaveClass(/\bon\b/);
  await colour(page).click();
  await expect(petal).toHaveClass(/\bon\b/);
  await expect(count).toHaveText('2 days coloured in');
  await becomes(async () => (await marksOf('his')).done, true);

  await context.setOffline(true);
  await colour(page).click();
  await expect(answer(page)).toHaveText(NOT_SAVED);
  await isOn(colour(page));
  await expect(petal).toHaveClass(/\bon\b/);
  await expect(count).toHaveText('2 days coloured in');
  await context.setOffline(false);
});

test('the colour runs over the petal and the first page opens like a flower, unless the phone asks for less motion', async () => {
  for (const [who, reducedMotion, moves] of [['her', 'no-preference', true], ['his', 'reduce', false]]) {
    const context = await phone(who, { reducedMotion });
    const page = await open(context, '/today');
    for (const button of [colour(page), tick(page, 'skin')]) {
      const moving = await movingAfter(page, button);
      assert.equal(moving.includes('::before'), moves, String(moving));
      await isOn(button);
    }
    const front = await context.newPage();
    await front.goto('/', { waitUntil: 'commit' });
    await front.locator('.button').waitFor();
    assert.equal(await front.evaluate(() => document.getAnimations().some(({ animationName }) => animationName === 'open')), moves);
  }
});

// Every screen, in every window

/** Goes through the words of a page as they stand in the window, and tells what is wrong with them. */
const flawsOf = (page) => page.evaluate(() => {
  // Titles let taps through to the petals below them. Here everything has to answer, so that it can be seen what covers what.
  const all = new CSSStyleSheet();
  all.replaceSync('* { pointer-events: auto !important; }');
  document.adoptedStyleSheets = [all];

  const flaws = new Set();
  const wide = document.documentElement.clientWidth;
  const isShown = (e) => !e.closest('.hide, .skip') && e.getClientRects().length > 0 && e.checkVisibility({ visibilityProperty: true });
  for (const e of document.querySelectorAll('body *')) {
    if (!(e instanceof HTMLElement) || !isShown(e)) continue;
    const { left, right } = e.getBoundingClientRect();
    if (left < -1 || right > wide + 1) flaws.add(`${e.outerHTML.slice(0, 40)} sticks out`);
  }
  for (const e of [document.documentElement, document.body]) if (e.scrollWidth > wide) flaws.add(`scrolls sideways by ${e.scrollWidth - wide} px`);

  const words = [];
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const boxesOf = (text, from, length) => {
    range.setStart(text, from);
    range.setEnd(text, from + length);
    return [...range.getClientRects()].filter(({ width }) => width > 0);
  };
  while (texts.nextNode()) {
    const text = texts.currentNode;
    const e = text.parentElement;
    if (e.closest('svg, textarea, noscript') || !isShown(e)) continue;
    for (const { 0: word, index } of text.data.matchAll(/\S+/g)) {
      // Only what has no space in it for more than 13 letters may have to be broken.
      if (word.length <= 13) for (const part of word.matchAll(/[\p{L}\p{N}]+/gu)) {
        if (new Set(boxesOf(text, index + part.index, part[0].length).map(({ top }) => Math.round(top))).size > 1) flaws.add(`“${part[0]}” is torn`);
      }
      for (const { left, right, top, bottom } of boxesOf(text, index, word.length)) words.push({ word, e, left, right, top: top + scrollY, bottom: bottom + scrollY });
    }
  }

  const menu = document.querySelector('header nav');
  const isAtTheFoot = menu && getComputedStyle(menu).position === 'fixed';
  const own = words.filter(({ e }) => !isAtTheFoot || !menu.contains(e));
  const drawings = 'svg.half, .wheel, .flower';
  for (const { word, e, left, right, top, bottom } of own) {
    const y = (part) => top + (bottom - top) * part - scrollY;
    if (y(0) < 0 || y(1) > innerHeight - (isAtTheFoot ? 110 : 0)) scrollTo({ top: top - innerHeight / 3, behavior: 'instant' });
    for (const x of [left + 2, (left + right) / 2, right - 2]) {
      const over = document.elementFromPoint(x, y(.5));
      if (!over || !(e.contains(over) || over.contains(e) || over.matches(drawings))) flaws.add(`“${word}” lies under ${over?.outerHTML.slice(0, 40)}`);
    }
    // What stands on a petal on purpose: the words of a button, and of the first page, which begin and end at the flower.
    if (e.closest('.petal, .tick, .both h1')) continue;
    const isPetal = (under) => (under.closest(drawings) && !under.matches(drawings)) || (under.matches('.petal, .tick, .long') && !under.contains(e));
    for (let x = left + 1; x < right; x += 5) {
      if ([.3, .5, .7].some((part) => document.elementsFromPoint(x, y(part)).some(isPetal))) {
        flaws.add(`“${word}” stands on a petal`);
        break;
      }
    }
  }
  for (const [i, one] of own.entries()) for (const other of own.slice(i + 1)) {
    const [across, down] = [Math.min(one.right, other.right) - Math.max(one.left, other.left), Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top)];
    if (across > 1.5 && down > Math.min(one.bottom - one.top, other.bottom - other.top) / 2) flaws.add(`“${one.word}” and “${other.word}” stand on each other`);
  }
  scrollTo({ top: 0, behavior: 'instant' });
  document.adoptedStyleSheets = [];
  return [...flaws];
});

/** Half of the width of most phones, for letters twice as large; phones, also on their side; a tablet, laptops and a large screen. */
const WINDOWS = [[180, 422], [195, 422], [320, 568], [390, 844], [667, 375], [844, 390], [820, 1180], [960, 476], [1024, 640], [1366, 599], [1920, 953], [2560, 1300]];

for (const [part, sizes] of [['a phone', WINDOWS.slice(0, 6)], ['a larger screen', WINDOWS.slice(6)]]) {
  test(`in every window of ${part}, each word is whole, on nothing else and beside the petals`, async () => {
    await site.account('his', PASSWORD);
    await Promise.all(['his', 'her'].map(async (who) => {
      const note = await open(await phone(who), '/today');
      await write(note, 'something to find under /notes');
      await saved(note);
    }));
    const flaws = [];
    await Promise.all(PAGES.map(async ([who, paths]) => {
      const page = await (await phone(who, STILL)).newPage();
      for (const path of paths) {
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        for (const [width, height] of sizes) {
          await page.setViewportSize({ width, height });
          for (const flaw of await flawsOf(page)) flaws.push(`${who} ${path} at ${width} × ${height}: ${flaw}`);
        }
      }
    }));
    assert.equal(flaws.join('\n'), '');
  });
}

test('whatever day it is, nothing on the first page touches anything else, also on a phone held sideways', async () => {
  for (const who of ['his', 'her']) await site.account(who, PASSWORD);
  const page = await (await phone(null, STILL)).newPage();
  for (const shown of [0, 1]) {
    await site.sql('UPDATE accounts SET flower_open = ?', shown);
    for (const moment of ['2026-12-25 08:00', '2026-12-31 08:00', '2027-01-02 08:00', '2027-06-29 08:00']) {
      await site.setNow(at(moment));
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      for (const [width, height] of [[320, 454], [360, 800], [568, 270], [667, 331], [800, 290], [844, 340], [932, 380], [1024, 500]]) {
        await page.setViewportSize({ width, height });
        assert.deepEqual(await flawsOf(page), [], `${moment} at ${width} × ${height}, flowers shown: ${shown}`);
      }
    }
  }
});

test('the largest titles are whole and beside the petals in windows of any width', async () => {
  await Promise.all(['his', 'her'].map(async (who) => {
    const page = await (await phone(who, STILL)).newPage();
    for (const path of ['/week/26', '/day/100', '/day/180', '/closing', '/cover', '/flower']) {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      for (let width = 300; width <= 2600; width += 50) {
        await page.setViewportSize({ width, height: Math.round(width < 700 ? width * 2 : width * .55) });
        assert.deepEqual(await flawsOf(page), [], `${who} ${path} at ${width} px`);
      }
    }
  }));
});

test('every petal, link and button can be tapped in its middle: nothing lies over it, not even something that can’t be seen', async () => {
  await site.account('his', PASSWORD);
  await Promise.all(PAGES.map(async ([who, paths]) => {
    const page = await (await phone(who, STILL)).newPage();
    for (const path of paths) {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      for (const [width, height] of WINDOWS.slice(2)) {
        await page.setViewportSize({ width, height });
        const [covered, count] = await page.evaluate(() => {
          const all = [...document.querySelectorAll('a[href], button, input, textarea')].filter((e) => !e.closest('.hide, .skip, header nav')
            && !e.disabled && e.type !== 'radio' && e.getClientRects().length > 0 && e.checkVisibility({ visibilityProperty: true }));
          const middle = (e) => {
            const boxes = (e.querySelector('text') ?? e).getClientRects();
            const { left, right, top, bottom } = boxes[Math.floor((boxes.length - 1) / 2)];
            return [(left + right) / 2, (top + bottom) / 2];
          };
          const covered = all.filter((e) => {
            const [, y] = middle(e);
            if (y < 2 || y > innerHeight - 110) scrollBy({ top: y - innerHeight / 3, behavior: 'instant' });
            const over = document.elementFromPoint(...middle(e));
            return !over || !(e.contains(over) || over.closest('label')?.contains(e));
          });
          scrollTo({ top: 0, behavior: 'instant' });
          return [covered.map((e) => e.outerHTML.slice(0, 70)), all.length];
        });
        assert.deepEqual(covered, [], `${who} ${path} at ${width} × ${height}`);
        assert.ok(count > 0, path);
      }
    }
  }));
});

test('where scroll bars take room, as on Windows, no page can be pushed sideways', async () => {
  if (ENGINE !== 'chromium') return; // the only one that can be started with such scroll bars
  await site.account('his', PASSWORD);
  let bars = 0;
  for (const [who, paths] of PAGES) {
    const page = await (await phone(who, { ...STILL, keepsPages: true, isMobile: false, hasTouch: false, viewport: { width: 700, height: 300 } })).newPage();
    for (const path of paths) {
      await page.goto(path);
      const [bar, pushed] = await page.evaluate(() => {
        scrollTo(200, 0);
        return [innerWidth - document.documentElement.clientWidth, scrollX];
      });
      assert.equal(pushed, 0, `${who} ${path} can be pushed ${pushed} px`);
      if (bar > 0) bars += 1;
    }
  }
  assert.ok(bars > 20, `only ${bars} pages have such a scroll bar`);
});

test('in Windows’ high contrast, what is chosen or coloured in still looks different', async () => {
  await site.account('his', PASSWORD);
  const context = await phone('her', { ...STILL, forcedColors: 'active', colorScheme: 'dark' });
  const look = (page, what, how = 'backgroundColor', part = null) => page.locator(what).first().evaluate((e, [how, part]) => getComputedStyle(e, part)[how], [how, part]);
  const today = await open(context, '/today');
  const before = [await look(today, '[data-mark=done]'), await look(today, '[data-mark=skin]')];
  await colour(today).click();
  await tick(today, 'skin').click();
  await isOn(colour(today));
  const then = [await look(today, '[data-mark=done]'), await look(today, '[data-mark=skin]')];
  for (const i of [0, 1]) assert.notEqual(then[i], before[i]);
  await becomes(async () => JSON.stringify(await marksOf('her')), '{"done":true,"skin":true,"move":false,"mind":false}');
  await write(today, 'coloured in');
  await saved(today);
  assert.notEqual(await look(today, 'header nav [aria-current]', 'outlineStyle'), await look(today, 'header nav a:not([aria-current])', 'outlineStyle'), 'where one is');

  const login = await open(await phone(null, { ...STILL, forcedColors: 'active', colorScheme: 'dark' }), '/login');
  await login.locator('.pick.her').click();
  assert.notEqual(await look(login, '.pick.her bdi', 'borderBottomColor'), await look(login, '.pick.his bdi', 'borderBottomColor'));

  const week = await open(context, '/week/2');
  assert.notEqual(await look(week, 'a.long[href="/day/10"]'), await look(week, 'a.long[href="/day/9"]'));
  const days = await open(context, '/flower');
  assert.notEqual(await look(days, 'a.cell[href="/day/10"]'), await look(days, 'a.cell[href="/day/9"]'));

  const settings = await open(context, '/settings');
  const flower = '[data-act=flower]';
  const off = await look(settings, flower, 'backgroundColor', '::before');
  await settings.locator(flower).click();
  await expect(settings.locator(flower)).toBeChecked();
  assert.notEqual(await look(settings, flower, 'backgroundColor', '::before'), off);

  const other = await open(context, '/day/9');
  await write(other, 'not coloured in');
  await saved(other);
  const notes = await open(context, '/notes/january');
  assert.notEqual(await look(notes, 'article.on', 'backgroundColor', '::before'), await look(notes, 'article:not(.on)', 'backgroundColor', '::before'));
  const book = await open(context, '/book/opening');
  const none = await look(book, 'td.ring', 'backgroundColor', '::before');
  for (const what of ['td.full', 'td.small', 'ul.points li']) assert.notEqual(await look(book, what, 'backgroundColor', '::before'), none, what);
});

test('every screen works with the keyboard and has no sideways scroll at 320 px', async () => {
  await site.account('his', PASSWORD);
  const note = await open(await phone('her'), '/today');
  await write(note, 'something to find under /notes');
  await saved(note);
  await Promise.all(PAGES.map(async ([who, paths]) => {
    const page = await (await phone(who, { ...STILL, viewport: { width: 320, height: 640 } })).newPage();
    for (const path of paths) {
      await page.goto(path);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 320, path);
      const small = await page.evaluate(() => [...document.querySelectorAll('input:not([type=radio], [type=checkbox], .hide), textarea')]
        .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).length);
      assert.equal(small, 0, `${path}: iPhones zoom in on text boxes with letters under 16 px`);
      const hardToTap = await page.evaluate(() => [...document.querySelectorAll('a, button, input:not(.hide), textarea')]
        // A link in the middle of a sentence is as high as the sentence. The flower's petals are as big as 180 of them can be.
        .filter((e) => e instanceof HTMLElement && e.type !== 'radio' && e.getClientRects().length && (!e.matches('a') || e.parentElement.textContent.trim() === e.textContent.trim()))
        .filter((e) => { const { width, height } = e.getBoundingClientRect(); return Math.min(width, height) < 24; })
        .map((e) => e.outerHTML.slice(0, 60)));
      assert.deepEqual(hardToTap, [], `${path}: under 24 px`);
      const count = await page.evaluate(() => {
        window.stops = [...document.querySelectorAll('a[href], button, input, textarea')]
          .filter((e) => !e.disabled && e.tabIndex >= 0 && e.getClientRects().length && e.checkVisibility({ visibilityProperty: true }))
          // Radio buttons are one stop: the arrow keys move between them.
          .filter((e, i, all) => e.type !== 'radio' || all.find((other) => other.name === e.name) === e);
        return window.stops.length;
      });
      for (let i = 0; i < count; i++) {
        await page.keyboard.press('Tab');
        const [at, ring] = await page.evaluate(() => {
          const on = document.activeElement;
          // The ring of a book to choose is around its name, and that of a petal is its own edge.
          const drawn = [on, document.querySelector(`label[for="${on.id}"] bdi`)].filter(Boolean).map((e) => getComputedStyle(e));
          const edge = on.querySelector('circle:not(.lens), use');
          return [window.stops.indexOf(on), drawn.some((s) => s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2)
            || Boolean(edge) && on.matches('.dot') && getComputedStyle(edge).stroke !== 'none'];
        });
        assert.equal(at, i, `${path}: Tab ${i + 1} goes to stop ${at + 1}`);
        assert.ok(ring, `${path}: stop ${i + 1} doesn’t show that it has the focus`);
        // Safari goes to a text box a moment later, and only as far as the line with the cursor.
        await expect.poll(() => page.evaluate(() => {
          const on = document.querySelector(`label[for="${document.activeElement.id}"].pick`) ?? document.activeElement;
          const [{ x, y, width, height }] = (on.querySelector('text') ?? on).getClientRects();
          const over = document.elementFromPoint(x + width / 2, y + Math.min(height / 2, 24));
          return on.contains(over) || document.activeElement.contains(over);
        }), `${path}: stop ${i + 1} is in sight`).toBe(true);
      }
    }
  }));
});

test('on a laptop the two big words of the first page touch the flower, and the login’s button is in view', async () => {
  await site.account('his', PASSWORD);
  const page = await open(await phone(null, { ...LAPTOP, ...STILL }), '/');
  const [flower, first, last, button] = await page.evaluate(() => ['.flower', 'h1 span:first-child', 'h1 span:last-child', '.button']
    .map((what) => document.querySelector(what).getBoundingClientRect()).map(({ left, right, bottom }) => ({ left, right, bottom })));
  for (const gap of [flower.left - first.right, last.left - flower.right]) assert.ok(gap <= 0 && gap > -20, `${gap} px`);
  assert.ok(button.bottom <= LAPTOP.viewport.height);
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Log in' })).toBeInViewport({ ratio: 1 });
  await page.context().addCookies([chosen('hh180-look', 'dark')]);
  await page.reload();
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('main')).color), 'rgb(241, 248, 234)', 'as light on green as by day');
});
