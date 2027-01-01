// What stands around every page of Garden, in a real browser: the menu of small screens, and whether everything
// is saved. With LOOK=pine or LOOK=dahlia the same in the looks that share these pages.

import assert from 'node:assert/strict';
import { answer, becomes, box, colour, expect, FLAT, GARDEN, LAPTOP, marksOf, NOT_SAVED, NOT_SAVED_YET, open, phone as anyPhone, press, saved,
  says, site, test, tick, turn, write } from './browser.js';

const phone = (who, options) => anyPhone(who, { look: GARDEN, ...options });
const menuOf = (page) => page.getByRole('navigation', { name: 'Menu' });
const opener = (page) => page.locator('.to-menu');

// The menu

test('on a phone the menu comes in when it is asked for, and leads on', async () => {
  const page = await open(await phone('her'), '/today');
  await expect(menuOf(page)).toBeHidden();
  await expect(opener(page)).toHaveAttribute('aria-expanded', 'false');
  await opener(page).click();
  await expect(menuOf(page)).toBeInViewport({ ratio: 1 });
  await expect(menuOf(page).getByRole('link', { name: 'My day' })).toHaveAttribute('aria-current', 'page');
  await menuOf(page).getByRole('link', { name: 'My notes' }).click();
  await page.waitForURL('/notes');
  await expect(menuOf(page)).toBeHidden();
});

test('an open menu closes with its button, beside it and with Escape, and the keyboard stays inside', async () => {
  const page = await open(await phone('her'), '/day/9');
  const closing = {
    button: () => page.getByRole('link', { name: 'Close the menu' }).click(),
    beside: () => page.locator('.shade').click({ position: { x: 370, y: 500 } }),
    Escape: () => page.keyboard.press('Escape'),
  };
  for (const [way, close] of Object.entries(closing)) {
    await opener(page).click();
    await expect(page.getByRole('link', { name: 'Close the menu' }), way).toBeFocused();
    await expect(opener(page)).toHaveAttribute('aria-expanded', 'true');
    // Round and round: nothing behind the menu gets the focus.
    const links = await menuOf(page).getByRole('link').count();
    for (let i = 0; i < links + 2; i++) {
      await page.keyboard.press('Tab');
      assert.ok(await page.evaluate(() => document.activeElement === document.body || Boolean(document.activeElement.closest('.menu'))), way);
    }
    await close();
    await expect(menuOf(page), way).toBeHidden();
    await expect(opener(page), way).toBeFocused();
    await expect(opener(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(page).toHaveURL('/day/9');
    await colour(page).focus();
    await expect(colour(page), `${way}: the page can be used again`).toBeFocused();
  }
});

test('a page that is left with its menu open comes back with the menu closed', async () => {
  const page = await open(await phone('her', { keepsPages: true }), '/week/2');
  await opener(page).click();
  await menuOf(page).getByRole('link', { name: 'Settings' }).click();
  await page.waitForURL('/settings');
  await page.goBack();
  await expect(menuOf(page)).toBeHidden();
  await page.getByRole('link', { name: 'Week 3' }).click();
  await page.waitForURL('/week/3');
});

test('a window that gets wider shows the menu beside the page, and all of it can be used', async () => {
  const page = await open(await phone('his', { isMobile: false }), '/today');
  await opener(page).click();
  await page.setViewportSize(LAPTOP.viewport);
  await expect(menuOf(page)).toBeInViewport({ ratio: 1 });
  await expect(opener(page)).toBeHidden();
  await colour(page).click();
  await becomes(async () => (await marksOf('his')).done, true);
});

test('on a small laptop the menu is large enough to read and tap, and its end covers no entry that is open', async () => {
  const page = await open(await phone('his', LAPTOP), '/book');
  for (const path of ['/book', '/today', '/settings']) {
    await page.goto(path);
    const { high, letters, free, seen } = await page.evaluate(() => {
      const menu = document.querySelector('.menu');
      const here = menu.querySelector('[aria-current]');
      const end = menu.querySelector('ul:last-of-type');
      const box = here.getBoundingClientRect();
      return {
        high: Math.min(...[...menu.querySelectorAll('li a')].map((a) => a.getBoundingClientRect().height)),
        letters: parseFloat(getComputedStyle(here).fontSize),
        free: end.contains(here) || box.bottom <= end.getBoundingClientRect().top + 1,
        seen: box.top >= 0 && box.bottom <= innerHeight && end.getBoundingClientRect().bottom <= innerHeight + 1,
      };
    });
    assert.ok(high >= 44, `${path}: ${high}`);
    assert.ok(letters >= 16, path);
    assert.deepEqual([free, seen], [true, true], path);
  }
});

test('the menu comes in without a movement when the phone asks for less of it', async () => {
  for (const [reducedMotion, moves] of [['no-preference', true], ['reduce', false]]) {
    const page = await open(await phone('her', { reducedMotion }), '/today');
    await opener(page).click();
    assert.equal(await page.evaluate(() => document.querySelector('.menu').getAnimations().length > 0), moves);
    await expect(menuOf(page)).toBeInViewport({ ratio: 1 });
  }
});

test('without JavaScript the menu still opens and closes', async () => {
  const page = await open(await phone('her', { javaScriptEnabled: false }), '/day/9');
  await expect(menuOf(page)).toBeHidden();
  await opener(page).click();
  await expect(menuOf(page)).toBeInViewport({ ratio: 1 });
  await page.getByRole('link', { name: 'Close the menu' }).click();
  await expect(menuOf(page)).toBeHidden();
});

test('on a small laptop the menu stays where it is, and the page beside it scrolls alone', async () => {
  for (const who of ['his', 'her']) {
    const page = await open(await phone(who, LAPTOP), '/book/how');
    await expect(menuOf(page).getByRole('link', { name: 'Settings' })).toBeInViewport({ ratio: 1 });
    await menuOf(page).evaluate((menu) => { menu.scrollTop = 0; });
    await page.mouse.move(900, 400);
    await page.mouse.wheel(0, 300);
    await expect(menuOf(page).getByRole('link', { name: 'My day' })).toBeInViewport({ ratio: 1 });
  }
});

test('every entry of the menu can be reached in windows of any height, also with as many pages as a real book has', async () => {
  const page = await open(await phone('her', LAPTOP), '/today');
  const count = await menuOf(page).evaluate((menu) => {
    const list = menu.querySelectorAll('ul')[1];
    while (list.children.length < 9) list.prepend(list.firstElementChild.cloneNode(true));
    return menu.querySelectorAll('li').length;
  });
  assert.equal(count, 19);
  for (let height = 400; height <= 1200; height += 40) {
    await page.setViewportSize({ width: 1366, height });
    const hidden = await menuOf(page).evaluate((menu) => [...menu.querySelectorAll('li a')].filter((link) => {
      link.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      const { left, top, bottom } = link.getBoundingClientRect();
      return [top + 2, bottom - 2].some((y) => !link.contains(document.elementFromPoint(left + 60, y)));
    }).map((link) => link.textContent));
    assert.deepEqual(hidden, [], `in a window ${height} px high`);
  }
});

test('in a very low window the menu shows the entry of this page, also when its style or letters come late', async () => {
  const context = await phone('her', { ...LAPTOP, viewport: { width: 1000, height: 320 } });
  for (const late of [null, '**/*.css', '**/*.woff2']) {
    const page = await context.newPage();
    if (late) await page.route(late, async (route) => { await new Promise((done) => setTimeout(done, 700)); await route.continue(); });
    await page.goto('/settings');
    await expect(menuOf(page).getByRole('link', { name: 'Settings' }), late ?? 'at once').toBeInViewport({ ratio: 1 });
    await page.close();
  }
});

test('a dot at the very edge of the window opens its day with the first tap', async () => {
  const context = await phone('her', { reducedMotion: 'reduce', ...FLAT });
  for (const tool of ['mouse', 'touchscreen']) {
    for (const edge of ['upper', 'lower']) {
      const page = await open(context, '/flower');
      const spot = await page.locator('.flower').getByRole('link', { name: 'Day 9', exact: true }).evaluate((dot, edge) => {
        const { top, bottom } = dot.getBoundingClientRect();
        scrollBy({ top: edge === 'upper' ? top - document.querySelector('.bar').offsetHeight - 2 : bottom + 2 - innerHeight, behavior: 'instant' });
        const { x, y, width, height } = dot.getBoundingClientRect();
        return [x + width / 2, y + height / 2];
      }, edge);
      await (tool === 'mouse' ? page.mouse.click(...spot) : page.touchscreen.tap(...spot));
      await expect(page, `the ${edge} edge, ${tool}`).toHaveURL('/day/9');
    }
  }
});

// What is saved

test('one tap colours the day in everywhere on its page, and a failed one takes all of it back', async () => {
  for (const [path, more] of [['/today', '/day/3'], ['/day/8', '/day/9']]) {
    await site.clear();
    const context = await phone('his');
    const other = await open(context, more);
    await colour(other).click();
    await becomes(async () => (await marksOf('his', Number(more.slice(5)))).done, true);
    const page = await open(context, path);
    const places = page.locator('.here');
    const look = () => places.evaluateAll((all) => all.map((e) => [e.classList.contains('on'), /, coloured in$/.test(e.getAttribute('aria-label') ?? ', coloured in')]).join(' '));
    const count = page.locator('.stat', { hasText: 'Coloured in' }).locator('.big');
    await expect(places).toHaveCount(3); // in the flower, the week and the thirty days
    await expect(count).toHaveText('1 day');
    const before = await look();
    await colour(page).click();
    await becomes(look, 'true,true true,true true,true');
    await expect(count).toHaveText('2 days');
    await becomes(async () => (await marksOf('his', path === '/today' ? 10 : 8)).done, true);

    // The second tap doesn't get through.
    await context.setOffline(true);
    await colour(page).click();
    await expect(answer(page)).toHaveText(NOT_SAVED);
    await becomes(look, 'true,true true,true true,true');
    await expect(count).toHaveText('2 days');
    await context.setOffline(false);
    await colour(page).click();
    await becomes(look, before);
    await expect(count).toHaveText('1 day');
  }
});

test('several quick taps leave the count right, also where the browser has translated it', async () => {
  const page = await open(await phone('her'), '/today');
  const count = page.locator('.stat', { hasText: 'Coloured in' }).locator('.big');
  await count.evaluate((e) => { e.firstElementChild.innerHTML = '<font>০</font>'; });
  await site.slow(150);
  for (let i = 0; i < 5; i++) await colour(page).click();
  await expect(count).toHaveText('1 day');
  await becomes(async () => (await marksOf('her')).done, true);
  await expect(count).toHaveText('1 day');
});

test('the mark at the top says whether everything is saved', async () => {
  const context = await phone('her', LAPTOP);
  const page = await open(context, '/today');
  const mark = page.locator('.saved');
  await expect(mark).toHaveText('All saved');
  await expect(mark).toBeVisible();

  let go;
  const wait = new Promise((resolve) => { go = resolve; });
  await page.route('**/api/mark', async (route) => { await wait; await route.continue(); });
  await tick(page, 'move').click();
  await expect(mark).toHaveText('Saving…');
  go();
  await expect(mark).toHaveText('All saved');

  await box(page).pressSequentially('t');
  await expect(mark).toHaveText('Saving…');
  await saved(page);
  await expect(mark).toHaveText('All saved');

  await context.setOffline(true);
  await write(page, 'typed on the bus');
  await says(page, NOT_SAVED_YET);
  await expect(mark).toHaveText('Not saved yet');
  await context.setOffline(false);
  await saved(page);
  await expect(mark).toHaveText('All saved');

  await context.setOffline(true);
  await colour(page).click();
  await expect(mark).toHaveText('Not saved');
  await context.setOffline(false);
  await colour(page).click();
  await expect(mark).toHaveText('All saved');
});

test('a note that waits on this device is told on every page, also on a phone', async () => {
  const context = await phone('her');
  const page = await open(context, '/today');
  await expect(page.locator('.saved')).toBeHidden(); // there is no room, and nothing to say
  await context.route('**/api/note', (route) => route.abort());
  await write(page, 'typed on the bus');
  await says(page, NOT_SAVED_YET);
  await expect(page.locator('.saved')).toBeInViewport({ ratio: 1 });
  const other = await open(context, '/book');
  await expect(other.locator('.saved')).toHaveText('Not saved yet');
  await expect(other.locator('.saved')).toBeInViewport({ ratio: 1 });
  await context.unrouteAll();
  await turn(page, 'visible');
  await saved(page);
  await expect(other.locator('.saved')).toHaveText('All saved');
});

test('at the top of a phone, no word is cut off to make room for “Not saved yet”', async () => {
  const context = await phone('her', { viewport: { width: 360, height: 740 } });
  const page = await open(context, '/day/10');
  await context.route('**/api/note', (route) => route.abort());
  await write(page, 'typed on the bus');
  await expect(page.locator('.saved')).toHaveText('Not saved yet');
  const cut = await page.locator('.bar :not(svg, svg *)').evaluateAll((all) => all
    .filter((e) => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible')
    .map((e) => e.textContent));
  assert.deepEqual(cut, []);
});

test('logging out or saving a copy isn’t called saving', async () => {
  const context = await phone('her', LAPTOP);
  const page = await open(context, '/settings');
  await site.slow(300);
  await press(page, 'Log out everywhere else');
  await page.waitForTimeout(100);
  await expect(page.locator('.saved')).toHaveText('All saved');
  await says(page, 'Logged out everywhere else.');
});

test('a page opens at its top, also where its script is quicker than its style', async () => {
  const context = await phone('her', { viewport: { width: 1366, height: 768 }, isMobile: false, hasTouch: false });
  await context.route(/\.css$/, async (route) => {
    await new Promise((resolve) => { setTimeout(resolve, 400); });
    await route.continue();
  });
  for (const path of ['/flower', '/today', '/settings']) {
    const page = await open(context, path);
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => scrollY), 0, path);
  }
});
