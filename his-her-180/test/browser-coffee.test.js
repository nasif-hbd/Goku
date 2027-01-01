// The third look, Coffee, in a real browser: its menu, the number that fills, the table that stays beside the words like
// the left page of an open book, and what high contrast makes of it. What windows of every size make of its pages is in
// browser-windows.test.js.

import assert from 'node:assert/strict';
import { answer, becomes, chosen, colour, expect, isOn, LAPTOP, marksOf, movingAfter, NOT_SAVED, NOT_SAVED_YET, open, PASSWORD, phone as anyPhone,
  saved, says, site, STILL, test, tick, turn, write } from './browser.js';
import { at } from './helpers.js';

const phone = (who, options) => anyPhone(who, { look: 'coffee', ...options });
const menuOf = (page) => page.getByRole('navigation', { name: 'Menu' });

// Around every page

test('all of the menu is in view: at the foot of a phone however far one reads, at the top of a wide window', async () => {
  for (const who of ['his', 'her']) {
    const page = await open(await phone(who, STILL), '/day/9');
    for (const [width, height] of [[320, 568], [390, 844], [430, 932], [667, 375], [820, 1180], [960, 476], [1024, 640], [1366, 599]]) {
      await page.setViewportSize({ width, height });
      for (const down of [0, 9999]) {
        const [bar, ...links] = await page.evaluate((down) => {
          scrollTo(0, down);
          const nav = document.querySelector('header nav');
          return [nav, ...nav.querySelectorAll('a')].filter((e) => e.getClientRects().length).map((e) => {
            const { left, right, top, bottom } = e.getBoundingClientRect();
            return { left, right, top, bottom, onTop: e.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)) };
          });
        }, down);
        const where = `${who} at ${width} × ${height}, ${down}`;
        assert.equal(links.length, width >= 1312 ? 8 : 6, `${where}: the week and the companion only where there is room`);
        assert.ok(width >= 960 ? bar.top >= 0 && bar.bottom < 100 : Math.abs(bar.bottom - height) < 1, `${where}: the menu is at ${bar.top} to ${bar.bottom}`);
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

test('a small label says that what was just tapped is saved, and goes; that something isn’t saved stays, on every page', async () => {
  for (const window of [{}, LAPTOP]) {
    await site.clear();
    const context = await phone('her', window);
    const page = await open(context, '/today');
    const label = page.locator('.saved');
    await expect(label).toBeHidden();
    await site.slow(500);
    await tick(page, 'move').click();
    await expect(label).toHaveText('Saving…');
    await expect(label).toBeInViewport({ ratio: 1 });
    await expect(label).toHaveText('All saved');
    await expect(label).toBeInViewport({ ratio: 1 });
    await expect(label).toBeHidden({ timeout: 6000 });
    await site.slow(0);

    await context.route('**/api/note', (route) => route.abort());
    await write(page, 'typed on the bus');
    await says(page, NOT_SAVED_YET);
    const other = await open(context, '/book');
    for (const one of [page, other]) {
      await expect(one.locator('.saved')).toHaveText('Not saved yet');
      await expect(one.locator('.saved')).toBeInViewport({ ratio: 1 });
      const [mark, bar] = await Promise.all([one.locator('.saved'), menuOf(one)].map((part) => part.boundingBox()));
      assert.ok(mark.y + mark.height <= bar.y + 1 || mark.x + mark.width <= bar.x + 1, 'it stands on the menu or before it');
    }
    await context.unrouteAll();
    await turn(page, 'visible');
    await saved(page);
    await expect(other.locator('.saved')).toHaveText('All saved');
  }
});

// The numbers

test('a tile has another colour once its day comes, once that is over, and once it is coloured in', async () => {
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
      const clip = await page.locator('.tiles a[href="/day/10"]').evaluate((dot) => {
        const { x, y, width, height } = dot.getBoundingClientRect();
        return { x: Math.floor(x), y: Math.floor(y), width: Math.ceil(width) + 1, height: Math.ceil(height) + 1 };
      });
      seen.push((await page.screenshot({ clip })).toString('base64'));
    }
    assert.equal(new Set(seen).size, 4, `${who}, ${dark ? 'dark' : 'light'}: still to come, today, over, coloured in`);
  }
});

test('one tap fills the number and the day’s tile and counts it, and a failed one takes all of it back', async () => {
  const context = await phone('his');
  const other = await open(context, '/day/3');
  await colour(other).click();
  await becomes(async () => (await marksOf('his', 3)).done, true);
  const page = await open(context, '/today');
  const count = page.locator('.count');
  const tile = page.locator('.all .here');
  const level = () => page.evaluate(() => {
    const [coffee, cup] = ['.level', '.cup'].map((what) => document.querySelector(what).getBoundingClientRect());
    return coffee.top <= cup.top && coffee.bottom >= cup.bottom ? 'full' : coffee.top >= cup.bottom ? 'empty' : 'between';
  });
  await expect(count).toHaveText('1 day coloured in');
  await expect(tile).not.toHaveClass(/\bon\b/);
  assert.equal(await level(), 'empty');
  await colour(page).click();
  await expect(tile).toHaveClass(/\bon\b/);
  await expect(count).toHaveText('2 days coloured in');
  await becomes(level, 'full');
  await becomes(async () => (await marksOf('his')).done, true);

  await context.setOffline(true);
  await colour(page).click();
  await expect(answer(page)).toHaveText(NOT_SAVED);
  await isOn(colour(page));
  await expect(tile).toHaveClass(/\bon\b/);
  await expect(count).toHaveText('2 days coloured in');
  await becomes(level, 'full');
  await context.setOffline(false);
});

test('the coffee rises in the number, and is there at once for a phone that asks for less motion', async () => {
  for (const [who, reducedMotion, moves] of [['her', 'no-preference', true], ['his', 'reduce', false]]) {
    const page = await open(await phone(who, { reducedMotion }), '/today');
    const moving = await movingAfter(page, colour(page));
    assert.equal(moving.includes('level'), moves, String(moving));
    await isOn(colour(page));
  }
});

test('in a week and beside a note, the number of a coloured day has the colour of its tile, and every other one is empty', async () => {
  const context = await phone('her');
  const page = await open(context, '/today');
  await colour(page).click();
  await becomes(async () => (await marksOf('her')).done, true);
  for (const path of ['/today', '/day/9']) {
    await page.goto(path);
    await write(page, 'slept well');
    await saved(page);
  }
  const fillOf = (what) => page.locator(`${what} .number g`).evaluate((g) => getComputedStyle(g).fill);
  await page.goto('/week/2');
  const [over, coloured, later] = [await fillOf('.seven [href="/day/9"]'), await fillOf('.seven [href="/day/10"]'), await fillOf('.seven [href="/day/11"]')];
  assert.match(coloured, /#day-10"?\)/);
  assert.match(over, /^rgb/);
  assert.match(later, /^rgb/);
  assert.notEqual(over, later);
  await page.goto('/notes');
  assert.match(await fillOf('article.on'), /#day-10"?\)/);
  assert.match(await fillOf('article:not(.on)'), /^rgb/);
});

// The open book

test('on a laptop the table stays while the words beside it are read, and in a low window all of it can still be seen', async () => {
  const page = await open(await phone('her', { ...LAPTOP, ...STILL }), '/today');
  const lookAt = (what) => page.locator(what).evaluate((e) => { const { left, right, top, bottom } = e.getBoundingClientRect(); return { left, right, top, bottom }; });
  const before = await lookAt('.pour');
  await page.mouse.move(1000, 300);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
  assert.deepEqual(await lookAt('.pour'), before);
  assert.ok(before.right <= 683 && (await lookAt('.words')).left >= 683, 'the table on the left half, the words on the right');

  // The number would be too small in a window as low as this one, so the table goes away with the page.
  await page.setViewportSize({ width: 1093, height: 480 });
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator('.pour .label').scrollIntoViewIfNeeded();
  await expect(page.locator('.pour .label')).toBeInViewport({ ratio: 1 });
});

test('what goes up under the bar at the top of a wide window can’t be seen or tapped there', async () => {
  const page = await open(await phone('her', { ...LAPTOP, ...STILL, viewport: { width: 1093, height: 480 } }), '/flower');
  const through = await page.evaluate(() => {
    const bar = document.querySelector('.top');
    const { height } = bar.getBoundingClientRect();
    const found = new Set();
    for (let y = 0; y < document.documentElement.scrollHeight - innerHeight; y += 60) {
      scrollTo({ top: y, behavior: 'instant' });
      for (let x = 10; x < innerWidth - 20; x += 20) for (const at of [10, height / 2, height - 5]) {
        const over = document.elementFromPoint(x, at);
        if (!bar.contains(over)) found.add(over.outerHTML.slice(0, 60));
      }
    }
    return [...found];
  });
  assert.deepEqual(through, []);
  const [colour, image] = await page.locator('.top').evaluate((bar) => {
    const { backgroundColor, backgroundImage } = getComputedStyle(bar);
    return [backgroundColor, backgroundImage];
  });
  assert.equal(colour, 'rgb(255, 255, 255)');
  assert.doesNotMatch(image, /transparent|, 0\)/);
});

test('the first page and the login have their button in view on a laptop, and the two numbers are equally large', async () => {
  await site.account('his', PASSWORD);
  const page = await open(await phone(null, { ...LAPTOP, ...STILL }), '/');
  await expect(page.getByRole('main').getByRole('link', { name: 'Log in' })).toBeInViewport({ ratio: 1 });
  const [his, her] = await page.evaluate(() => ['.his', '.her'].map((who) => document.querySelector(`.person${who} .tiles`).getBoundingClientRect())
    .map(({ left, right, top, width, height }) => ({ left, right: innerWidth - right, top, width, height })));
  assert.deepEqual([his.width, his.height, his.top], [her.width, her.height, her.top]);
  assert.ok(Math.abs(his.left - her.right) < 1, 'as far from their edge of the window');
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Log in' })).toBeInViewport({ ratio: 1 });
});

// High contrast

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

test('in Windows’ high contrast, what is chosen or coloured in still looks different', async () => {
  await site.account('his', PASSWORD);
  const context = await phone('her', { ...STILL, forcedColors: 'active', colorScheme: 'dark' });
  const look = (page, what, how = 'backgroundColor', part = null) => page.locator(what).first().evaluate((e, [how, part]) => getComputedStyle(e, part)[how], [how, part]);
  const today = await open(context, '/today');
  const before = [await look(today, '[data-mark=done] .label'), await look(today, '[data-mark=skin]'), await look(today, '.level', 'transform')];
  await colour(today).click();
  await tick(today, 'skin').click();
  await isOn(colour(today));
  const then = [await look(today, '[data-mark=done] .label'), await look(today, '[data-mark=skin]'), await look(today, '.level', 'transform')];
  for (const i of [0, 1, 2]) assert.notEqual(then[i], before[i], String(i));
  await becomes(async () => JSON.stringify(await marksOf('her')), '{"done":true,"skin":true,"move":false,"mind":false}');
  await write(today, 'coloured in');
  await saved(today);
  assert.notEqual(await look(today, 'header nav [aria-current]', 'outlineStyle'), await look(today, 'header nav a:not([aria-current])', 'outlineStyle'), 'where one is');

  const login = await open(await phone(null, { ...STILL, forcedColors: 'active', colorScheme: 'dark' }), '/login');
  await login.locator('.pick.her').click();
  assert.notEqual(await look(login, '.pick.her', 'color'), await look(login, '.pick.his', 'color'));

  // An empty number is white, and so can everything around it be.
  for (const drawn of ['.china path', '.all .tile.off']) assert.notEqual(await look(today, drawn, 'stroke'), 'none', drawn);

  const week = await open(context, '/week/2');
  assert.notEqual(await look(week, 'a[href="/day/11"] .number path', 'stroke'), 'none');
  assert.notEqual(await look(week, 'a[href="/day/10"] .number g', 'fill'), await look(week, 'a[href="/day/9"] .number g', 'fill'));
  const days = await open(context, '/flower');
  assert.notEqual(await look(days, 'a.cell[href="/day/10"]'), await look(days, 'a.cell[href="/day/9"]'));

  const settings = await open(context, '/settings');
  const flower = '[data-act=flower]';
  const off = await look(settings, flower, 'backgroundColor', '::before');
  await settings.locator(flower).click();
  await expect(settings.locator(flower)).toBeChecked();
  assert.notEqual(await look(settings, flower, 'backgroundColor', '::before'), off);

  const book = await open(context, '/book/opening');
  const none = await look(book, 'td.ring', 'backgroundColor', '::before');
  for (const what of ['td.full', 'td.small', 'ul.points li']) assert.notEqual(await look(book, what, 'backgroundColor', '::before'), none, what);
});
