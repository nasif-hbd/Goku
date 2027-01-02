// Logging in and out, the file to keep, and what is left of the app before, in a real browser. With LOOK=dahlia or
// LOOK=coffee all of it is done in another look.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answer, becomes, colour, expect, inSight, isOn, kept, linesOf, logIn, marksOf, noteOf, NOT_SAVED, NOT_SAVED_YET, open,
  PASSWORD, phone, press, saved, says, site, test, TWO_COPIES, write } from './browser.js';

// Coming in

// Also true of a link that nobody used: making a newer one ends it.
const GONE = 'This link doesn’t work any more. A link works once, for 14 days, and only until a newer one is made.';

test('set up, start, colour in a day, close and reopen: still coloured in', async () => {
  const link = await site.link('her');
  const first = await phone();
  const page = await open(first, link);
  await says(page, 'This is for her180.');
  await page.getByLabel('New password').fill(PASSWORD);
  await press(page, 'Save password');
  await page.waitForURL('/cover');

  await page.goto('/today');
  await press(page, 'Start today');
  await isOn(colour(page), false);
  await colour(page).click();
  await expect(colour(page).getByText('Coloured in')).toBeVisible();
  await expect(page.locator('.here').first()).toHaveClass(/\bon\b/);
  await becomes(async () => (await marksOf('her', 1)).done, true);

  const left = await first.storageState();
  const days = (left.cookies.find(({ name }) => name === '__Host-hh180').expires - Date.now() / 1000) / 86_400;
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
  await says(await open(context, '/start'), 'Open the link you were sent.');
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

  // All of it with the keyboard, from the top of the page.
  const first = page.locator('[name=who]').first();
  for (let i = 0; i < 6 && !await first.evaluate((radio) => radio === document.activeElement); i++) await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[name=username]')).toHaveValue('her180');
  await page.keyboard.press('Tab');
  await page.keyboard.type('not my password');
  await page.keyboard.press('Enter');
  await says(page, 'That isn’t the password for her180.');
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
  await expect(page.locator('[name=who][value=his]')).toBeChecked();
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
  const saltOf = async (who) => (await open(await phone(), '/login')).locator(`[name=who][value=${who}]`).getAttribute('data-salt');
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

test('a password copied out of a message may have a space at either end', async () => {
  await site.account('her', PASSWORD);
  const page = await open(await phone(), '/login?to=/settings');
  await logIn(page, 'her', ` ${PASSWORD}\u00a0`);
  await page.waitForURL('/settings');
  await change(page, `${PASSWORD} `, ' a second password ');
  await says(page, 'Password changed.');
  const other = await open(await phone(), '/login');
  await logIn(other, 'her', 'a second password');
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
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), ['hh180:his:day-9'], 'only hers are gone');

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
  await expect(answer(page)).toHaveText('You’re logged out. Log in to save this.');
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

test('back to a day, with the password: a wrong one deletes nothing, the right one makes it today’s day', async () => {
  await site.account('her', PASSWORD);
  const page = await open(await phone(), '/login');
  await logIn(page, 'her');
  await page.waitForURL('/today');
  await page.goto('/day/4');
  await colour(page).click();
  await isOn(colour(page));
  await page.goto('/day/8');
  await colour(page).click();
  await isOn(colour(page));
  await page.goto('/settings');
  await page.getByRole('link', { name: 'Reset', exact: true }).click();
  await page.getByLabel('Which day?').selectOption('5');
  const form = page.locator('[data-form=reset-day]');
  const tick = await form.getByLabel('Show password').boundingBox();
  assert.ok(Math.abs(tick.width - tick.height) < 1, 'the box to tick is round');
  await form.getByLabel('Your password').fill('not the right one');
  await form.getByRole('button').click();
  await says(page, 'That isn’t your password. Nothing has been deleted.');
  await becomes(async () => (await marksOf('her', 8)).done, true);
  await form.getByLabel('Your password').fill(PASSWORD);
  await form.getByRole('button').click();
  await page.waitForURL('/today');
  await expect(colour(page)).toHaveText(/Day.5/);
  await becomes(async () => (await marksOf('her', 8)).done ?? false, false);
  await becomes(async () => (await marksOf('her', 4)).done, true);
});

test('all progress deleted, with a new Day 1 on 15 January', async () => {
  await site.account('his', PASSWORD);
  const page = await open(await phone(), '/login');
  await logIn(page, 'his');
  await page.waitForURL('/today');
  await colour(page).click();
  await isOn(colour(page));
  await page.goto('/reset');
  await expect(page.getByLabel('Your new Day 1')).toHaveValue('2027-01-15');
  const form = page.locator('[data-form=reset-all]');
  await form.getByText('Also delete what I wrote').click();
  await expect(form.getByRole('checkbox', { name: /^Also delete/ })).toBeChecked();
  await form.getByLabel('Your password').fill(PASSWORD);
  await form.getByRole('button').click();
  await page.waitForURL('/today');
  await expect(page.getByText(/opens here on Friday 15.January/)).toBeVisible();
  await expect(colour(page)).toHaveCount(0);
  await becomes(async () => (await marksOf('his', 10)).done ?? false, false);
});
