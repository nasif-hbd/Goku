// The one zip that puts the site online is also all it takes to choose the passwords: the login page finds the two
// set-up links in it. In a real browser, and always on the edition that comes as a zip.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { pack } from '../scripts/upload.mjs';
import { books } from './fixture.js';

process.env.EDITION = 'upload'; // for what is loaded next
const { KEYS } = await import('./helpers.js');
const shared = await import('./browser.js');
const { expect, open, PASSWORD, phone, press, says, test } = shared;

const LAPTOP = { viewport: { width: 1366, height: 599 }, isMobile: false, hasTouch: false };

const folder = mkdtempSync(join(tmpdir(), 'hh180-'));
after(() => rmSync(folder, { recursive: true, force: true }));
/** As npm run pack makes it. */
const ZIP = (() => {
  const [from, to] = ['private', 'made'].map((name) => join(folder, name));
  for (const path of [from, to]) mkdirSync(path);
  for (const [name, what] of Object.entries({ his: books.his, her: books.her, keys: KEYS })) writeFileSync(join(from, `${name}.json`), JSON.stringify(what));
  pack({ folder: from, to, print() {} });
  return join(to, readdirSync(to)[0]);
})();
const text = (says, name = 'some.txt') => ({ name, mimeType: 'text/plain', buffer: Buffer.from(says) });

/** Picks a file the way a person does: the button opens the browser's own chooser. */
async function choose(page, file) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByText('Choose the zip', { exact: true }).click()]);
  await chooser.setFiles(file);
}

const row = (page, who) => page.locator(`[data-link=${who}]`);
const copy = (page, who) => row(page, who).getByRole('button', { name: 'Copy the link' });

/** What the page copies ends up in window.copied. Not every browser lets a test read the real clipboard. */
const clipboard = (context, works = true) => context.addInitScript((works) => {
  const writeText = async (text) => {
    if (!works) throw new Error('not allowed');
    window.copied = text;
  };
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}, works);

async function savePassword(page, who) {
  await says(page, `This is for ${who}180`);
  await page.getByLabel('New password').fill(PASSWORD);
  await press(page, 'Save password');
  await page.waitForURL('/cover');
  await says(page, `${who} first line`);
}

test('with nothing but the zip, one chooses a password and has the link for the other', async () => {
  const laptop = await phone(null, LAPTOP);
  await clipboard(laptop);
  const page = await open(laptop, '/');
  await page.getByRole('link', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'First, choose your passwords' })).toBeVisible();
  for (const who of ['his', 'her']) await expect(row(page, who)).toBeHidden();

  await choose(page, ZIP);
  for (const who of ['his', 'her']) await expect(row(page, who)).toBeVisible();
  await expect(page.getByText('Choose the zip', { exact: true })).toBeHidden();
  await copy(page, 'her').click();
  await expect(row(page, 'her').getByRole('button')).toHaveText('Copied');
  const copied = await page.evaluate(() => window.copied);
  assert.equal(copied, `${shared.site.url}/start#${KEYS.her}`);
  await row(page, 'his').getByRole('link', { name: 'Choose a password' }).click();
  await savePassword(page, 'his');

  // The link opens on another phone. After that both can log in, and nobody is asked for a zip again.
  await savePassword(await open(await phone(), copied), 'her');
  const login = await open(await phone(), '/login');
  await expect(login.getByLabel('Password', { exact: true })).toBeVisible();
  await expect(login.locator('[data-zip]')).toHaveCount(0);
});

test('the link for the other one is in the settings too, for as long as it’s needed', async () => {
  const context = await phone('her');
  await clipboard(context);
  const page = await open(context, '/settings');
  await choose(page, ZIP);
  await expect(row(page, 'his')).toBeVisible();
  await copy(page, 'his').click();
  await says(page, /^Copied\./);
  await savePassword(await open(await phone(), await page.evaluate(() => window.copied)), 'his');
  await page.reload();
  await expect(page.locator('[data-zip]')).toHaveCount(0);
});

test('a wrong file says what is wrong with it, and the right one still works', async () => {
  const context = await phone();
  const page = await open(context, '/login');
  await choose(page, text('PK something else', 'photos.zip'));
  await says(page, /no set-up links in this file/);
  await choose(page, text(`https://180.ylarena.online/start#${'A'.repeat(43)}`));
  await says(page, /links in this file don’t work/);
  await context.route('**/api/**', (route) => route.abort());
  await choose(page, ZIP);
  await says(page, /can’t be reached/);
  await context.unroute('**/api/**');
  for (const who of ['his', 'her']) await expect(row(page, who)).toBeHidden();

  // The same file as before, and it needs to be looked at again.
  await choose(page, ZIP);
  await expect(row(page, 'his')).toBeVisible();
  await expect(page.locator('[data-zip] .status')).toBeEmpty();
});

test('a text with the links does as well as the zip', async () => {
  const page = await open(await phone(), '/login');
  await choose(page, text(`his180: https://180.ylarena.online/start#${KEYS.his}\r\nher180: https://180.ylarena.online/start#${KEYS.her}\r\n`));
  for (const who of ['his', 'her']) await expect(row(page, who)).toBeVisible();
});

test('only links that still work are shown', async () => {
  const page = await open(await phone(), '/login'); // both are missing
  await shared.site.account('her', PASSWORD);
  await choose(page, ZIP);
  await expect(row(page, 'his')).toBeVisible();
  await expect(row(page, 'her')).toBeHidden();
});

test('where the browser lets no page copy, the link is there to be copied by hand', async () => {
  const context = await phone();
  await clipboard(context, false);
  const page = await open(context, '/login');
  await choose(page, ZIP);
  await copy(page, 'her').click();
  const box = page.getByRole('textbox', { name: 'Set-up link for her180' });
  await expect(box).toBeFocused();
  await expect(box).toHaveValue(`${shared.site.url}/start#${KEYS.her}`);
  assert.equal(await box.evaluate((input) => input.selectionEnd - input.selectionStart), `${shared.site.url}/start#${KEYS.her}`.length);
  await expect(copy(page, 'her')).toBeVisible();
});
