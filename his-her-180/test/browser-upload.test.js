// Once somebody has uploaded the one zip, both people just log in. In a real browser, on a site that was uploaded a
// moment ago and has an empty database. All that these tests know about it is the zip, as npm run pack makes it.

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before } from 'node:test';
import { pack } from '../scripts/upload.mjs';
import { expect, LAPTOP, logIn, open, phone, playwright, press, says, test } from './browser.js';
import { books } from './fixture.js';
import { startUpload } from './site.js';
import { unzip } from './unzip.js';

let upload;
let files;
const passwords = {};
const folder = mkdtempSync(join(tmpdir(), 'hh180-'));

before(async () => {
  if (!playwright) return;
  const [from, to] = ['private', 'made'].map((name) => join(folder, name));
  for (const path of [from, to]) mkdirSync(path);
  for (const who of ['his', 'her']) writeFileSync(join(from, `${who}.json`), JSON.stringify(books[who]));
  pack({ folder: from, to, print() {} });
  const zip = unzip(readFileSync(join(to, readdirSync(to)[0])));
  files = zip.files;
  for (const [, who, password] of zip.comments['index.html'].matchAll(/^(his|her)180: (.+)$/gm)) passwords[who] = password;
  upload = await startUpload(files);
});
after(async () => {
  await Promise.all([upload?.stop(), another?.stop()]);
  rmSync(folder, { recursive: true, force: true });
});

const visit = async (path, options) => open(await phone(null, { baseURL: upload.url, ...options }), path);

test('once the zip is uploaded, both just log in', async () => {
  for (const [who, kind] of [['his', LAPTOP], ['her', {}]]) {
    const page = await visit('/', kind);
    await page.getByRole('link', { name: 'Log in' }).click();
    await logIn(page, who, passwords[who]);
    await page.waitForURL('/password?to=/today');
    await page.getByRole('link', { name: 'Keep the one I have' }).click();
    await page.waitForURL('/today');
    await expect(page.locator('body')).toHaveAttribute('data-who', who);
    await page.goto('/cover');
    await says(page, `${who} first line`);
  }
});

test('whoever changes the password they were given has one that nobody else knows', async () => {
  const page = await visit('/login?to=/settings');
  await logIn(page, 'her', passwords.her);
  await page.waitForURL('/password?to=/settings');
  await page.getByRole('link', { name: 'Keep the one I have' }).click();
  await page.waitForURL('/settings');
  const given = page.getByText('You still have the password you were given');
  await expect(given).toBeVisible();
  await page.getByLabel('Current password').fill(passwords.her);
  await page.getByLabel('New password').fill('words of her own');
  await press(page, 'Change password');
  await says(page, 'Password changed.');
  await expect(given).toBeHidden();
  await page.reload();
  await expect(page.getByLabel('Current password')).toBeVisible();
  await expect(given).toHaveCount(0);

  const other = await visit('/login');
  await logIn(other, 'her', passwords.her);
  await says(other, 'That isn’t the password for her180.');
  await logIn(other, 'her', 'words of her own');
  await other.waitForURL('/today');
});

test('right after the first login everyone can choose a password of their own', async () => {
  const page = await visit('/login?to=/week/2');
  await logIn(page, 'his', passwords.his);
  await page.waitForURL('/password?to=/week/2');
  await page.getByLabel('New password').fill('password123');
  await press(page, 'Save password');
  await says(page, 'That’s easy to guess.');
  await page.getByLabel('New password').fill('words of his own');
  await press(page, 'Save password');
  await page.waitForURL('/week/2');

  const other = await visit('/login');
  await logIn(other, 'his', passwords.his);
  await says(other, 'That isn’t the password for his180.');
  await logIn(other, 'his', 'words of his own');
  await other.waitForURL('/today');
});

// Signing up, on another site where nobody has been yet

let another;
const visitNew = async (path) => {
  another ??= await startUpload(files);
  return open(await phone(null, { baseURL: another.url }), path);
};

/** Signs up as somebody would. */
async function signUp(page, who, given, own) {
  await page.locator(`.pick.${who}`).click();
  await page.getByLabel('The password you were given').fill(given);
  await page.getByLabel('Your own password').fill(own);
  await press(page, 'Make my account');
}

test('somebody signs up with the password they were given, and from then on only their own opens the book', async () => {
  const page = await visitNew('/');
  await page.getByRole('link', { name: 'Log in' }).click();
  await page.getByRole('link', { name: 'Sign up' }).click();
  await signUp(page, 'her', 'not the right one', 'words of her own');
  await says(page, 'That isn’t the password that came with her180.');
  await signUp(page, 'her', passwords.her, 'password123');
  await says(page, 'That’s easy to guess.');
  await signUp(page, 'her', passwords.her, ` ${passwords.her}`);
  await says(page, 'That’s the one you were given. Choose another.');
  await signUp(page, 'her', passwords.her, 'words of her own');
  await page.waitForURL('/today');
  await expect(page.locator('body')).toHaveAttribute('data-who', 'her');

  const other = await visitNew('/login');
  await logIn(other, 'her', passwords.her);
  await says(other, 'That isn’t the password for her180.');
  await logIn(other, 'her', 'words of her own');
  await other.waitForURL('/today');
});

test('an answer that gets lost while signing up does no harm: the next try goes on from there', async () => {
  const page = await visitNew('/signup?to=/week/2');
  await page.route('**/api/password', async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
  await signUp(page, 'his', passwords.his, 'words of his own');
  await says(page, 'The site can’t be reached.');
  await press(page, 'Make my account');
  await page.waitForURL('/week/2');
  await expect(page.locator('body')).toHaveAttribute('data-who', 'his');
});
