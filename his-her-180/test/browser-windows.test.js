// Every page of every look, in windows of every size, in a real browser: whether each word is whole and free, whether
// everything can be tapped, and whether it works with the keyboard.

import assert from 'node:assert/strict';
import { ENGINE, expect, filled, open, PASSWORD, phone as anyPhone, saved, SCREENS, site, STILL, test, write } from './browser.js';
import { at } from './helpers.js';

/** Every kind of page, and in both books, because each look draws his in another way than hers. */
const PAGES = [SCREENS[0], ['his', SCREENS[1][1]], SCREENS[1]];

/** Half of the width of most phones, for letters twice as large; phones, also on their side; a tablet, laptops and a large screen. */
const WINDOWS = [[180, 422], [195, 422], [320, 568], [390, 844], [640, 330], [667, 375], [844, 390], [820, 1180], [960, 476], [1024, 640], [1366, 599], [1920, 953], [2560, 1300]];

/** Goes through the words of a page as they stand in the window, and tells what is wrong with them. */
const flawsOf = (page) => page.evaluate(() => {
  // Titles let taps through to the drawing below them. Here everything has to answer, so that it can be seen what covers what.
  const all = new CSSStyleSheet();
  all.replaceSync('* { pointer-events: auto !important; }');
  document.adoptedStyleSheets = [all];

  const flaws = new Set();
  const wide = document.documentElement.clientWidth;
  // A word that only a screen reader says takes up one pixel.
  const isShown = (e) => !e.closest('.hide, .skip') && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 1.5 && e.checkVisibility({ visibilityProperty: true });
  // What sticks to the window, but isn't all in sight before the page has moved, stays in its place here.
  for (const e of document.querySelectorAll('main *')) {
    if (getComputedStyle(e).position === 'sticky' && e.getBoundingClientRect().bottom > innerHeight) e.style.position = 'static';
  }
  for (const e of document.querySelectorAll('body *')) {
    if (!(e instanceof HTMLElement) || !isShown(e) || e.matches('canvas')) continue;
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
    if (getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth) continue; // it's cut short on purpose
    for (const { 0: word, index } of text.data.matchAll(/\S+/g)) {
      // Only what has no space in it for more than 13 letters may have to be broken.
      if (word.length <= 13) for (const part of word.matchAll(/[\p{L}\p{N}]+/gu)) {
        if (new Set(boxesOf(text, index + part.index, part[0].length).map(({ top }) => Math.round(top))).size > 1) flaws.add(`“${part[0]}” is torn`);
      }
      for (const { left, right, top, bottom } of boxesOf(text, index, word.length)) {
        if (left < 3 || right > wide - 3) flaws.add(`“${word}” touches the edge of the window`);
        words.push({ word, e, left, right, top: top + scrollY, bottom: bottom + scrollY });
      }
    }
  }

  // The small picture at the top belongs to its word.
  const picture = document.querySelector('.look-switch svg');
  const { left, right, top, bottom } = picture.getBoundingClientRect();
  words.push({ word: 'the picture beside Look', e: picture.parentElement, left, right, top: top + scrollY, bottom: bottom + scrollY });

  const menu = document.querySelector('header nav, .foot');
  const isAtTheFoot = menu && /fixed|sticky/.test(getComputedStyle(menu).position);
  /** Whether it stands still while the page moves. */
  const stays = (e) => e !== document.body && (/fixed|sticky/.test(getComputedStyle(e).position) || stays(e.parentElement));
  for (const one of words) one.isStill = stays(one.e);
  // What stands still is looked at first, before the page has moved. The menu at the side can be scrolled by itself, up to its end.
  const end = document.querySelector('.menu ul:last-of-type');
  const low = (e) => (end && !end.contains(e) ? Math.min(innerHeight, end.getBoundingClientRect().top) : innerHeight);
  // Coffee's menu is a list beside the page, which can be scrolled too.
  const list = !isAtTheFoot && document.querySelector('.inside .top nav')?.getBoundingClientRect();
  const isAway = ({ e, top, bottom }) => list && menu.contains(e) && (top - scrollY < list.top || bottom - scrollY > list.bottom);
  const own = words.filter((one) => !isAway(one)).filter(({ e, top, bottom }) => !(isAtTheFoot && menu.contains(e)) && !(e.closest('.menu') && (top < scrollY || bottom - scrollY > low(e) - 4))).sort((one, other) => other.isStill - one.isStill);
  const header = document.querySelector('.top, .bar');
  const head = header && /fixed|sticky/.test(getComputedStyle(header).position) && header.offsetWidth > innerWidth / 2 ? header.offsetHeight : 0;
  const drawings = '.flower, .mini, .plant, .tiles, .number, .cup';
  for (const { word, e, isStill, left, right, top, bottom } of own) {
    const y = (part) => top + (bottom - top) * part - scrollY;
    if (!isStill && (y(0) < head || y(1) > innerHeight - (isAtTheFoot ? 110 : 0))) scrollTo({ top: top - innerHeight / 3, behavior: 'instant' });
    for (const x of [left + 2, (left + right) / 2, right - 2]) {
      const over = document.elementFromPoint(x, y(.5));
      if (!over || !(e.contains(over) || over.contains(e) || over.matches(`${drawings}, canvas`))) flaws.add(`“${word}” lies under ${over?.outerHTML.slice(0, 40)}`);
    }
    // A canvas is larger than what it shows, and what it shows is as large as the drawing below it.
    const isDrawn = (under) => under.closest(drawings) && !under.matches(`${drawings}, svg, canvas, g`);
    const isGround = (under) => under instanceof HTMLElement && /^rgb\(/.test(getComputedStyle(under).backgroundColor); // nothing shines through it
    for (let x = left + 1; x < right; x += 5) {
      if ([.3, .5, .7].some((part) => { const first = document.elementsFromPoint(x, y(part)).find((under) => isDrawn(under) || isGround(under)); return first && isDrawn(first); })) {
        flaws.add(`“${word}” stands on a drawing`);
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
  for (const e of document.querySelectorAll('main [style*=position]')) e.style.position = '';
  return [...flaws];
});

/** Which links, buttons and boxes of a page can't be tapped in their middle because something lies over them, and how many there are. */
const coveredIn = (page) => page.evaluate(() => {
  const all = [...document.querySelectorAll('a[href], button, input, select, textarea, summary')].filter((e) => !e.closest('.hide, .skip, header nav, .foot')
    && !e.disabled && e.type !== 'radio' && e.getClientRects().length > 0 && e.checkVisibility({ visibilityProperty: true }));
  const middle = (e) => {
    const number = e.querySelector('text'); // a small flower has none
    const boxes = (number?.getClientRects().length ? number : e).getClientRects();
    const { left, right, top, bottom } = boxes[Math.floor((boxes.length - 1) / 2)];
    return [(left + right) / 2, (top + bottom) / 2];
  };
  const header = document.querySelector('.top, .bar');
  const head = header && /fixed|sticky/.test(getComputedStyle(header).position) && header.offsetWidth > innerWidth / 2 ? header.offsetHeight : 0;
  const covered = all.filter((e) => {
    if (e.closest('.menu')) e.scrollIntoView({ block: 'nearest', behavior: 'instant' }); // it can be scrolled by itself
    const [, y] = middle(e);
    if (!e.closest('.menu') && (y < head + 2 || y > innerHeight - 110)) scrollBy({ top: y - innerHeight / 3, behavior: 'instant' });
    const over = document.elementFromPoint(...middle(e));
    // A solid flower finds the day under a finger by itself: see browser-solid.test.js.
    return !over || !(e.contains(over) || over.closest('label')?.contains(e) || over.closest('.is-solid')?.contains(e));
  });
  scrollTo({ top: 0, behavior: 'instant' });
  return [covered.map((e) => e.outerHTML.slice(0, 70)), all.length];
});

for (const [look, name] of [['pine', 'Pine'], ['garden', 'Garden'], ['dahlia', 'Dahlia'], ['coffee', 'Coffee']]) {
  const phone = (who, options) => anyPhone(who, { look, ...options });

  for (const [part, sizes] of [['a phone', WINDOWS.slice(0, 7)], ['a larger screen', WINDOWS.slice(7)]]) {
    test(`${name}: in every window of ${part}, each word is whole and on nothing else`, async () => {
      await site.account('his', PASSWORD);
      await Promise.all(['his', 'her'].map((who) => filled(who)));
      const flaws = [];
      await Promise.all(PAGES.map(async ([who, paths]) => {
        const page = await (await phone(who, STILL)).newPage();
        for (const path of paths) {
          await page.goto(path);
          await page.evaluate(() => document.fonts.ready);
          // What is folded away has words as well.
          await page.evaluate(() => { for (const one of document.querySelectorAll('main details')) one.open = true; });
          for (const [width, height] of sizes) {
            await page.setViewportSize({ width, height });
            for (const flaw of await flawsOf(page)) flaws.push(`${who} ${path} at ${width} × ${height}: ${flaw}`);
          }
        }
      }));
      assert.equal(flaws.join('\n'), '');
    });
  }

  test(`${name}: a small drawing beside another one has as little around it as a large one`, async () => {
    const page = await open(await phone('her', STILL), '/book/opening');
    const around = (what) => page.locator(what).first().evaluate((e) => {
      const { padding, background, border, boxShadow } = getComputedStyle(e);
      return [padding, background, border, boxShadow];
    });
    assert.deepEqual(await around('figure.half'), await around('figure.whole'));
  });

  test(`${name}: whatever day it is, nothing on the first page touches anything else, also on a phone held sideways`, async () => {
    for (const who of ['his', 'her']) await site.account(who, PASSWORD);
    await site.setNow(at('2026-12-25 08:00'));
    // The button of somebody who is logged in has more words.
    const pages = await Promise.all([null, 'his'].map(async (who) => [who ? 'logged in' : 'not logged in', await (await phone(who, STILL)).newPage()]));
    for (const shown of [0, 1]) {
      await site.sql('UPDATE accounts SET flower_open = ?', shown);
      for (const moment of ['2026-12-25 08:00', '2026-12-31 08:00', '2027-01-02 08:00', '2027-02-10 08:00', '2027-06-29 08:00']) {
        await site.setNow(at(moment));
        await Promise.all(pages.map(async ([who, page]) => {
          await page.goto('/');
          await page.evaluate(() => document.fonts.ready);
          for (const [width, height] of [[180, 422], [280, 653], [320, 454], [360, 640], [375, 548], [390, 664], [480, 800], [568, 270], [667, 331], [800, 290], [844, 340], [932, 380], [1024, 500]]) {
            await page.setViewportSize({ width, height });
            assert.deepEqual(await flawsOf(page), [], `${who}, ${moment} at ${width} × ${height}, flowers shown: ${shown}`);
            const [button, main] = await page.evaluate(() => ['main .button', 'main'].map((one) => document.querySelector(one).getBoundingClientRect().bottom));
            assert.ok(button <= main, `${who}, ${moment} at ${width} × ${height}: the button ends ${button - main} px below the page`);
            // On every phone but the smallest, held upright, all of it is in view: both drawings, the day and the button.
            if (width >= 360 && height > width) assert.ok(button < height, `${who}, ${moment} at ${width} × ${height}: the button ends at ${button} px`);
          }
        }));
      }
    }
  });

  test(`${name}: the largest titles are whole and on nothing else in windows of any width`, async () => {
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

  test(`${name}: the days of the calendars are wide enough for a finger in windows of any width, and have the shape of the look`, async () => {
    const page = await open(await phone('her', STILL), '/flower');
    for (let width = 320; width <= 2600; width += 20) {
      await page.setViewportSize({ width, height: Math.round(width < 700 ? width * 2 : width * .55) });
      const days = await page.evaluate(() => [...document.querySelectorAll('.cell')].map((e) => {
        const { width: wide, height: high } = e.getBoundingClientRect();
        return [wide, high];
      }));
      assert.equal(days.length, 180);
      for (const [wide, high] of days) {
        assert.ok(wide >= 30 && high >= 30, `${wide} × ${high} px at ${width} px`);
        // In Coffee hers are as round as a cup.
        assert.ok(Math.abs(wide - high) < 1, `${wide} × ${high} px at ${width} px`);
      }
    }
  });

  test(`${name}: every link and button can be tapped in its middle: nothing lies over it, not even something that can’t be seen`, async () => {
    await site.account('his', PASSWORD);
    await Promise.all(PAGES.map(async ([who, paths]) => {
      const page = await (await phone(who, STILL)).newPage();
      for (const path of paths) {
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        for (const [width, height] of WINDOWS.slice(2)) {
          await page.setViewportSize({ width, height });
          const [covered, count] = await coveredIn(page);
          assert.deepEqual(covered, [], `${who} ${path} at ${width} × ${height}`);
          assert.ok(count > 0, path);
        }
      }
    }));
  });

  test(`${name}: where scroll bars take room, as on Windows, no page can be pushed sideways`, async () => {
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

  test(`${name}: every page works with the keyboard and has no sideways scroll at 320 px`, async () => {
    await site.account('his', PASSWORD);
    const note = await open(await phone('her'), '/today');
    await write(note, 'something to find under /notes');
    await saved(note);
    await Promise.all(PAGES.map(async ([who, paths]) => {
      const page = await (await phone(who, { ...STILL, viewport: { width: 320, height: 640 } })).newPage();
      for (const path of paths) {
        await page.goto(path);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 320, path);
        const small = await page.evaluate(() => [...document.querySelectorAll('input:not([type=radio], [type=checkbox], .hide), select, textarea')]
          .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).length);
        assert.equal(small, 0, `${path}: iPhones zoom in on text boxes with letters under 16 px`);
        const hardToTap = await page.evaluate(() => [...document.querySelectorAll('a, button, input:not(.hide), select, textarea, summary')]
          // A link in the middle of a sentence is as high as the sentence. A petal and a tile are as big as 180 of them can be.
          .filter((e) => e instanceof HTMLElement && e.type !== 'radio' && e.getClientRects().length && e.checkVisibility() && (!e.matches('a') || e.parentElement.textContent.trim() === e.textContent.trim()))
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
            // The ring of a book to choose is around its name or its picture, that of the large number around its words, and
            // that of a petal, a tile or a dot is its own edge.
            const label = document.querySelector(`label[for="${on.id}"]`);
            const drawn = [on, label, label?.querySelector('bdi'), on.matches('[type=radio]') && on.nextElementSibling, on.querySelector('.label')].filter(Boolean).map((e) => getComputedStyle(e));
            const edge = on.querySelector('circle:not(.lens), rect, use');
            return [window.stops.indexOf(on), drawn.some((s) => s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2)
              || Boolean(edge) && on.matches('.dot') && getComputedStyle(edge).stroke !== 'none'];
          });
          assert.equal(at, i, `${path}: Tab ${i + 1} goes to stop ${at + 1}`);
          assert.ok(ring, `${path}: stop ${i + 1} doesn’t show that it has the focus`);
          // Safari goes to a text box a moment later, and only as far as the line with the cursor.
          await expect.poll(() => page.evaluate(() => {
            const on = document.querySelector(`label[for="${document.activeElement.id}"].pick`) ?? document.activeElement.closest('.pick') ?? document.activeElement;
            const [{ x, y, width, height }] = (on.querySelector('text') ?? on).getClientRects();
            const over = document.elementFromPoint(x + width / 2, y + Math.min(height / 2, 24));
            return on.contains(over) || document.activeElement.contains(over) || Boolean(over?.closest('.is-solid')?.contains(on));
          }), `${path}: stop ${i + 1} is in sight`).toBe(true);
        }
      }
    }));
  });
}
