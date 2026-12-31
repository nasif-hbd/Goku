// What only Pine does, in a real browser: how it moves, and what narrow windows, high contrast and wide screens make of
// its flowers. (What its words and buttons do in windows of every size is in browser-windows.test.js.)

import assert from 'node:assert/strict';
import { becomes, chosen, colour, ENGINE, expect, linesOf, marksOf, open, PASSWORD, phone as anyPhone, saved, SCREENS, site, test, write } from './browser.js';

const phone = (who, options) => anyPhone(who, { look: 'pine', ...options });

test('on the open page the flowers grow and their days light up, unless the phone asks for less motion', async () => {
  await site.account('his', PASSWORD);
  await site.sql("UPDATE accounts SET flower_open = 1, coloured = '[1,2,5]' WHERE who = 'his'");
  const moving = (page) => page.evaluate(() => document.getAnimations().filter((a) => a instanceof CSSAnimation).length);
  const page = await open(await phone(), '/');
  assert.ok(await moving(page) > 0);
  await expect.poll(() => moving(page)).toBe(0);
  assert.equal(await moving(await open(await phone(null, { reducedMotion: 'reduce' }), '/')), 0);
});

test('from page to page the flower goes along, unless the phone asks for less motion', async () => {
  if (ENGINE === 'firefox') return; // It has no such movement yet, so the next page simply appears.
  await site.account('his', PASSWORD);
  for (const [who, paths] of SCREENS) {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      const context = await phone(who, { reducedMotion });
      await context.addInitScript(() => addEventListener('pagereveal', ({ viewTransition }) => {
        globalThis.moved = viewTransition ? viewTransition.ready.then(() => 'moves', String) : 'appears';
      }));
      const page = await open(context, paths.at(-1));
      for (const path of paths) {
        await Promise.all([page.waitForURL(site.url + path), page.evaluate((path) => location.assign(path), path)]);
        await expect.poll(() => page.evaluate(() => globalThis.moved)).toBe(reducedMotion === 'reduce' ? 'appears' : 'moves');
        // Two flowers with the same name would stop all of the movement.
        const names = await page.evaluate(() => [...document.querySelectorAll('svg')].map((e) => getComputedStyle(e).viewTransitionName).filter((name) => /-flower$/.test(name)));
        assert.equal(new Set(names).size, names.length, path);
        assert.equal(names.length > 0, reducedMotion !== 'reduce', path);
      }
    }
  }
});

test('a title moves a word with a hyphen to the next line rather than break it', async () => {
  const page = await open(await phone('her'), '/day/100');
  for (const [path, word] of [['/day/100', 'half-mile'], ['/closing', 'half-year']]) {
    await page.goto(path);
    for (let width = 320; width <= 430; width += 10) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(await linesOf(page, word), 1, `${path} at ${width} px`);
    }
  }
});

test('a flower never touches the words or the button beside it', async () => {
  await site.account('his', PASSWORD);
  const sizes = [[306, 660], [312, 675], [316, 740], [320, 568], [320, 780], [344, 740], [360, 640], [360, 780], [375, 812], [384, 900], [430, 932]];
  // Day 55 has one of the longest dates.
  const own = ['/cover', '/day/55', '/week/2', '/book/how', '/notes', '/settings'];
  for (const [who, paths] of [[null, ['/', '/login', '/start']], ['his', own], ['her', own]]) {
    const page = await (await phone(who)).newPage();
    for (const path of paths) {
      await page.goto(path);
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        const touched = await page.evaluate(() => {
          const boxes = [...document.querySelectorAll('main .button')].map((e) => [e.textContent, e.getBoundingClientRect(), e.offsetHeight / 2]);
          for (const e of document.querySelectorAll('h1, h1 em, .title, .label, .lead, .under, .along b, .along .more')) {
            const words = document.createRange();
            for (const part of e.childNodes) {
              if (part.nodeType !== Node.TEXT_NODE) continue;
              words.selectNodeContents(part);
              for (const { x, y, width, height } of words.getClientRects()) boxes.push([part.data, new DOMRect(x, y + height * .2, width, height * .6), 0]);
            }
          }
          const between = (at, from, to) => Math.max(from, Math.min(to, at));
          const seen = [...document.querySelectorAll('.petals circle')].filter((e) => e.checkVisibility({ visibilityProperty: true }));
          return seen.map((e) => e.getBoundingClientRect()).flatMap((petal) => {
            const [x, y] = [petal.x + petal.width / 2, petal.y + petal.height / 2];
            return boxes.filter(([, box, round]) => {
              const [dx, dy] = [x - between(x, box.left + round, box.right - round), y - between(y, box.top + round, box.bottom - round)];
              return Math.hypot(dx, dy) - round - petal.width / 2 < 4;
            }).map(([text]) => text);
          });
        });
        assert.deepEqual(touched, [], `${who} ${path} at ${width} × ${height}`);
      }
    }
  }
});

test('every flower shows its petals, also in a window narrower than any phone', async () => {
  await site.account('his', PASSWORD);
  for (const [who, paths] of [[null, ['/', '/login']], ['her', ['/cover', '/today', '/week/2', '/flower', '/closing']]]) {
    // In WebKit, Playwright puts a style of its own into the page for a picture, which the site would refuse.
    const page = await (await phone(who, { reducedMotion: 'reduce', bypassCSP: true })).newPage();
    for (const width of [180, 240, 390]) {
      await page.setViewportSize({ width, height: 640 });
      for (const path of paths) {
        await page.goto(path);
        let seen = 0;
        for (const flower of await page.locator('main svg:has(.petals)').all()) {
          // A place in the first petal, and one between two petals, in whole pixels: WebKit refuses some others.
          const [petal, between] = await flower.evaluate((svg) => {
            if (!svg.checkVisibility({ visibilityProperty: true })) return [];
            scrollBy(0, svg.getBoundingClientRect().top - 100);
            return [[73, 11], [143.5, 11]].map(([x, y]) => new DOMPoint(x, y).matrixTransform(svg.getScreenCTM())).map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y), width: 1, height: 1 }));
          });
          if (!petal) continue;
          seen += 1;
          const [one, other] = [await page.screenshot({ clip: petal }), await page.screenshot({ clip: between })];
          assert.ok(!one.equals(other), `${path} at ${width} px: flower ${seen} has no petals`);
        }
        assert.ok(seen > 0 || width < 390, `${path} at ${width} px has a flower`);
      }
    }
  }
});

test('in Windows’ high contrast, what is chosen or coloured in still looks different', async () => {
  await site.account('his', PASSWORD);
  const contrast = { forcedColors: 'active', colorScheme: 'dark', reducedMotion: 'reduce' };
  const her = await phone('her', contrast);
  const today = await open(her, '/today');
  await colour(today).click();
  await becomes(async () => (await marksOf('her')).done, true);
  const look = (page, what, how) => page.locator(what).evaluate((e, how) => getComputedStyle(e)[how], how);

  const login = await open(await phone(null, contrast), '/login');
  await login.locator('.pick.her').click();
  assert.notEqual(await look(login, 'input[value=her] + span', 'backgroundColor'), await look(login, 'input[value=his] + span', 'backgroundColor'));

  const week = await open(her, '/week/2');
  assert.notEqual(await look(week, 'a[href="/day/10"]', 'backgroundColor'), await look(week, 'a[href="/day/9"]', 'backgroundColor'));

  const settings = await open(her, '/settings');
  const off = await look(settings, '[data-act=flower]', 'backgroundColor');
  await settings.locator('[data-act=flower]').click();
  await expect(settings.locator('[data-act=flower]')).toHaveAttribute('aria-checked', 'true');
  assert.notEqual(await look(settings, '[data-act=flower]', 'backgroundColor'), off);

  // Colours that say something beside words are taken away unless they are asked for.
  await write(today, 'coloured in');
  await saved(today);
  const other = await open(her, '/day/9');
  await write(other, 'not coloured in');
  await saved(other);
  const book = await open(her, '/book/opening');
  await book.locator('[data-cell]').first().fill('in a table');
  await saved(book);
  const ground = (page, what, part) => page.locator(what).first().evaluate((e, part) => getComputedStyle(e, part).backgroundColor, part);
  const notes = await open(her, '/notes/january');
  assert.notEqual(await ground(notes, 'article.on', '::after'), await ground(notes, 'article:not(.on)', '::after'), 'the dot of a coloured day');
  assert.notEqual(await ground(notes, '.parts [aria-current]'), await ground(notes, '.parts a:not([aria-current])'), 'the chosen month');
  const none = await ground(book, 'td.ring', '::before');
  for (const what of ['td.full', 'td.small', 'ul.points li']) assert.notEqual(await ground(book, what, '::before'), none, what);

  // The flowers are drawings and keep their colours: light dots on dark petals.
  assert.equal(await look(today, '.mini .dot.on', 'fill'), 'rgb(247, 169, 194)');
});

test('no window cuts a flower off, neither a tall, narrow one nor a tablet’s', async () => {
  await site.account('his', PASSWORD);
  const page = await (await phone('her', { reducedMotion: 'reduce' })).newPage();
  for (const size of [{ width: 320, height: 1400 }, { width: 500, height: 2000 }, { width: 701, height: 1180 }, { width: 820, height: 1180 }]) {
    await page.setViewportSize(size);
    for (const path of ['/', '/login', '/cover', '/today', '/flower', '/closing']) {
      await page.goto(path);
      const petals = await page.evaluate(() => [...document.querySelectorAll('.petals circle')].filter((e) => e.getClientRects().length > 0).map((e) => {
        let cutter = e.closest('svg').parentElement;
        while (cutter !== document.documentElement && getComputedStyle(cutter).overflowX === 'visible') cutter = cutter.parentElement;
        const [petal, room] = [e, cutter].map((it) => it.getBoundingClientRect());
        return [petal.left - room.left, room.right - petal.right].map(Math.round);
      }));
      assert.ok(petals.length > 0, path);
      for (const [left, right] of petals) assert.ok(left >= 0 && right >= 0, `${path} at ${size.width} px: a petal has ${left} px of room on the left and ${right} px on the right`);
    }
  }
});

test('on a computer the scroll bar has the colours of the page', async () => {
  const context = await phone('his', { isMobile: false, hasTouch: false });
  const bar = async (path) => (await open(context, path)).evaluate(() => getComputedStyle(document.documentElement).scrollbarColor);
  assert.equal(await bar('/today'), 'rgb(116, 141, 130) rgb(238, 242, 238)');
  assert.equal(await bar('/flower'), 'rgb(107, 138, 125) rgb(15, 48, 40)');
  await context.addCookies([chosen('hh180-look', 'dark')]);
  assert.equal(await bar('/today'), 'rgb(107, 138, 125) rgb(15, 48, 40)');
});
