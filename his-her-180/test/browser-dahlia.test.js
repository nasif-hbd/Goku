// The second look, Dahlia, in a real browser: its menu, the petal of a day, its colours and what high contrast makes of
// them. What windows of every size make of its pages is in browser-windows.test.js.

import assert from 'node:assert/strict';
import { answer, becomes, chosen, colour, expect, isOn, LAPTOP, marksOf, movingAfter, NOT_SAVED, NOT_SAVED_YET, open, PASSWORD,
  phone as anyPhone, saved, says, site, STILL, test, tick, turn, write } from './browser.js';
import { at } from './helpers.js';

const phone = (who, options) => anyPhone(who, { look: 'dahlia', ...options });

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
          return [nav, ...nav.querySelectorAll('a')].filter((e) => e.getClientRects().length).map((e) => {
            const { left, right, top, bottom } = e.getBoundingClientRect();
            const [x, y] = [(left + right) / 2, bottom - 14];
            return { left, right, top, bottom, onTop: e.contains(document.elementFromPoint(x, y)) };
          });
        }, down);
        const where = `${who} at ${width} × ${height}, ${down}`;
        assert.equal(links.length, width >= 1312 ? 8 : 6, `${where}: the week and the companion only where there is room`);
        assert.ok(isWide ? bar.bottom < 100 : Math.abs(bar.bottom - height) < 1, `${where}: the menu ends at ${bar.bottom}`);
        for (const [i, { left, right, bottom, onTop }] of links.entries()) {
          assert.ok(onTop && left >= 0 && right <= width && bottom <= height, `${where}: entry ${i + 1}`);
          assert.ok(!i || left >= links[i - 1].right - 1, `${where}: entries ${i} and ${i + 1} lie on top of each other`);
        }
      }
    }
  }
});

test('on a day that is still to come, the three things have as much room as the title above them', async () => {
  for (const who of ['his', 'her']) {
    const page = await open(await phone(who, STILL), '/day/180');
    for (const [width, height] of [[180, 422], [320, 568], [390, 844], [820, 1180], [844, 390], [1366, 599]]) {
      await page.setViewportSize({ width, height });
      const [title, ...things] = await page.evaluate(() => [...document.querySelectorAll('.things > h2, .thing > div')].map((e) => {
        const [{ left, right }, { paddingLeft, paddingRight }] = [e.getBoundingClientRect(), getComputedStyle(e)];
        return [left + parseFloat(paddingLeft), right - parseFloat(paddingRight)].map(Math.round);
      }));
      assert.deepEqual(things, [title, title, title], `${who} at ${width} × ${height}`);
      assert.ok(title[0] >= 14 && title[1] <= width - 14, `${who} at ${width} × ${height}: ${title}`);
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

test('a photo day has a ground of its own, by day and at night, and so has the phone’s bar', async () => {
  const [LIGHT, DARK] = ['rgb(231, 241, 223)', 'rgb(0, 56, 43)'];
  const colours = (page) => page.evaluate(() => [getComputedStyle(document.body).backgroundColor, document.querySelector('meta[name=theme-color]').content]);
  const context = await phone('her');
  const page = await open(context, '/day/30');
  assert.deepEqual(await colours(page), [LIGHT, '#ff8ab4']);
  assert.deepEqual(await colours(await open(context, '/day/9')), [LIGHT, '#004b3a']);
  await page.getByRole('banner').locator('summary').click();
  await page.locator('.look-panel').getByRole('button', { name: 'Dark' }).click();
  assert.deepEqual(await colours(page), [DARK, '#7a0f3d']);
  // From the start, before any script has run.
  const next = await context.newPage();
  await next.route('**/*.js', (route) => route.abort());
  await next.goto('/day/30');
  assert.deepEqual(await colours(next), [DARK, '#7a0f3d']);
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

// Every screen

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

test('in the calendar a paused day stands in line with the others, with a line through its date', async () => {
  const page = await open(await phone('her', STILL), '/flower');
  await site.sql("UPDATE courses SET start = 1, pauses = '[[5,7]]' WHERE who = 'her'");
  await page.reload();
  const [paused, other] = await page.evaluate(() => {
    const numberOf = (cell) => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      const { top, bottom } = range.getBoundingClientRect();
      return (top + bottom) / 2;
    };
    const cell = document.querySelector('.cell.paused');
    const next = [...document.querySelectorAll('.cell:not(.paused)')].find((e) => e.getBoundingClientRect().top === cell.getBoundingClientRect().top);
    return [numberOf(cell), numberOf(next)];
  });
  assert.ok(Math.abs(paused - other) < 1, `the date of a pause is ${paused - other} px lower`);
});

test('how many days in a row somebody has, and the most so far, is wholly in view and lies on no day of the flower', async () => {
  const runs = JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30]);
  await site.setNow(at('2027-01-30 20:00'));
  for (const who of ['his', 'her']) {
    const context = await phone(who, STILL);
    await site.sql('UPDATE accounts SET coloured = ? WHERE who = ?', runs, who);
    const page = await open(context, '/flower');
    for (const width of [195, 320, 390, 820, 1366]) {
      await page.setViewportSize({ width, height: 800 });
      const wrong = await page.evaluate(() => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector('.run'));
        const lines = [...range.getClientRects()];
        const dots = [...document.querySelectorAll('.half .dot text')].map((dot) => dot.getBoundingClientRect());
        return lines.filter((l) => l.left < 0 || l.right > document.documentElement.clientWidth
          || dots.some((d) => d.left < l.right && d.right > l.left && d.top < l.bottom && d.bottom > l.top)).length;
      });
      assert.equal(wrong, 0, `${who} at ${width} px`);
      if (width < 320) continue;
      const lines = await page.locator('.run > *').evaluateAll((halves) => halves.map((half) => Math.round(half.offsetHeight / parseFloat(getComputedStyle(half).lineHeight))));
      assert.deepEqual(lines, [1, 1], `${who} at ${width} px: neither half breaks in the middle`);
    }
  }
});
