// Logging in and out, and every screen, in a real browser.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { becomes, colour, ENGINE, expect, inSight, isOn, kept, linesOf, logIn, marksOf, noteOf, NOT_SAVED, NOT_SAVED_YET,
  open, PASSWORD, phone, press, saved, says, site, test, TWO_COPIES, write } from './browser.js';

// Coming in

// Also true of a link that nobody used: making a newer one ends it.
const GONE = 'This link doesn’t work any more. A link works once, for 14 days, and only until a newer one is made.';

test('set up, colour in a day, close and reopen: still coloured in', async () => {
  const link = await site.link('her');
  const first = await phone();
  const page = await open(first, link);
  await says(page, 'This is for her180.');
  await page.getByLabel('New password').fill(PASSWORD);
  await press(page, 'Save password');
  await page.waitForURL('/cover');

  await page.goto('/today');
  await isOn(colour(page), false);
  await colour(page).click();
  await expect(colour(page).getByText('Coloured in')).toBeVisible();
  await expect(page.locator('.mini .here')).toHaveClass(/\bon\b/);
  await becomes(async () => (await marksOf('her')).done, true);

  const left = await first.storageState();
  const days = (left.cookies[0].expires - Date.now() / 1000) / 86_400;
  assert.ok(days > 180, `logged in for ${days} days`);
  await first.close();
  const again = await open(await phone(null, { storageState: left }), '/today');
  await isOn(colour(again));

  // Someone who opens the old message again finds the way in.
  const used = await open(await phone(), link);
  await says(used, GONE);
  await expect(used.getByRole('link', { name: 'log in' })).toHaveAttribute('href', '/login');
});

test('the password from a set-up link logs in, whichever way its letters are put together', async () => {
  const page = await open(await phone(), await site.link('his'));
  await page.getByLabel('New password').fill('caf\u00e9 au lait');
  await press(page, 'Save password');
  await page.waitForURL('/cover');

  const other = await open(await phone(), '/login');
  await logIn(other, 'his', 'cafe\u0301 au lait');
  await other.waitForURL('/today');
});

const EASY = 'That’s easy to guess. Use a few words in a row, with spaces between them.';

test('a password that gets guessed first is refused before it is sent', async () => {
  const page = await open(await phone(), await site.link('his'));
  let asked = 0;
  page.on('request', (request) => { if (request.url().endsWith('/api/start')) asked++; });
  for (const easy of ['1234567890', '01712-345678', 'Password 2027!', 'qwertyuiop', '1q2w3e4r5t', 'a'.repeat(16)]) {
    await page.getByLabel('New password').fill(easy);
    await press(page, 'Save password');
    await says(page, EASY);
  }
  await page.getByLabel('New password').fill(PASSWORD);
  await press(page, 'Save password');
  await page.waitForURL('/cover');
  assert.equal(asked, 1);
});

test('a password made up by the phone, of two words or in Bangla is fine', async () => {
  await site.account('her', PASSWORD);
  const page = await open(await phone('her'), '/settings');
  await change(page, PASSWORD, '01712-345678');
  await says(page, EASY);
  await expect(page.getByLabel('New password')).toBeFocused();
  let old = PASSWORD;
  for (const good of ['kQzvBnwmRtLpx7', 'hofqyx-numpo7-xyhnaw', 'blue elephant', 'আমি ফুল ভালোবাসি']) {
    await change(page, old, good);
    await expect(page.getByLabel('Current password')).toHaveValue('');
    await says(page, 'Password changed.');
    old = good;
  }
});

test('a browser that keeps no cookies says why nobody can log in', async () => {
  await site.account('her', PASSWORD);
  const context = await phone();
  await context.addInitScript(() => Object.defineProperty(Document.prototype, 'cookie', { get: () => '', set() {} }));
  const page = await open(context, '/login');
  await page.route('**/api/login', async (route) => {
    const response = await route.fetch();
    const headers = response.headers();
    delete headers['set-cookie'];
    await context.clearCookies();
    await route.fulfill({ response, headers });
  });
  await logIn(page, 'her');
  await says(page, 'Your password is right, but this browser keeps no cookies for this site. Allow them, then log in again.');
});

test('tapping twice saves a password once', async () => {
  const page = await open(await phone(), await site.link('his'));
  let asked = 0;
  page.on('request', (request) => { if (request.url().endsWith('/api/start')) asked++; });
  await site.slow(700);
  await page.getByLabel('New password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Save password' }).dblclick();
  await page.waitForURL('/cover');
  assert.equal(asked, 1);
});

test('a set-up link that is missing, too old or can’t be checked says so', async () => {
  const context = await phone();
  await says(await open(context, '/start'), 'Open the set-up link you were sent.');
  await says(await open(context, `${await site.link('his', -1)}`), GONE);

  const page = await context.newPage();
  const link = await site.link('his');
  await page.route('**/api/start/look', (route) => route.abort());
  await page.goto(link);
  await says(page, 'Your link couldn’t be checked.');
  await page.unrouteAll();
  await page.reload();
  await says(page, 'This is for his180.');

  // Another link opened in the same tab only changes what comes after the #.
  await page.goto(await site.link('her'));
  await says(page, 'This is for her180.');
});

test('a password that can’t be saved without a connection is still there for the next try', async () => {
  const context = await phone();
  const page = await open(context, await site.link('his'));
  await page.getByLabel('New password').fill(PASSWORD);
  await context.setOffline(true);
  await press(page, 'Save password');
  await says(page, 'The site can’t be reached. Check your connection, then try again.');
  await context.setOffline(false);
  await press(page, 'Save password');
  await page.waitForURL('/cover');
});

test('a wrong password says so, and the right one opens the page that was asked for', async () => {
  await site.account('his', 'another password');
  await site.account('her', PASSWORD);
  const page = await open(await phone(), '/week/2');
  await expect(page).toHaveURL('/login?to=%2Fweek%2F2');

  // All of it with the keyboard.
  await page.locator('.brand a').focus();
  await page.keyboard.press('Tab'); // light or dark
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[name=username]')).toHaveValue('her180');
  await page.keyboard.press('Tab');
  await page.keyboard.type('not my password');
  await page.keyboard.press('Enter');
  await says(page, 'That password isn’t right.');
  await expect(page.getByLabel('Password', { exact: true })).toBeFocused();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL('/week/2');
});

test('a password can be looked at while typing it', async () => {
  await site.account('his', PASSWORD);
  const page = await open(await phone(), '/login');
  const password = page.getByLabel('Password', { exact: true });
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByLabel('Show password').check();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByLabel('Show password').uncheck();
  await expect(password).toHaveAttribute('type', 'password');
});

test('a password manager that fills in the name also chooses the book', async () => {
  await site.account('his', PASSWORD);
  await site.account('her', PASSWORD);
  const page = await open(await phone(), '/login');
  await page.locator('[name=username]').evaluate((input) => {
    input.value = 'his180';
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('.pick.his input')).toBeChecked();
});

test('after too many tries the site says how long to wait', async () => {
  await site.account('his', PASSWORD);
  const page = await open(await phone(), '/login');
  await page.locator('.pick.his').click();
  await page.route('**/api/login', (route) => route.fulfill({ status: 429, json: { minutes: 12 } }));
  await page.getByLabel('Password', { exact: true }).fill('guess');
  await press(page, 'Log in');
  await says(page, 'Too many tries. Try again in 12 minutes.');
  await page.unrouteAll();
  await page.context().setOffline(true);
  await press(page, 'Log in');
  await says(page, 'The site can’t be reached. Check your connection, then try again.');
});

test('a login page opened before the password changed still takes the new one', async () => {
  await site.account('her', 'the old password');
  const page = await open(await phone(), '/login');
  await site.account('her', PASSWORD);
  await logIn(page, 'her');
  await page.waitForURL('/today');
});

async function change(page, from, to) {
  await page.getByLabel('Current password').fill(from);
  await page.getByLabel('New password').fill(to);
  await press(page, 'Change password');
}

test('changing the password works, twice in a row too', async () => {
  const saltOf = async (who) => (await open(await phone(), '/login')).locator(`.pick.${who} input`).getAttribute('data-salt');
  await site.account('her', PASSWORD);
  const page = await open(await phone('her'), '/settings');
  await change(page, 'something else', 'a second password');
  await says(page, 'Your current password isn’t right.');
  await expect(page.getByLabel('Current password')).toBeFocused();
  await change(page, PASSWORD, 'Password 2027!');
  await says(page, EASY);
  await expect(page.getByLabel('New password')).toBeFocused();
  await change(page, PASSWORD, 'a second password');
  await says(page, 'Password changed.');
  await expect(page.getByLabel('Current password')).toHaveValue('');
  const salt = await saltOf('her');
  await change(page, 'a second password', 'a third password');
  await says(page, 'Password changed.');
  assert.notEqual(await saltOf('her'), salt, 'every password has a salt of its own');

  const other = await open(await phone(), '/login');
  await logIn(other, 'her', 'a third password');
  await other.waitForURL('/today');
});

test('when the answer to a new password gets lost, the page says so and trying again ends well', async () => {
  const lost = 'No answer came back, so your password may have changed already. Check your connection, then tap the button again.';
  const changeAndLose = async () => {
    await site.account('her', PASSWORD);
    const page = await open(await phone('her'), '/settings');
    await page.route('**/api/password', async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
    await change(page, PASSWORD, 'a second password');
    await says(page, lost);
    return page;
  };
  const page = await changeAndLose();
  await press(page, 'Change password');
  await says(page, 'Password changed.');
  const other = await open(await phone(), '/login');
  await logIn(other, 'her', 'a second password');
  await other.waitForURL('/today');

  // Or it is taken as changed, without loading the page again.
  const sure = await changeAndLose();
  await change(sure, 'a second password', 'a third password');
  await says(sure, 'Password changed.');
});

// One phone for both

test('logging out clears drafts and the back button shows nothing', async () => {
  const context = await phone('her', { keepsPages: true });
  const page = await open(context, '/today');
  await page.evaluate(() => localStorage.setItem('hh180:his:day-9', '{"text":"his own","rev":0}'));
  await context.route('**/api/note', (route) => route.abort());
  await write(page, 'only for me');
  await says(page, NOT_SAVED_YET);
  await page.goto('/settings');
  await context.unrouteAll();
  await press(page, 'Log out');
  await page.waitForURL('/');
  assert.equal(await noteOf('her'), 'only for me', 'saved on the way out');
  assert.deepEqual(await kept(page), ['hh180:his:day-9'], 'only hers are gone');

  await page.goBack();
  await expect(page).toHaveURL('/login?to=%2Ftoday');
  assert.doesNotMatch(await page.content(), /only for me|her title/);
});

test('a page left open by one never saves into the book of the other', async () => {
  const context = await phone('her');
  const page = await open(context, '/today');
  // Her login has ended, and he has logged in with the same browser. The old page hasn't noticed.
  await context.addCookies([await site.login('his')]);
  await colour(page).click();
  await expect(page.locator('.record > .status')).toHaveText('You’re logged out. Log in to save this.');
  await write(page, 'only for me');
  await says(page, 'It’s kept on this device.');
  assert.deepEqual(await site.read('his', 'day-10'), await site.read('her', 'day-10'), 'neither has anything');
  assert.equal(await noteOf('his'), '');
});

test('logging out asks first when a note would be lost', async () => {
  const context = await phone('her', { viewport: { width: 390, height: 600 } });
  await context.route('**/api/note', async (route) => {
    await new Promise((next) => setTimeout(next, 200));
    await route.fulfill({ status: 409, json: { text: 'from elsewhere', rev: 5 } });
  });
  const page = await open(context, '/today');
  await write(page, 'typed here');
  await says(page, TWO_COPIES);
  const settings = await open(context, '/settings');
  // The second half of a double tap must not answer a question that nobody has read yet.
  const button = settings.locator('[data-act=logout]');
  await button.dblclick();
  await says(settings, 'You have a note that isn’t saved yet. Open it, or log out and lose it.');
  await button.click();
  await settings.waitForTimeout(300);
  await inSight(settings.getByText('You have a note that isn’t saved yet.'));
  assert.deepEqual(await kept(settings), ['hh180:her:day-10']);
  await settings.waitForTimeout(600);
  await expect(settings.getByRole('link', { name: 'Open it' })).toHaveAttribute('href', '/day/10');
  await press(settings, 'Log out and lose it');
  await settings.waitForURL('/');
  assert.deepEqual(await kept(settings), []);
});

test('logging out needs a connection, and says so', async () => {
  const context = await phone('his');
  const page = await open(context, '/settings');
  await context.setOffline(true);
  await press(page, 'Log out');
  await says(page, 'You may still be logged in. Check your connection, then try again.');
  await context.setOffline(false);
  await site.slow(300);
  const others = page.getByRole('button', { name: 'Log out everywhere else' });
  await others.click();
  await expect(others).toHaveAttribute('aria-busy', 'true');
  await says(page, 'Logged out everywhere else.');
  await expect(others).not.toHaveAttribute('aria-busy');
  await site.slow(0);
  await press(page, 'Log out');
  await page.waitForURL('/');
  assert.deepEqual(await site.sql('SELECT who FROM sessions'), []);
});

test('other open tabs stop showing a book once its owner logs out', async () => {
  const context = await phone('her');
  const [tab, settings] = [await open(context, '/day/9'), await open(context, '/settings')];
  await press(settings, 'Log out');
  await tab.waitForURL('/login?to=%2Fday%2F9');

  await context.addCookies([await site.login('his')]);
  await tab.goto('/day/9');
  const left = await open(context, '/day/8');
  await context.addCookies([await site.login('her')]);
  await tab.goto('/day/9');
  await expect(left.getByText('her body 8')).toBeVisible();
});

// A file to keep

test('everything can be saved as a file', async () => {
  const page = await open(await phone('her'), '/today');
  await colour(page).click();
  await write(page, 'A walk & <b>tea</b>, বাংলা');
  await saved(page);
  await page.goto('/settings');
  const fileFrom = async (tap) => {
    const [download] = await Promise.all([page.waitForEvent('download'), tap()]);
    return [download.suggestedFilename(), readFileSync(await download.path(), 'utf8')];
  };
  const [name, text] = await fileFrom(() => press(page, 'Save a copy'));
  assert.equal(name, 'her180-2027-01-10.html');
  await says(page, 'Your file is ready. If it wasn’t saved by itself, tap its name: her180-2027-01-10.html');
  assert.deepEqual(await fileFrom(() => page.getByRole('link', { name }).click()), [name, text], 'its name saves it too');
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await linesOf(page, name), 1, `its name stays in one piece at ${width} px`);
  }

  const file = await (await phone()).newPage();
  await file.setContent(text);
  await expect(file.getByRole('heading', { name: 'Day 10' })).toBeVisible();
  await expect(file.getByText('A walk & <b>tea</b>, বাংলা')).toBeVisible();
  // Its style is allowed by its own policy, and nothing else is.
  assert.equal(await file.evaluate(() => getComputedStyle(document.querySelector('header')).backgroundColor), 'rgb(240, 226, 215)');
});

test('tapping twice makes one file', async () => {
  const page = await open(await phone('his'), '/settings');
  const button = page.getByRole('button', { name: 'Save a copy' });
  let asked = 0;
  page.on('request', (request) => { if (request.url().endsWith('/api/copy')) asked++; });
  await site.slow(300);
  await button.dblclick();
  await says(page, 'Your file is ready.');
  assert.equal(asked, Number(await button.getAttribute('data-parts')));
});

test('from an iPhone’s Home Screen the file goes where its owner chooses', async () => {
  // There a web page can’t save files. It can hand one to the share sheet, but only right after a tap.
  const context = await phone('his');
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true });
    navigator.canShare = ({ files }) => files.length === 1;
    addEventListener('click', (event) => { window.staysHere = event.defaultPrevented; });
    navigator.share = async ({ files: [file] }) => { window.shared = [file.name, file.type, (await file.text()).slice(0, 15)]; };
  });
  const page = await open(context, '/settings');
  await press(page, 'Save a copy');
  await says(page, 'Your file is ready. Tap its name to choose where it goes: his180-2027-01-10.html');
  assert.equal(await page.evaluate(() => window.shared), undefined);
  await page.getByRole('link', { name: 'his180-2027-01-10.html' }).click();
  await expect.poll(() => page.evaluate(() => window.shared)).toEqual(['his180-2027-01-10.html', 'text/html', '<!doctype html>']);
  assert.equal(await page.evaluate(() => window.staysHere), true, 'without a back button, opening the file would end there');
});

test('without a connection there is no file, and a note that isn’t in it is named', async () => {
  const context = await phone('her');
  const page = await open(context, '/settings');
  await context.setOffline(true);
  await press(page, 'Save a copy');
  await says(page, NOT_SAVED);
  await expect(page.getByRole('link', { name: /html/ })).toBeHidden();
  await context.setOffline(false);

  await context.route('**/api/note', (route) => route.fulfill({ status: 409, json: { text: 'from elsewhere', rev: 5 } }));
  for (const [note, address] of [['day-9', '/day/9'], ['opening', '/book/opening']]) {
    await page.evaluate((note) => localStorage.setItem(`hh180:her:${note}`, '{"text":"typed here","rev":0,"sent":[]}'), note);
    await Promise.all([page.waitForEvent('download'), press(page, 'Save a copy')]);
    await says(page, 'You have a note that isn’t saved yet, so it’s missing from the file.');
    await expect(page.getByRole('link', { name: 'Open it' })).toHaveAttribute('href', address);
    await page.evaluate((note) => localStorage.removeItem(`hh180:her:${note}`), note);
  }
});

// The rest

test('the old app’s service worker is removed, and its reminders with it', async () => {
  await site.before(true);
  const context = await phone();
  const register = async () => {
    const page = await open(context, '/robots.txt'); // a page without the site's script
    await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; });
    return page;
  };
  const workers = (page) => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);

  // On a phone that opens the new site. A real subscription needs Google's servers, so this one is made up.
  await context.addInitScript(() => {
    if (!isSecureContext) return; // the empty page every tab starts with
    const getSubscription = async () => ({ unsubscribe: async () => { localStorage.setItem('unsubscribed', 'yes'); } });
    Object.defineProperty(ServiceWorkerRegistration.prototype, 'pushManager', { get: () => ({ getSubscription }) });
  });
  assert.equal(await workers(await register()), 1);
  const page = await open(context, '/');
  await expect.poll(() => workers(page)).toBe(0);
  assert.equal(await page.evaluate(() => localStorage.getItem('unsubscribed')), 'yes');

  // And on one that doesn't: the browser looks for a newer sw.js by itself.
  const never = await register();
  assert.equal(await workers(never), 1);
  await site.before(false);
  await never.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await expect.poll(() => workers(never)).toBe(0);
});

test('the colour spreads over the button and the flower’s dot opens, unless the phone asks for less motion', async () => {
  for (const [reducedMotion, moves] of [['no-preference', true], ['reduce', false]]) {
    const page = await open(await phone('her', { reducedMotion }), '/today');
    // What moves right after the tap: the button's ground and the dot of the day.
    const moving = await colour(page).evaluate(async (button) => {
      button.click();
      await new Promise(requestAnimationFrame);
      return document.getAnimations().map(({ effect }) => effect.pseudoElement ?? effect.target.getAttribute('class'));
    });
    assert.deepEqual(['::before', 'dot here on'].map((what) => moving.includes(what)), [moves, moves], String(moving));
    await isOn(colour(page));
    await colour(page).click();
    await isOn(colour(page), false);
    await becomes(async () => (await marksOf('her')).done, false);
  }
});

const SCREENS = [
  [null, ['/', '/login', '/start', '/nothing-here']],
  ['her', ['/today', '/day/9', '/day/30', '/day/180', '/week/2', '/flower', '/book', '/book/how', '/book/opening', '/cover',
    '/closing', '/notes', '/settings']],
];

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
  const note = await open(await phone('her'), '/today');
  await write(note, 'something to find under /notes');
  await saved(note);
  for (const [who, paths] of SCREENS) {
    const page = await (await phone(who, { reducedMotion: 'reduce' })).newPage();
    // Half of 390 and of 360 px, the widths of most phones. The menu is a screen of its own.
    for (const width of [195, 180]) for (const path of who ? [...paths, 'menu'] : paths) {
      await page.setViewportSize({ width, height: 422 });
      if (path === 'menu') await page.getByRole('link', { name: 'Menu', exact: true }).click();
      else await page.goto(path);
      const [out, broken] = await page.evaluate(() => {
        const visible = (e) => e instanceof HTMLElement && !e.closest('.hide') && e.getClientRects().length > 0 && e.checkVisibility({ visibilityProperty: true });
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
        const words = document.createRange();
        words.selectNodeContents(e);
        const [own, inside] = [e, words].map((part) => part.getBoundingClientRect());
        return [own.left, Math.max(own.right, inside.right)];
      }));
      for (const [i, [left]] of inTheBar.entries()) {
        assert.ok(!i || left >= inTheBar[i - 1][1], `${path} at ${width} px: things in the bar at the top lie on top of each other, ${JSON.stringify(inTheBar)}`);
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
          // A place in the first petal, and one between two petals.
          const [petal, between] = await flower.evaluate((svg) => {
            if (!svg.checkVisibility({ visibilityProperty: true })) return [];
            scrollBy(0, svg.getBoundingClientRect().top - 100);
            return [[73, 11], [143.5, 11]].map(([x, y]) => new DOMPoint(x, y).matrixTransform(svg.getScreenCTM())).map(({ x, y }) => ({ x, y, width: 1, height: 1 }));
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
  assert.equal(await look(today, '.mini .dot.on', 'fill'), 'rgb(176, 79, 102)');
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

test('on a laptop the flowers beside the login stay in view, however long the page is', async () => {
  await site.account('his', PASSWORD);
  const page = await (await phone(null, { isMobile: false, hasTouch: false, reducedMotion: 'reduce' })).newPage();
  for (const [width, height] of [[1366, 599], [1024, 640], [820, 620]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/login');
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight), `${width} × ${height}: the page is longer than the window`);
    for (const end of [0, 9999]) {
      await page.evaluate((end) => scrollTo(0, end), end);
      const [words, petals] = await page.evaluate(() => ['.story p', '.garden .petals circle'].map((what) => [...document.querySelectorAll(what)].map((e) => e.getBoundingClientRect()))
        .map((boxes) => [Math.min(...boxes.map((box) => box.top)), Math.max(...boxes.map((box) => box.bottom))]));
      assert.ok(petals[1] < height, `${width} × ${height}: the petals end at ${petals[1]}`);
      assert.ok(petals[0] > words[1], `${width} × ${height}: the petals begin at ${petals[0]}, the words end at ${words[1]}`);
    }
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
      assert.ok(Math.abs(high / wide - 522 / 287) < .02, `${width} × ${height}: a flower of ${wide} × ${high} px`);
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
  const bar = async (path) => (await open(context, path)).evaluate(() => getComputedStyle(document.documentElement).scrollbarColor);
  assert.equal(await bar('/today'), 'rgb(135, 141, 123) rgb(247, 247, 243)');
  await context.addCookies([{ name: 'hh180-look', value: 'dark', url: site.url, secure: true, sameSite: 'Lax' }]);
  assert.equal(await bar('/today'), 'rgb(134, 147, 134) rgb(30, 36, 33)');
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
      const small = await page.evaluate(() => [...document.querySelectorAll('input:not([type=radio], [type=checkbox], .hide), textarea')]
        .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).length);
      assert.equal(small, 0, `${path}: iPhones zoom in on text boxes with letters under 16 px`);
      const hardToTap = await page.evaluate(() => [...document.querySelectorAll('a, button, input:not(.hide), textarea')]
        // A link in the middle of a sentence is as high as the sentence. The flower's dots are as big as 180 of them can be.
        .filter((e) => e instanceof HTMLElement && e.getClientRects().length && (!e.matches('a') || e.parentElement.textContent.trim() === e.textContent.trim()))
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
          const drawn = [on, on.nextElementSibling, on.querySelector('circle')].filter(Boolean).map((e) => getComputedStyle(e));
          return [window.stops.indexOf(on), drawn.some((s) => (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || parseFloat(s.strokeWidth) >= 4)];
        });
        assert.equal(at, i, `${path}: Tab ${i + 1} goes to stop ${at + 1}`);
        assert.ok(ring, `${path}: stop ${i + 1} doesn’t show that it has the focus`);
        // Safari goes to a text box a moment later, and only as far as the line with the cursor.
        await expect.poll(() => page.evaluate(() => {
          const [{ x, y, width, height }] = document.activeElement.getClientRects();
          return document.activeElement.contains(document.elementFromPoint(x + width / 2, y + Math.min(height / 2, 24)));
        }), `${path}: stop ${i + 1} is not behind the bar at the foot`).toBe(true);
      }
    }
  }
});
