// The one switch for how the site looks, in a real browser: four looks, each light and dark, chosen at the top of every
// page or in the settings.

import assert from 'node:assert/strict';
import { becomes, box, chosen, expect, isOn, noteOf, open, PASSWORD, phone, saved, site, STILL, test, turn } from './browser.js';

/** The looks: the name on the button, the style, and the colour of a page and of the phone's own bar, by day and at night. */
const LOOKS = {
  pine: { name: 'Pine', css: 'pine.css', light: ['rgb(238, 242, 238)', '#0f3028'], dark: ['rgb(11, 38, 31)', '#0f3028'] },
  garden: { name: 'Garden', css: 'app.css', light: ['rgb(247, 247, 243)', '#f7f7f3'], dark: ['rgb(30, 36, 33)', '#1e2421'] },
  dahlia: { name: 'Dahlia', css: 'dahlia.css', light: ['rgb(231, 241, 223)', '#004b3a'], dark: ['rgb(0, 56, 43)', '#004b3a'] },
  coffee: { name: 'Coffee', css: 'coffee.css', light: ['rgb(255, 255, 255)', '#e0cfb8'], dark: ['rgb(0, 0, 0)', '#3b2a1e'] },
};

const opener = (page) => page.getByRole('banner').locator('summary');
const panel = (page) => page.locator('.look-panel');
const inPanel = (page, name) => panel(page).getByRole('button', { name, exact: true });
const inSettings = (page, name) => page.getByRole('main').getByRole('button', { name, exact: true });
const isIn = (page, look) => expect(page.locator('link[rel=stylesheet]')).toHaveAttribute('href', new RegExp(`/${LOOKS[look].css}$`));
const colours = (page) => page.evaluate(() => [getComputedStyle(document.body).backgroundColor, document.querySelector('meta[name=theme-color]').content]);
const areColours = (page, colour) => becomes(async () => String(await colours(page)), String(colour));
const cookieOf = async (context, name) => (await context.cookies()).find((cookie) => cookie.name === name);

async function choose(page, name) {
  await opener(page).click();
  await inPanel(page, name).click();
}

test('two taps give a device another look on every page from then on, from each look to each other one', async () => {
  const context = await phone('her', { look: 'garden' });
  const page = await open(context, '/');
  await isIn(page, 'garden');
  // This way each look comes after each other one.
  for (const look of ['coffee', 'dahlia', 'garden', 'pine', 'coffee', 'garden', 'dahlia', 'coffee', 'pine', 'dahlia', 'pine', 'garden']) {
    await choose(page, LOOKS[look].name);
    await isIn(page, look);
    await expect(page).toHaveURL('/');
    await expect(panel(page)).toBeHidden();

    // The next pages have it from the start, before any script has run.
    await context.route('**/*.js', (route) => route.abort());
    for (const path of ['/today', '/login', '/nothing-here']) {
      const next = await open(context, path);
      await isIn(next, look);
      await next.close();
    }
    await context.unrouteAll();
  }
});

test('light and dark: at once, in every look, and on every page from then on', async () => {
  for (const [look, { light, dark }] of Object.entries(LOOKS)) {
    const context = await phone('her', { look });
    const page = await open(context, '/notes'); // Pine's weeks are pages of the night in any case
    await areColours(page, light);
    await opener(page).click();
    await isOn(inPanel(page, 'Light'));
    await inPanel(page, 'Dark').click();
    await areColours(page, dark);
    await isOn(inPanel(page, 'Dark'));
    await isOn(inPanel(page, 'Light'), false);
    await expect(panel(page)).toBeVisible(); // to see what it does, and to go back

    // The next page is dark from the start, before any script has run.
    const next = await context.newPage();
    await next.route('**/*.js', (route) => route.abort());
    await next.goto('/settings');
    assert.deepEqual(await colours(next), dark, look);
    await next.close();

    await inPanel(page, 'Light').click();
    await areColours(page, light);
    assert.deepEqual(await colours(await open(context, '/settings')), light, look);
  }
});

test('the settings have the same switch, and what is chosen in one place is chosen in the other', async () => {
  const page = await open(await phone('his', { look: 'garden' }), '/settings');
  for (const look of ['pine', 'dahlia', 'coffee', 'garden']) {
    const { name, light, dark } = LOOKS[look];
    await inSettings(page, name).click();
    await isIn(page, look);
    await expect(page).toHaveURL('/settings');
    await isOn(inSettings(page, name));
    for (const [tone, other, colour] of [['Dark', 'Light', dark], ['Light', 'Dark', light]]) {
      await inSettings(page, tone).click();
      await areColours(page, colour);
      await opener(page).click();
      for (const place of [inSettings, inPanel]) {
        await isOn(place(page, name));
        await isOn(place(page, tone));
        await isOn(place(page, other), false);
      }
      await opener(page).click();
      await expect(panel(page)).toBeHidden();
    }
  }
});

test('it is remembered for a year, only as two words', async () => {
  const context = await phone('her', { look: 'garden' });
  const page = await open(context, '/today');
  await choose(page, 'Coffee');
  await isIn(page, 'coffee');
  await choose(page, 'Dark');
  // Safari keeps what a script has set for a week, and the site sets it anew with every page.
  await page.reload();
  for (const [cookie, word] of [['hh180-style', 'coffee'], ['hh180-look', 'dark']]) {
    const { value, expires } = await cookieOf(context, cookie);
    assert.equal(value, word);
    assert.ok(expires - Date.now() / 1000 > 360 * 86_400, cookie);
  }
  // What a device begins with needs no word.
  await opener(page).click();
  await inPanel(page, 'Light').click();
  await inPanel(page, 'Pine').click();
  await isIn(page, 'pine');
  assert.deepEqual((await context.cookies()).filter(({ name }) => /^hh180-/.test(name)), []);
});

test('it opens below its button in every window, all of it is in sight, and all of it can be tapped', async () => {
  await site.account('his', PASSWORD);
  const sizes = [[180, 422], [320, 568], [390, 844], [640, 330], [667, 375], [844, 390], [820, 1180], [960, 700], [1024, 640], [1366, 599], [1920, 953]];
  await Promise.all(Object.keys(LOOKS).map(async (look) => {
    for (const [who, paths] of [[null, ['/', '/login', '/nothing-here']], ['his', ['/today', '/book/how']], ['her', ['/today', '/book/how']]]) {
      const page = await (await phone(who, { ...STILL, look })).newPage();
      for (const path of paths) {
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        for (const [width, height] of sizes) {
          const where = `${look}, ${who} ${path} at ${width} × ${height}`;
          await page.setViewportSize({ width, height });
          await opener(page).click();
          const [hidden, sides] = await page.evaluate(() => {
            const isHidden = (e) => {
              const { x, y, width, height } = e.getBoundingClientRect();
              return ![[.5, .5], [.1, .5], [.9, .5], [.5, .1], [.5, .9]].every(([across, down]) => e.contains(document.elementFromPoint(x + width * across, y + height * down)));
            };
            const panel = document.querySelector('.look-panel');
            const hidden = [document.querySelector('.look-switch summary'), ...panel.querySelectorAll('button')].filter((button) => {
              button.scrollIntoView({ block: 'nearest', behavior: 'instant' });
              return isHidden(button);
            });
            scrollTo({ top: 0, behavior: 'instant' });
            const { left, right } = panel.getBoundingClientRect();
            return [hidden.map((e) => e.textContent), [left, document.documentElement.clientWidth - right]];
          });
          assert.deepEqual(hidden, [], where);
          assert.ok(sides.every((room) => room >= 0), `${where}: ${sides}`);
          await opener(page).click();
          await expect(panel(page), where).toBeHidden();
        }
      }
    }
  }));
});

test('it closes with Escape, with a tap beside it and when the keyboard goes on', async () => {
  for (const look of Object.keys(LOOKS)) {
    const page = await open(await phone('her', { look }), '/day/9');
    await opener(page).focus();
    await page.keyboard.press('Enter');
    await expect(panel(page), look).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(inPanel(page, 'Pine')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel(page), look).toBeHidden();
    await expect(opener(page), `${look}: the keyboard goes on from where it was`).toBeFocused();

    await opener(page).click();
    await expect(panel(page)).toBeVisible();
    const beside = await page.evaluate(() => {
      for (let y = document.querySelector('.look-panel').getBoundingClientRect().bottom + 4; y < innerHeight; y += 4) {
        if (!document.elementFromPoint(innerWidth / 2, y).closest('a, button, nav, .look-switch')) return [innerWidth / 2, y];
      }
      return null;
    });
    await page.mouse.click(...beside);
    await expect(panel(page), look).toBeHidden();
    await expect(page).toHaveURL('/day/9');

    await opener(page).focus();
    await page.keyboard.press('Enter');
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      await expect(panel(page), look).toBeVisible();
    }
    await expect(inPanel(page, 'Dark')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(panel(page), look).toBeHidden();
  }
});

test('another look begins at the top of the page and stays there, also when it was chosen further down', async () => {
  const context = await phone('his', { look: 'garden', viewport: { width: 390, height: 300 } });
  await context.addInitScript(() => {
    window.places = [];
    addEventListener('scroll', () => window.places.push(scrollY));
  });
  const page = await open(context, '/settings');
  for (const look of ['pine', 'coffee', 'dahlia', 'garden', 'pine', 'garden']) {
    await inSettings(page, LOOKS[look].name).scrollIntoViewIfNeeded();
    assert.ok(await page.evaluate(() => scrollY) > 0);
    await inSettings(page, LOOKS[look].name).click();
    await isIn(page, look);
    // From here on the browser keeps the place again, as on every other page.
    await expect.poll(() => page.evaluate(() => history.scrollRestoration)).toBe('auto');
    await page.waitForTimeout(150);
    assert.deepEqual(await page.evaluate(() => window.places.filter(Boolean)), [], look);
    assert.equal(await page.evaluate(() => scrollY), 0, look);
  }
});

test('another look loses nothing that was just typed, also when it couldn’t be saved at once', async () => {
  const context = await phone('her', { look: 'garden' });
  const page = await open(context, '/today');
  for (const look of ['pine', 'dahlia', 'coffee', 'garden']) {
    let tries = 0;
    await context.route('**/api/note', (route) => (tries++ ? route.continue() : route.abort()));
    await box(page).fill(`typed a moment before ${look}`);
    await choose(page, LOOKS[look].name);
    await isIn(page, look);
    await expect(box(page)).toHaveValue(`typed a moment before ${look}`);
    await saved(page);
    assert.equal(await noteOf('her'), `typed a moment before ${look}`);
    await context.unrouteAll();
  }
});

test('another tab turns dark as well, as soon as somebody looks at it', async () => {
  const context = await phone('his', { look: 'coffee' });
  const [one, two] = [await open(context, '/today'), await open(context, '/flower')];
  await choose(one, 'Dark');
  await turn(two, 'visible');
  await areColours(two, LOOKS.coffee.dark);
  await opener(two).click();
  await isOn(inPanel(two, 'Dark'));
});

test('a page that the browser has kept comes back in the look that was chosen since, with the switch closed', async () => {
  const page = await open(await phone('her', { look: 'garden', keepsPages: true }), '/week/2');
  await opener(page).click();
  await page.goto('/settings');
  await inSettings(page, 'Coffee').click();
  await isIn(page, 'coffee');
  await page.goBack();
  await expect(page).toHaveURL('/week/2');
  await isIn(page, 'coffee');
  await expect(panel(page)).toBeHidden();

  // Today's browsers load a page like these again once a cookie has changed. One that doesn't would say this.
  const context = await phone(null, { look: 'garden' });
  const login = await open(context, '/login');
  await opener(login).click();
  await context.addCookies([chosen('hh180-style', 'dahlia')]);
  await login.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await isIn(login, 'dahlia');
  await expect(panel(login)).toBeHidden();
});
