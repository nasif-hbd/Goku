// What the browser tests share: the site, phones to open it on, and what to look for.
//
// They need Playwright and a browser, which `npm install` doesn't bring. Without
// them the tests are skipped; README.md says how to get them, and how to run
// the tests in Safari's engine or in Firefox.

import { after, afterEach, before, beforeEach, test as run } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { at, WAYS_IN } from './helpers.js';
import { startSite } from './site.js';

const need = createRequire(import.meta.url);
export let playwright;
export let expect;
try {
  playwright = need('playwright');
  expect = need('playwright/test').expect.configure({ timeout: 4000 });
} catch {
  // Skipped below.
}

export const DAY_TEN = at('2027-01-10 20:00');
export const PASSWORD = 'three plain words';

/** chromium, webkit (Safari's) or firefox. */
export const ENGINE = process.env.TEST_BROWSER || 'chromium';

/** A test in the browser. With `engine` it's only for that one. */
export const test = (name, body, engine = ENGINE) => run(name,
  { skip: playwright ? engine !== ENGINE && `Only in ${engine}` : 'Playwright isn’t installed' }, body);

/** The look in which the tests log in and save: Pine, or with LOOK=garden, LOOK=dahlia or LOOK=coffee another one. */
const LOOK = ['garden', 'dahlia', 'coffee'].find((look) => look === process.env.LOOK) ?? 'pine';

/** The same for what is only in Garden's pages, which Pine and Dahlia have as well: Garden, or with LOOK=pine or LOOK=dahlia one of those. */
export const GARDEN = ['pine', 'dahlia'].find((look) => look === process.env.LOOK) ?? 'garden';

/** The site's certificate is signed by nobody, and in Chromium a service worker needs the whole browser to accept that. */
const CHROMIUM = { args: ['--ignore-certificate-errors'] };

/**
 * Chromium as people have it: it keeps a page that was left, for the back button, and on a computer its scroll bars
 * take room. Playwright turns both off, and its own small Chromium can't keep pages at all. Safari and Firefox don't
 * keep pages like this site's, which say "no-store".
 */
const KEEPING = { ...CHROMIUM, channel: 'chromium', ignoreDefaultArgs: ['--disable-back-forward-cache', '--hide-scrollbars'] };

// The site's Cross-Origin-Opener-Policy moves a new tab to another process, and there Playwright's Firefox now and then
// misses that the page has loaded.
const FIREFOX = { firefoxUserPrefs: { 'browser.tabs.remote.useCrossOriginOpenerPolicy': false } };
const launch = (options) => playwright[ENGINE].launch({ chromium: options, firefox: FIREFOX }[ENGINE]);

export let site;
let browser;
let keeping;
let phones = [];
const errors = [];

before(async () => {
  if (playwright) [site, browser] = await Promise.all([startSite(playwright.request), launch(CHROMIUM)]);
});
beforeEach(async () => {
  if (!playwright) return;
  await site.clear();
  await site.setNow(DAY_TEN);
  await site.slow(0);
});
afterEach(async () => {
  await Promise.all(phones.map((phone) => phone.close()));
  phones = [];
  assert.deepEqual(errors.splice(0), [], 'errors in the browser');
});
after(async () => {
  await Promise.all([browser?.close(), keeping?.close(), site?.stop()]);
});

/** Every kind of page: for everyone, and in a book. */
export const SCREENS = [
  [null, ['/', ...WAYS_IN, '/start', '/nothing-here']],
  ['her', ['/today', '/day/9', '/day/30', '/day/180', '/week/2', '/flower', '/book', '/book/how', '/book/opening', '/cover',
    '/closing', '/notes', '/together', '/cycle', '/water', '/plan', '/reset', '/notebook', '/notebook/new', '/companion', '/settings']],
];
export const LAPTOP = { viewport: { width: 1366, height: 599 }, isMobile: false, hasTouch: false };
export const STILL = { reducedMotion: 'reduce' };
/** A browser that can't show solid things, and so has the drawings. */
export const FLAT = { flat: true };

/** A phone with nothing on it, or logged in as someone, whose Day 1 is 1 January 2027 or `start`. It is set to another time zone on purpose. */
export async function phone(who, { keepsPages = false, flat = false, look = LOOK, start, ...options } = {}) {
  if (keepsPages) keeping ??= await launch(KEEPING);
  const context = await (keepsPages ? keeping : browser).newContext({
    baseURL: site.url, ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, hasTouch: true,
    ...(ENGINE !== 'firefox' && { isMobile: true }), // Playwright's Firefox doesn't know it
    timezoneId: 'America/Los_Angeles', ...options,
  });
  context.setDefaultTimeout(4000);
  context.on('weberror', (error) => {
    // Chromium's own remark on a page whose style arrived just in time for its first picture, but too late for the
    // movement from the page before. The page is fine and simply appears.
    if (!/ViewTransition opt-in disabled/.test(error.error())) errors.push(String(error.error()));
  });
  context.on('console', (message) => {
    // The browser itself reports every request that fails, and the tests make some fail on purpose. Firefox also
    // reports a font that was still on its way when a page was left (2152398850 stands for "aborted").
    if (message.type() === 'error' && !/^Failed to load resource|font: download failed .* status=2152398850 /.test(message.text())) errors.push(message.text());
  });
  if (flat) await context.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  if (look !== 'pine') await context.addCookies([chosen('hh180-style', look)]);
  if (who) await context.addCookies([await site.login(who, start)]);
  phones.push(context);
  return context;
}

/** What a device has chosen, as the cookie that says so. */
export const chosen = (name, value) => ({ name, value, url: site.url, secure: true, sameSite: 'Lax' });

export async function open(context, path) {
  const page = await context.newPage();
  await page.goto(path);
  return page;
}

export const colour = (page) => page.locator('[data-mark=done]');
/** The line that says why a day couldn't be coloured in. */
export const answer = (page) => page.locator('[data-mark=done] ~ .status');
export const tick = (page, what) => page.locator(`[data-mark=${what}]`);
export const box = (page) => page.getByLabel('Your note');
/** Types a note and leaves the box, which saves it at once. */
export async function write(page, text) {
  await box(page).fill(text);
  await box(page).blur();
}
/** Records something of everything for today, so that no page is empty, and gives back a phone that is logged in. */
export async function filled(who, options) {
  const context = await phone(who, options);
  const post = async (path, data) => {
    const answer = await context.request.post(path, { data, headers: { Origin: site.url } });
    assert.equal(answer.status(), 200, `${path}: ${await answer.text()}`);
  };
  await post('/api/note', { page: 'day-10', text: 'something to find under /notes', rev: 0 });
  for (const [id, ml] of [['g1'], ['g2'], ['g3', 330]]) await post('/api/water', { id, on: true, ml });
  await post('/api/mood', { mood: 'good' });
  for (const [title, time] of [['A glass of warm water', 'morning'], ['Fill the bottle', 'morning'], ['Ten minutes outside', 'any'], ['Phone away at ten', 'evening']]) {
    await post('/api/rituals', { add: { id: title.replaceAll(' ', ''), title, time } });
  }
  await post('/api/ritual', { id: 'Fillthebottle', on: true });
  await post('/api/page', { id: 'p1', rev: 0, title: 'Questions for the dermatologist', topic: 'Kitchen', link: 'https://example.com/a/rather/long/address', text: 'Two carrots, one onion.' });
  return context;
}
export const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
export async function logIn(page, who, password = PASSWORD) {
  await page.locator(`.pick.${who}`).click();
  await page.getByLabel('Password', { exact: true }).fill(password);
  await press(page, 'Log in');
}

/**
 * Presses a button, and tells what begins to move right after: the class of an element, or the name of the part that
 * only the style adds to one. It has to be a real press. After a click() from a script Chromium often moves nothing.
 */
export async function movingAfter(page, button) {
  await page.evaluate(() => {
    globalThis.moving = [];
    document.addEventListener('transitionrun', ({ target, pseudoElement }) => globalThis.moving.push(pseudoElement || target.getAttribute('class')));
  });
  await button.click();
  return page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done(globalThis.moving))); }));
}

export const isOn = (button, on = true) => expect(button).toHaveAttribute('aria-pressed', String(on));
export const says = (page, text) => expect(page.getByText(text)).toBeVisible();
/** Really on the screen: not scrolled away, and not behind the bar at the foot. */
export const inSight = (locator) => expect.poll(() => locator.evaluate((e) => {
  const { x, y, height } = e.getBoundingClientRect();
  return e.contains(document.elementFromPoint(x + 5, y + height / 2));
})).toBe(true);
/** Over how many lines `words` are spread where they stand on the page. */
export const linesOf = (page, words) => page.evaluate((words) => {
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (!texts.nextNode().data.includes(words));
  const range = document.createRange();
  range.setStart(texts.currentNode, texts.currentNode.data.indexOf(words));
  range.setEnd(texts.currentNode, range.startOffset + words.length);
  return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
}, words);
export const saved = (page) => expect(page.getByText('Saved', { exact: true })).toBeVisible();
export const becomes = (read, value) => expect.poll(read).toBe(value);
export const marksOf = async (who, day = 10) => (await site.read(who)).marks[day] ?? {};
export const noteOf = async (who, page = 'day-10') => (await site.read(who, page)).note.text;
export const kept = (page) => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('hh180:')));

/** Puts the browser in the background or brings it back, as far as the page can tell. */
export const turn = (page, visibilityState) => page.evaluate((value) => {
  Object.defineProperty(document, 'visibilityState', { value, configurable: true });
  Object.defineProperty(document, 'hidden', { value: value === 'hidden', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}, visibilityState);

export const NOT_SAVED = 'Not saved. Check your connection, then tap again.';
export const NOT_SAVED_YET = 'Not saved yet. It’s kept on this device until the site can be reached.';
export const TWO_COPIES = 'This note was changed somewhere else too. That copy says:';
