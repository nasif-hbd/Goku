// The solid flowers, tiles and numbers in a real browser: whether what is seen is what opens, what turns them, when they
// stay still, and who gets the drawing instead. A browser without WebGL has nothing of this, and there the tests only
// look at that.

import assert from 'node:assert/strict';
import { becomes, chosen, colour, expect, FLAT, LAPTOP, marksOf, open, PASSWORD, phone, SCREENS, site, STILL, test } from './browser.js';

const LOOKS = ['pine', 'garden', 'dahlia', 'coffee'];
/** In WebKit, Playwright puts a style of its own into the page for a picture, which the site would refuse. */
const SEEN = { bypassCSP: true };
const NIGHT = () => chosen('hh180-look', 'dark');

const hasDepth = (page) => page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl')));
const solid = (page, what) => page.locator(`${what}.is-solid canvas`).first();

/** Where two pictures of a page differ: the middle of it, and how many points do. `box` is the part that is looked at. */
async function difference(page, one, other) {
  return page.evaluate(async (pictures) => {
    const [a, b] = await Promise.all(pictures.map(async (text) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))], { type: 'image/png' }));
      const pen = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d');
      pen.drawImage(image, 0, 0);
      return pen.getImageData(0, 0, image.width, image.height);
    }));
    let [count, x, y, all] = [0, 0, 0, 0];
    for (let i = 0; i < a.data.length; i += 4) {
      const by = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
      if (by < 24) continue;
      count += 1;
      all += by;
      x += by * (i / 4 % a.width);
      y += by * Math.floor(i / 4 / a.width);
    }
    return { count, x: x / all, y: y / all };
  }, [one, other].map(({ picture }) => picture.toString('base64')));
}

/**
 * What is seen of a solid thing: a picture, and where its corner is in the window. The rest of the page is away until
 * somebody asks for everything again.
 */
async function shot(canvas) {
  const everything = () => canvas.page().evaluate(() => { document.adoptedStyleSheets = []; });
  const clip = await canvas.evaluate((e) => {
    const alone = new CSSStyleSheet();
    alone.replaceSync('body * { visibility: hidden !important; transition: none !important; } .is-solid, .solid canvas, :focus { visibility: visible !important; } .panel { transform: none !important; }');
    document.adoptedStyleSheets = [alone];
    e.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    const { left, top, right, bottom } = e.getBoundingClientRect();
    const [x, y] = [left, top].map((value) => Math.max(Math.ceil(value), 0));
    return { x, y, width: Math.min(Math.floor(right), innerWidth) - x, height: Math.min(Math.floor(bottom), innerHeight) - y };
  });
  const picture = await canvas.page().screenshot({ clip });
  return { clip, picture, everything };
}

/** The same once it has come to rest: three times the same picture, as a slow browser may show one twice on its way. */
async function rest(canvas) {
  let last = await shot(canvas);
  for (let i = 0, same = 0; i < 60; i++) {
    await canvas.page().waitForTimeout(60);
    const before = last;
    last = await shot(canvas);
    same = before.picture.equals(last.picture) ? same + 1 : 0;
    if (same === 2) return last;
  }
  return assert.fail('it never comes to rest');
}

test('each drawing of the days near the screen is a solid thing, and no page gets wider by that', async () => {
  await site.account('his', PASSWORD);
  await Promise.all(LOOKS.map(async (look) => {
    for (const [who, paths] of SCREENS) {
      const page = await (await phone(who, { look, ...STILL })).newPage();
      for (const path of paths) {
        await page.goto(path);
        if (!await hasDepth(page)) return;
        const near = page.locator('.solid').first();
        if (await page.locator('.solid').count() && await near.evaluate((e) => e.checkVisibility() && e.getBoundingClientRect().top < innerHeight)) {
          await expect(near, `${look} ${path}`).toHaveClass(/is-solid/);
          assert.equal(await near.locator('canvas').count(), 1, `${look} ${path}`);
          assert.ok(await near.locator('canvas').evaluate((e) => e.width > 20 && e.height > 20 && e.width <= e.clientWidth * 2 + 1), `${look} ${path}`);
        }
        assert.deepEqual(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]), [390, 390], `${look} ${path}`);
      }
    }
  }));
});

for (const look of LOOKS) {
  test(`${look}: a tap on a day that is seen opens that day`, async () => {
    for (const size of [{}, LAPTOP]) {
      const context = await phone('her', { look, ...STILL, ...SEEN, ...size });
      await context.addCookies([NIGHT()]);
      const page = await open(context, '/flower');
      if (!await hasDepth(page)) return;
      const what = look === 'coffee' ? '.tiles' : '.flower';
      const pictured = async (days) => {
        await site.sql('UPDATE accounts SET coloured = ? WHERE who = ?', JSON.stringify(days), 'her');
        await page.goto('/flower');
        return rest(solid(page, what));
      };
      const none = await pictured([]);
      for (const day of [1, 9, 64, 131, 180]) {
        const { count, x, y } = await difference(page, none, await pictured([day]));
        assert.ok(count > 20, `day ${day} can be told from the others: ${count}`);
        const spot = [x + none.clip.x, y + none.clip.y];
        await (size === LAPTOP ? page.mouse.click(...spot) : page.touchscreen.tap(...spot));
        await expect(page, `${size === LAPTOP ? 'a laptop' : 'a phone'}: day ${day}, tapped at ${spot.map(Math.round)}`).toHaveURL(`/day/${day}`);
      }
    }
  });
}

test('every day of a solid flower can be opened, close to where it is in the drawing', async () => {
  await Promise.all(LOOKS.map(async (look) => {
    const page = await open(await phone('his', { look, ...STILL }), '/flower');
    if (!await hasDepth(page)) return;
    await expect(solid(page, look === 'coffee' ? '.tiles' : '.flower')).toBeAttached();
    const [reached, furthest] = await page.evaluate(() => {
      const canvas = document.querySelector('.solid canvas');
      const svg = canvas.parentElement.querySelector('svg');
      let opened = null;
      svg.addEventListener('click', (event) => { event.preventDefault(); opened = event.target.closest('a').getAttribute('href'); });
      const links = [...svg.querySelectorAll('a')].map((a) => [a.getAttribute('href'), (a.querySelector('circle, rect') ?? a).getBoundingClientRect()]);
      const reached = new Set();
      let furthest = 0;
      for (const [href, { x, y, width, height }] of links) {
        let least = Infinity;
        for (let dx = -2; dx <= 2; dx += 0.5) for (let dy = -2; dy <= 2; dy += 0.5) {
          opened = null;
          canvas.dispatchEvent(new MouseEvent('click', { clientX: x + width / 2 + dx * width / 2, clientY: y + height / 2 + dy * height / 2, bubbles: true }));
          if (opened) reached.add(opened);
          if (opened === href) least = Math.min(least, Math.hypot(dx, dy));
        }
        furthest = Math.max(furthest, least);
      }
      return [reached.size, furthest];
    });
    assert.equal(reached, 180, look);
    assert.ok(furthest <= 1.5, `${look}: a day is ${furthest} times half of its width away from its place in the drawing`);
  }));
});

test('whoever turns the flower opens nothing, and it swings back', async () => {
  for (const look of LOOKS) {
    const page = await open(await phone('her', { look, ...LAPTOP, ...SEEN }), '/flower');
    if (!await hasDepth(page)) return;
    const canvas = solid(page, look === 'coffee' ? '.tiles' : '.flower');
    const { clip: { x, y, width, height } } = await shot(canvas);
    const middle = [x + width / 2, y + height * 0.35];
    await page.mouse.move(...middle);
    const before = await rest(canvas);
    await page.mouse.down();
    await page.mouse.move(middle[0] + width / 4, middle[1], { steps: 6 });
    await expect(canvas.locator('..')).toHaveClass(/held/);
    const turned = await shot(canvas);
    assert.ok((await difference(page, before, turned)).count > 500, `${look}: it has turned`);
    await page.mouse.up();
    await expect(canvas.locator('..')).not.toHaveClass(/held/);
    await page.mouse.move(...middle);
    const after = await rest(canvas);
    assert.equal((await difference(page, before, after)).count, 0, `${look}: it's back`);
    await expect(page).toHaveURL('/flower');
  }
});

test('the number that colours in a day can be turned without colouring it in, and a tap on it does', async () => {
  await site.sql("UPDATE accounts SET coloured = '[]'");
  const page = await open(await phone('her', { look: 'coffee', ...LAPTOP }), '/today');
  if (!await hasDepth(page)) return;
  const number = page.locator('.pour .is-solid');
  const { x, y, width, height } = await number.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.8, y + height / 2, { steps: 6 });
  await expect(number).toHaveClass(/held/);
  await page.mouse.up();
  await expect(number).not.toHaveClass(/held/);
  await expect(colour(page)).toHaveAttribute('aria-pressed', 'false');
  await number.click();
  await expect(colour(page)).toHaveAttribute('aria-pressed', 'true');
  await becomes(async () => (await marksOf('her')).done, true);
});

test('the drawing stays until the solid flower is there, and a window of another size never shows an empty place', async () => {
  const page = await (await phone('his', { look: 'pine', ...LAPTOP })).newPage();
  await page.addInitScript(() => {
    globalThis.empty = [];
    const isEmpty = (canvas) => {
      const copy = Object.assign(document.createElement('canvas'), { width: 40, height: 40 }).getContext('2d');
      copy.drawImage(canvas, 0, 0, 40, 40);
      return !copy.getImageData(0, 0, 40, 40).data.some(Boolean);
    };
    new MutationObserver((all) => {
      for (const { target } of all) {
        if (!target.matches('.is-solid') || target.isShown) continue;
        target.isShown = true;
        if (isEmpty(target.querySelector('canvas'))) globalThis.empty.push('at first');
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
    // Called after every other one that watches sizes, and right before the page is painted.
    globalThis.watch = () => {
      const canvas = document.querySelector('.is-solid canvas');
      let { width } = canvas;
      new ResizeObserver(() => {
        if (canvas.width !== width && isEmpty(canvas)) globalThis.empty.push('at another size');
        if (canvas.width !== width) globalThis.hasChanged = true;
        ({ width } = canvas);
      }).observe(canvas.parentElement);
    };
  });
  await page.goto('/flower');
  if (!await hasDepth(page)) return;
  await page.locator('.is-solid canvas').waitFor();
  await page.evaluate(() => globalThis.watch());
  await page.setViewportSize({ width: 820, height: 900 });
  await page.waitForFunction(() => globalThis.hasChanged);
  assert.deepEqual(await page.evaluate(() => globalThis.empty), []);
});

test('a flower that was out of sight for a moment while the page was laid out is drawn all the same', async () => {
  const page = await (await phone('her', { look: 'garden', ...LAPTOP })).newPage();
  // As when a browser is busy: it says both in one go, that it isn't to be seen and that it is.
  await page.addInitScript(() => {
    const Real = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver = class extends Real {
      constructor(then, options) {
        super((entries, self) => then([{ target: entries[0].target, isIntersecting: false }, ...entries], self), options);
      }
    };
  });
  await page.goto('/flower');
  if (!await hasDepth(page)) return;
  await expect(page.locator('.solid').first()).toHaveClass(/is-solid/);
});

test('a finger on a solid flower still scrolls the page up and down', async () => {
  for (const look of LOOKS) {
    const page = await open(await phone('her', { look }), '/flower');
    if (!await hasDepth(page)) return;
    assert.equal(await page.locator('.is-solid').first().evaluate((e) => getComputedStyle(e).touchAction), 'pan-y', look);
  }
});

test('with the keyboard every day is a link as before, and the solid one shows which it is', async () => {
  for (const look of LOOKS) {
    const page = await open(await phone('her', { look, ...LAPTOP, ...STILL, ...SEEN }), '/flower');
    if (!await hasDepth(page)) return;
    const canvas = solid(page, look === 'coffee' ? '.tiles' : '.flower');
    const before = await rest(canvas);
    await before.everything();
    await page.locator('.solid a[href="/day/64"]').focus();
    assert.ok((await difference(page, before, await rest(canvas))).count > 20, `${look}: it can be seen where the keyboard is`);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/day/64');
  }
});

test('a day that is coloured in lights up at once in the solid flower, and goes out again', async () => {
  for (const look of LOOKS) {
    await site.sql("UPDATE accounts SET coloured = '[]'");
    const page = await open(await phone('her', { look, ...STILL, ...SEEN }), '/today');
    if (!await hasDepth(page)) return;
    const canvas = solid(page, look === 'coffee' ? '.pour-in' : '.mini');
    const before = await rest(canvas);
    await colour(page).evaluate((e) => e.click());
    await becomes(async () => (await marksOf('her')).done, true);
    await expect.poll(async () => (await difference(page, before, await shot(canvas))).count, look).toBeGreaterThan(8);
    await colour(page).evaluate((e) => e.click());
    await becomes(async () => (await marksOf('her')).done, false);
    await expect.poll(async () => (await difference(page, before, await shot(canvas))).count, look).toBe(0);
  }
});

test('nothing is drawn while nothing moves, and nothing turns for somebody who asked for less motion', async () => {
  for (const options of [{}, STILL]) {
    const context = await phone('her', { look: 'garden', ...LAPTOP, ...options });
    await context.addInitScript(() => {
      globalThis.drawn = 0;
      const { drawElements } = WebGLRenderingContext.prototype;
      WebGLRenderingContext.prototype.drawElements = function draw(...all) { globalThis.drawn += 1; return drawElements.apply(this, all); };
    });
    const page = await open(context, '/flower');
    if (!await hasDepth(page)) return;
    const drawn = () => page.evaluate(() => globalThis.drawn);
    await expect.poll(drawn).toBeGreaterThan(0);
    await expect.poll(async () => { const before = await drawn(); await page.waitForTimeout(250); return await drawn() - before; }, { timeout: 8000 }).toBe(0);
    const before = await drawn();
    for (let i = 0; i < 6; i++) await page.mouse.move(300 + i * 60, 300);
    await page.waitForTimeout(150);
    assert.equal(await drawn() > before, options !== STILL, `${await drawn() - before} times`);
  }
});

test('the drawing stays for browsers without WebGL, in high contrast, on paper, and when the graphics card lets go', async () => {
  for (const look of LOOKS) {
    const shows = (page) => page.locator('.solid').first().evaluate((e) => [Number(getComputedStyle(e.querySelector('svg')).opacity),
      [...e.querySelectorAll('canvas')].filter((canvas) => canvas.checkVisibility()).length]);
    const flat = await open(await phone('her', { look, ...FLAT }), '/flower');
    await flat.waitForTimeout(200);
    assert.deepEqual(await shows(flat), [1, 0], `${look}, without WebGL`);
    const contrast = await open(await phone('her', { look, forcedColors: 'active' }), '/flower');
    await contrast.waitForTimeout(200);
    if (await contrast.evaluate(() => matchMedia('(forced-colors: active)').matches)) assert.deepEqual(await shows(contrast), [1, 0], `${look}, in high contrast`);

    const page = await open(await phone('her', { look, ...STILL }), '/flower');
    if (!await hasDepth(page)) continue;
    await expect(page.locator('.solid').first()).toHaveClass(/is-solid/);
    assert.deepEqual(await shows(page), [0, 1], look);
    await page.emulateMedia({ media: 'print' });
    assert.deepEqual(await shows(page), [1, 0], `${look}, on paper`);
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => document.querySelector('.solid canvas').getContext('webgl').getExtension('WEBGL_lose_context').loseContext());
    await becomes(async () => String(await shows(page)), '1,0');
  }
});

test('on a slow connection no button waits for the solid things, and a page without one doesn’t ask for them', async () => {
  const PARTS = /\/(hold|days|number|shapes|light)\.js$/;
  for (const look of LOOKS) {
    const page = await (await phone('her', { look, ...STILL })).newPage();
    const asked = [];
    let arrive;
    const arrives = new Promise((done) => { arrive = done; });
    await page.route(PARTS, async (route) => { asked.push(route.request().url()); await arrives; await route.continue(); });
    const was = (await marksOf('her')).done;
    await page.goto('/today', { waitUntil: 'commit' });
    await page.locator('link[rel=preload]').waitFor({ state: 'attached' });
    await page.waitForFunction(() => performance.getEntriesByType('resource').filter(({ name }) => /(record|solid)\.js$/.test(name)).length === 2);
    await page.waitForTimeout(150);
    await expect.poll(() => asked.length > 0, `${look}: they are on their way`).toBe(true);
    await colour(page).click();
    await becomes(async () => (await marksOf('her')).done, !was);
    const drunk = page.waitForResponse('**/api/water', { timeout: 4000 });
    await page.getByRole('button', { name: 'Add a glass' }).click();
    assert.equal((await drunk).status(), 200, look);
    arrive();
    await page.locator('.solid').first().scrollIntoViewIfNeeded();
    if (await hasDepth(page)) await solid(page, '.solid').waitFor({ state: 'attached' });
    asked.length = 0;
    await page.goto('/settings');
    assert.equal(await page.locator('.solid').count(), 0);
    assert.deepEqual(asked, [], look);
  }
});

test('a solid thing takes the colours of the night as soon as somebody chooses them', async () => {
  for (const look of LOOKS) {
    const page = await open(await phone('her', { look, ...LAPTOP, ...STILL, ...SEEN }), '/flower');
    if (!await hasDepth(page)) return;
    const canvas = solid(page, look === 'coffee' ? '.tiles' : '.flower');
    const day = await rest(canvas);
    await day.everything();
    await page.getByRole('banner').locator('summary').click();
    await page.locator('.look-panel').getByRole('button', { name: 'Dark', exact: true }).click();
    await page.keyboard.press('Escape');
    const night = await rest(canvas);
    await page.reload();
    assert.ok((await difference(page, day, night)).count > 1000, look);
    assert.ok((await difference(page, night, await rest(canvas))).count < 300, `${look}: as if it had been chosen before`);
  }
});

test('a card leans towards the mouse and lies flat again when it has gone, unless somebody asked for less motion', async () => {
  for (const [look, card] of [['garden', '.cards a'], ['pine', '.cards a'], ['dahlia', '.cards a'], ['coffee', '.each, .chapter, .panel, .quote']]) {
    for (const options of [{}, STILL]) {
      const page = await open(await phone('her', { look, ...LAPTOP, ...options }), look === 'coffee' ? '/day/9' : '/book');
      const one = page.locator(card).first();
      if (!await one.count()) continue;
      await one.scrollIntoViewIfNeeded();
      const { x, y, width, height } = await one.boundingBox();
      const lies = () => one.evaluate((e) => [e.style.getPropertyValue('--x'), e.style.getPropertyValue('--y')].map(Number).join(' '));
      await page.mouse.move(x + width * 0.9, y + height * 0.2);
      if (options === STILL) {
        await page.waitForTimeout(80);
        assert.equal(await lies(), '0 0', look);
      } else {
        await expect.poll(async () => { const [side, up] = (await lies()).split(' ').map(Number); return side > 0.5 && up < -0.3; }, look).toBe(true);
        await page.mouse.move(2, 2);
        await becomes(lies, '0 0');
      }
    }
  }
});
