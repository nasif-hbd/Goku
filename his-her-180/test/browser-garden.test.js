// Every screen of Garden in a real browser: how it moves, and what narrow windows, large letters, high
// contrast and the keyboard make of it. With LOOK=pine or LOOK=dahlia the same in the looks that share its pages.

import assert from 'node:assert/strict';
import { becomes, chosen, colour, ENGINE, expect, filled, FLAT, GARDEN, isOn, linesOf, marksOf, movingAfter, open, PASSWORD, phone as anyPhone, saved,
  SCREENS, site, STILL, test, write } from './browser.js';
import { at } from './helpers.js';

const phone = (who, options) => anyPhone(who, { look: GARDEN, ...options });

/** What the days of a flower are made of, and where two places on one are: in a petal, and beside all of them. */
const PETALS = GARDEN === 'dahlia' ? 'use.petal' : '.petals circle';
const [ON, OFF] = GARDEN === 'dahlia' ? [[0, -92], [-92, -92]] : [[73, 11], [143.5, 11]];

test('the colour spreads over the button and the flower’s dot opens, unless the phone asks for less motion', async () => {
  for (const [reducedMotion, moves] of [['no-preference', true], ['reduce', false]]) {
    const page = await open(await phone('her', { reducedMotion }), '/today');
    const moving = await movingAfter(page, colour(page));
    // The button's ground and the dot of the day
    assert.deepEqual(['::before', GARDEN === 'dahlia' ? 'petal here on' : 'dot here on'].map((what) => moving.includes(what)), [moves, moves], String(moving));
    await isOn(colour(page));
    await colour(page).click();
    await isOn(colour(page), false);
    await becomes(async () => (await marksOf('her')).done, false);
  }
});

test('a day that is coloured in gives the button another edge, in the colour it has then', async () => {
  const page = await open(await phone('her', { reducedMotion: 'reduce' }), '/today');
  const edge = () => colour(page).evaluate((button) => getComputedStyle(button).boxShadow);
  const before = await edge();
  await colour(page).click();
  await isOn(colour(page));
  await becomes(async () => (await edge()) !== before, true);
  await colour(page).click();
  await isOn(colour(page), false);
  await becomes(edge, before);
});

test('from page to page only what is different changes, unless the phone asks for less motion', async () => {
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
        // The menu and the bar stay where they are.
        const stay = await page.evaluate(() => ['.menu', '.bar'].map((what) => document.querySelector(what)).map((e) => e && getComputedStyle(e).viewTransitionName));
        assert.deepEqual(stay, who ? reducedMotion === 'reduce' ? ['none', 'none'] : ['menu', 'bar'] : [null, 'none'], path);
      }
    }
  }
});

test('with everything twice as large on a phone, words stay whole and nothing sticks out', async () => {
  await site.account('his', PASSWORD);
  await filled('her');
  for (const [who, paths] of SCREENS) {
    const page = await (await phone(who, { reducedMotion: 'reduce' })).newPage();
    // Half of 390 and of 360 px, the widths of most phones. The menu is a screen of its own.
    for (const width of [195, 180]) for (const path of who ? [...paths, 'menu'] : paths) {
      await page.setViewportSize({ width, height: 422 });
      if (path === 'menu') await page.getByRole('link', { name: 'Menu', exact: true }).click();
      else await page.goto(path);
      // What is folded away has words as well.
      await page.evaluate(() => { for (const one of document.querySelectorAll('main details')) one.open = true; });
      const [out, broken] = await page.evaluate(() => {
        const visible = (e) => e instanceof HTMLElement && !e.closest('.hide, canvas') && e.getClientRects().length > 0 && e.checkVisibility({ visibilityProperty: true });
        const texts = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) if (visible(walker.currentNode.parentElement)) texts.push(walker.currentNode);
        const isBroken = (text, from, length) => {
          const range = document.createRange();
          range.setStart(text, from);
          range.setEnd(text, from + length);
          return new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size > 1;
        };
        // Only what has no space in it for more than 13 letters may have to be broken. The longest word in a title has 13.
        const broken = (text) => [...text.data.matchAll(/(?<!\S)\S{1,13}(?!\S)/g)].flatMap((part) =>
          [...part[0].matchAll(/[\p{L}\p{N}]+/gu)].filter((word) => isBroken(text, part.index + word.index, word[0].length)).map(([word]) => word));
        return [
          [...document.querySelectorAll('body *')].filter((e) => visible(e) && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1))
            .map((e) => e.outerHTML.slice(0, 60)),
          texts.flatMap(broken),
        ];
      });
      assert.deepEqual(out, [], `${path} at ${width} px: sticks out`);
      assert.deepEqual(broken, [], `${path} at ${width} px: broken words`);
      // Drawings that go on beyond the screen are cut off by the part they belong to. Phones are lax about it at the body.
      const wide = await page.evaluate(() => [document.documentElement, document.body].map((e) => e.scrollWidth));
      assert.deepEqual(wide, [width, width], `${path} at ${width} px scrolls sideways`);
      const inTheBar = await page.evaluate(() => [...document.querySelector('.bar').children].filter((e) => e.getClientRects().length).map((e) => {
        const { left, right, top, bottom } = e.getBoundingClientRect();
        // Its words may go on beyond it. One that is only there to be heard takes no room.
        const texts = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
        const words = document.createRange();
        let last = right;
        while (texts.nextNode()) {
          const { parentElement } = texts.currentNode;
          if (!parentElement.checkVisibility() || getComputedStyle(parentElement).clipPath !== 'none') continue;
          words.selectNodeContents(texts.currentNode);
          last = Math.max(last, words.getBoundingClientRect().right);
        }
        return { left, right: last, top, bottom };
      }));
      // They stand beside each other, or in two rows.
      for (const [i, thing] of inTheBar.entries()) {
        const before = inTheBar[i - 1];
        assert.ok(!i || thing.left >= before.right || thing.top >= before.bottom, `${path} at ${width} px: things in the bar at the top lie on top of each other, ${JSON.stringify(inTheBar)}`);
      }
      const over = await page.evaluate(() => [...document.querySelectorAll('.nights th a')].filter((e) => {
        const words = document.createRange();
        words.selectNodeContents(e);
        return words.getBoundingClientRect().right > e.closest('tr').querySelector('td').getBoundingClientRect().left;
      }).map((e) => e.textContent));
      assert.deepEqual(over, [], `${path} at ${width} px: runs into the first night`);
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
          // All of Dahlia's petals together are as round as one.
          const seen = [...document.querySelectorAll('.petals circle, svg:has(use.petal)')].filter((e) => e.checkVisibility({ visibilityProperty: true }));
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
    const page = await (await phone(who, { ...STILL, ...FLAT, bypassCSP: true })).newPage();
    for (const width of [180, 240, 390]) {
      await page.setViewportSize({ width, height: 640 });
      for (const path of paths) {
        await page.goto(path);
        let seen = 0;
        for (const flower of await page.locator(`main svg:has(${PETALS})`).all()) {
          // In whole pixels: WebKit refuses some others.
          const [petal, between] = await flower.evaluate((svg, places) => {
            if (!svg.checkVisibility({ visibilityProperty: true })) return [];
            scrollBy(0, svg.getBoundingClientRect().top - 100);
            return places.map(([x, y]) => new DOMPoint(x, y).matrixTransform(svg.getScreenCTM())).map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y), width: 1, height: 1 }));
          }, [ON, OFF]);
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
  assert.notEqual(await look(week, 'a[href="/day/10"] .date', 'backgroundColor'), await look(week, 'a[href="/day/9"] .date', 'backgroundColor'));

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
  assert.notEqual(await ground(notes, 'article.on .date'), await ground(notes, 'article:not(.on) .date'), 'the date of a coloured day');
  const outline = (what) => look(notes, what, 'outlineStyle');
  assert.deepEqual([await outline('.tabs [aria-current]'), await outline('.tabs a:not([aria-current])')], ['solid', 'none'], 'the chosen month');
  const none = await ground(book, 'td.ring', '::before');
  for (const what of ['td.full', 'td.small', 'ul.points li']) assert.notEqual(await ground(book, what, '::before'), none, what);

  // The flowers are drawings and keep their colours.
  const fill = (what) => today.locator(`.mini ${GARDEN === 'dahlia' ? '.petal' : '.dot'}${what}`).first().evaluate((e) => getComputedStyle(e).fill);
  assert.notEqual(await fill('.on'), await fill(':not(.on, .here)'));
});

test('no window cuts a flower off, neither a tall, narrow one nor a tablet’s', async () => {
  await site.account('his', PASSWORD);
  const page = await (await phone('her', { reducedMotion: 'reduce' })).newPage();
  for (const size of [{ width: 320, height: 1400 }, { width: 500, height: 2000 }, { width: 701, height: 1180 }, { width: 820, height: 1180 }]) {
    await page.setViewportSize(size);
    for (const path of ['/', '/login', '/cover', '/today', '/flower', '/closing']) {
      await page.goto(path);
      const petals = await page.evaluate((what) => [...document.querySelectorAll(what)].filter((e) => e.getClientRects().length > 0).map((e) => {
        let cutter = e.closest('svg').parentElement;
        while (cutter !== document.documentElement && getComputedStyle(cutter).overflowX === 'visible') cutter = cutter.parentElement;
        const [petal, room] = [e, cutter].map((it) => it.getBoundingClientRect());
        return [petal.left - room.left, room.right - petal.right].map(Math.round);
      }), PETALS);
      assert.ok(petals.length > 0, path);
      for (const [left, right] of petals) assert.ok(left >= 0 && right >= 0, `${path} at ${size.width} px: a petal has ${left} px of room on the left and ${right} px on the right`);
    }
  }
});

test('on a laptop the flowers beside the login stay in view, however long the page is', async () => {
  await site.account('his', PASSWORD);
  const page = await (await phone(null, { isMobile: false, hasTouch: false, reducedMotion: 'reduce' })).newPage();
  for (const [width, height] of [[1366, 599], [1024, 640], [820, 620]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/login');
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight), `${width} × ${height}: the page is longer than the window`);
    for (const end of [0, 9999]) {
      await page.evaluate((end) => scrollTo(0, end), end);
      const [words, petals] = await page.evaluate((petals) => ['.story p', `.garden ${petals}`].map((what) => [...document.querySelectorAll(what)].map((e) => e.getBoundingClientRect()))
        .map((boxes) => [Math.min(...boxes.map((box) => box.top)), Math.max(...boxes.map((box) => box.bottom))]), PETALS);
      assert.ok(petals[1] < height, `${width} × ${height}: the petals end at ${petals[1]}`);
      assert.ok(petals[0] > words[1], `${width} × ${height}: the petals begin at ${petals[0]}, the words end at ${words[1]}`);
    }
  }
});

test('no word beside the login lies on the sun, or on the moon, where a pale one could not be read', async () => {
  if (GARDEN !== 'garden') return; // Only its landscape has a sun and a moon.
  await site.account('his', PASSWORD);
  const page = await open(await phone(null, { isMobile: false, hasTouch: false, reducedMotion: 'reduce' }), '/login');
  for (const width of [701, 820, 1024, 1121, 1366]) for (const height of [390, 561, 640, 703, 768, 1180]) {
    await page.setViewportSize({ width, height });
    assert.ok(!await page.evaluate(() => {
      const { x, y, width } = document.querySelector('.sun').getBoundingClientRect();
      const between = (from, value, to) => Math.max(from, Math.min(value, to));
      return width && [...document.querySelectorAll('.story p')].flatMap((p) => {
        const words = document.createRange();
        words.selectNodeContents(p);
        return [...words.getClientRects()];
      }).some(({ left, right, top, bottom }) => {
        const [middle, centre] = [x + width / 2, y + width / 2];
        return Math.hypot(between(left, middle, right) - middle, between(top, centre, bottom) - centre) < width / 2;
      });
    }), `${width} × ${height}`);
  }
});

test('on the first page no card has empty room above and below its flower', async () => {
  const page = await (await phone(null, { reducedMotion: 'reduce' })).newPage();
  await page.goto('/');
  for (const [width, height] of [[390, 844], [820, 1180], [1024, 768], [1180, 820], [1366, 599], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    for (const [wide, high, room] of await page.evaluate(() => [...document.querySelectorAll('.flowers .flower')].map((e) => {
      const { width, height } = e.getBoundingClientRect();
      return [width, height, e.closest('.card').clientWidth];
    }))) {
      assert.ok(Math.abs(high / wide - (GARDEN === 'dahlia' ? 1 : 522 / 287)) < .02, `${width} × ${height}: a flower of ${wide} × ${high} px`);
      assert.ok(wide <= room, `${width} × ${height}: it fits into its card`);
    }
  }
});

test('where scroll bars take room, as on Windows, no page can be pushed sideways', async () => {
  if (ENGINE !== 'chromium') return; // the only one that can be started with such scroll bars
  await site.account('his', PASSWORD);
  let bars = 0;
  for (const [who, paths] of SCREENS) {
    const page = await (await phone(who, { keepsPages: true, isMobile: false, hasTouch: false, reducedMotion: 'reduce', viewport: { width: 700, height: 300 } })).newPage();
    for (const path of paths) {
      await page.goto(path);
      const [bar, pushed] = await page.evaluate(() => {
        scrollTo(200, 0);
        return [innerWidth - document.documentElement.clientWidth, scrollX];
      });
      assert.equal(pushed, 0, `${path} can be pushed ${pushed} px`);
      if (bar > 0) bars += 1;
    }
  }
  assert.ok(bars > 10, `only ${bars} pages have such a scroll bar`);

  // A phone has no such scroll bars and gets no clip: Safari 15.4's engine would let go of the bar at the top.
  const page = await open(await phone('her'), '/today');
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).overflow), 'visible');
});

test('on a computer the scroll bar has the colours of the page', async () => {
  const context = await phone('his', { isMobile: false, hasTouch: false });
  for (const look of ['light', 'dark']) {
    await context.addCookies([chosen('hh180-look', look)]);
    const [bar, ground] = await (await open(context, '/today')).evaluate(() => [getComputedStyle(document.documentElement).scrollbarColor, getComputedStyle(document.body).backgroundColor]);
    assert.ok(bar.endsWith(` ${ground}`) && !bar.startsWith(ground), `${look}: ${bar} on ${ground}`);
  }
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
        const dots = [...document.querySelectorAll('.flower .dot')].map((dot) => dot.getBoundingClientRect());
        return lines.filter((l) => l.left < 0 || l.right > document.documentElement.clientWidth
          || dots.some((d) => d.left < l.right && d.right > l.left && d.top < l.bottom && d.bottom > l.top)).length;
      });
      assert.equal(wrong, 0, `${who} at ${width} px`);
    }
  }
});

test('every screen works with the keyboard and has no sideways scroll at 320 px', async () => {
  await site.account('his', PASSWORD);
  const narrow = { viewport: { width: 320, height: 640 }, reducedMotion: 'reduce' };
  const note = await open(await phone('her'), '/today');
  await write(note, 'something to find under /notes');
  await saved(note);
  for (const [who, paths] of SCREENS) {
    const page = await (await phone(who, narrow)).newPage();
    for (const path of paths) {
      await page.goto(path);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(width <= 320, `${path} is ${width} px wide`);
      const small = await page.evaluate(() => [...document.querySelectorAll('input:not([type=radio], [type=checkbox], .hide), select, textarea')]
        .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).length);
      assert.equal(small, 0, `${path}: iPhones zoom in on text boxes with letters under 16 px`);
      const hardToTap = await page.evaluate(() => [...document.querySelectorAll('a, button, input:not(.hide), select, textarea, summary')]
        // A link in the middle of a sentence is as high as the sentence. The flower's dots are as big as 180 of them can be.
        .filter((e) => e instanceof HTMLElement && e.getClientRects().length && e.checkVisibility() && (!e.matches('a') || e.parentElement.textContent.trim() === e.textContent.trim()))
        .filter((e) => { const { width, height } = e.getBoundingClientRect(); return Math.min(width, height) < 24; })
        .map((e) => e.outerHTML.slice(0, 60)));
      assert.deepEqual(hardToTap, [], `${path}: under 24 px`);
      const count = await page.evaluate(() => {
        window.stops = [...document.querySelectorAll('a[href], button, input, select, textarea, summary')]
          .filter((e) => !e.disabled && e.tabIndex >= 0 && e.getClientRects().length && e.checkVisibility({ visibilityProperty: true }))
          // Radio buttons are one stop: the arrow keys move between them.
          .filter((e, i, all) => e.type !== 'radio' || all.find((other) => other.name === e.name) === e);
        return window.stops.length;
      });
      for (let i = 0; i < count; i++) {
        // A box for a date has several stops of its own: day, month, year and the calendar.
        do await page.keyboard.press('Tab');
        while (await page.evaluate((before) => document.activeElement.type === 'date' && window.stops.indexOf(document.activeElement) === before, i - 1));
        const [at, ring] = await page.evaluate(() => {
          const on = document.activeElement;
          const drawn = [on, on.nextElementSibling, on.querySelector('circle')].filter(Boolean).map((e) => getComputedStyle(e));
          return [window.stops.indexOf(on), drawn.some((s) => (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || parseFloat(s.strokeWidth) >= 4)];
        });
        assert.equal(at, i, `${path}: Tab ${i + 1} goes to stop ${at + 1}`);
        assert.ok(ring, `${path}: stop ${i + 1} doesn’t show that it has the focus`);
        // Safari goes to a text box a moment later, and only as far as the line with the cursor.
        await expect.poll(() => page.evaluate(() => {
          const on = document.activeElement;
          const [{ x, y, width, height }] = on.getClientRects();
          const over = document.elementFromPoint(x + width / 2, y + Math.min(height / 2, 24));
          // The flower of a book to choose lies over its button and belongs to it, and a solid flower lies over its drawing.
          return on.contains(over) || Boolean(over?.closest('label')?.contains(on)) || Boolean(over?.closest('.is-solid')?.contains(on));
        }), `${path}: stop ${i + 1} is not behind the bar at the foot`).toBe(true);
      }
    }
  }
});

test('a page that is printed from the dark has the dark letters of the light', async () => {
  const on = async (dark) => {
    const context = await phone('his', STILL);
    await context.addCookies([chosen('hh180-look', dark ? 'dark' : 'light')]);
    const page = await open(context, '/day/9');
    await page.emulateMedia({ media: 'print' });
    return page.evaluate(() => ['h1', 'h2', '.hero p', '.step h3', 'em', '.card a', '.chips li', '.petals circle, .petal'].map((what) => {
      const { color, fill, textShadow } = getComputedStyle(document.querySelector(what));
      return [what, color, fill, textShadow];
    }));
  };
  const [light, dark] = [await on(false), await on(true)];
  assert.deepEqual(dark, light);
});
