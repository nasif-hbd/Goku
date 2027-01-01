// Colouring in days and writing notes in a real browser, on good and bad connections. With LOOK=garden, LOOK=dahlia or LOOK=coffee
// all of it is done in another look.

import assert from 'node:assert/strict';
import { answer, becomes, box, colour, DAY_TEN, ENGINE, expect, inSight, isOn, kept, logIn, marksOf, noteOf, NOT_SAVED,
  NOT_SAVED_YET, open, PASSWORD, phone, press, saved, says, site, test, tick, turn, TWO_COPIES, write } from './browser.js';
import { at } from './helpers.js';

// Colouring in

test('several quick taps end as the last tap shows', async () => {
  for (const [day, taps] of [[9, 4], [10, 5]]) {
    const page = await open(await phone('her'), `/day/${day}`);
    // Were taps sent side by side, the slow ones would arrive after the last.
    let asked = 0;
    let waiting = 0;
    await page.route('**/api/mark', async (route) => {
      assert.equal(++waiting, 1, 'one at a time');
      if (asked++ % 3 === 0) await new Promise((next) => setTimeout(next, 250));
      await route.fulfill({ response: await route.fetch() });
      waiting--;
    });
    for (let i = 0; i < taps; i++) await colour(page).click();
    await isOn(colour(page), taps % 2 === 1);
    await page.waitForTimeout(400);
    await page.unrouteAll({ behavior: 'wait' });
    await becomes(async () => (await marksOf('her', day)).done, taps % 2 === 1);
    await isOn(colour(page), taps % 2 === 1);
  }
});

test('the last of two quick taps is saved even if the page is left at once', async () => {
  const phones = [await phone('her'), await phone('her', { keepsPages: true })];
  for (const [i, next] of ['/flower', 'about:blank'].entries()) {
    for (const [j, context] of phones.entries()) {
      const day = 1 + 2 * i + j;
      const page = await open(context, `/day/${day}`);
      await site.slow(400);
      await colour(page).click();
      await colour(page).click();
      await page.goto(next);
      await becomes(async () => (await marksOf('her', day)).done, false);
      await site.slow(0);
    }
  }
});

test('the last tap goes out at once when the phone turns to something else', async () => {
  // It may stop the page there and then, so nothing can wait for an answer any more.
  const page = await open(await phone('his'), '/today');
  const sent = [];
  let answer;
  const answered = new Promise((resolve) => { answer = resolve; });
  await page.route('**/api/mark', async (route) => {
    sent.push(route.request().postDataJSON().on);
    await answered;
    await route.continue();
  });
  await colour(page).click();
  await colour(page).click();
  await becomes(() => String(sent), 'true');
  await turn(page, 'hidden');
  await becomes(() => String(sent), 'true,false');
  answer();
  await page.unrouteAll({ behavior: 'wait' });
  await becomes(async () => (await marksOf('his')).done, false);
});

test('a failed save says so next to what was tapped, and puts it back', async () => {
  const context = await phone('his', { viewport: { width: 390, height: 480 } });
  const page = await open(context, '/today');
  const step = page.locator('.step, .thing', { has: tick(page, 'move') });
  await context.setOffline(true);
  await tick(page, 'move').click();
  await expect(step.getByRole('status')).toHaveText(NOT_SAVED);
  await inSight(step.getByRole('status'));
  // The button is just above the window's lower edge, so there is no room for the message yet.
  await page.evaluate(() => {
    scrollBy({ top: document.querySelector('[data-mark=done]').getBoundingClientRect().bottom - innerHeight + 4, behavior: 'instant' });
  });
  await colour(page).click();
  await expect(answer(page)).toHaveText(NOT_SAVED);
  await inSight(answer(page));
  await isOn(colour(page), false);
  await isOn(tick(page, 'move'), false);
  await expect(page.locator('.here').first()).not.toHaveClass(/\bon\b/);

  await context.setOffline(false);
  await page.route('**/api/mark', (route) => route.fulfill({ status: 500, json: {} }));
  await colour(page).click();
  await says(page, 'Not saved. Something went wrong on the site. Try again in a few minutes.');
  await isOn(colour(page), false);

  await page.unrouteAll();
  await colour(page).click();
  await tick(page, 'move').click();
  await becomes(async () => JSON.stringify(await marksOf('his')), '{"done":true,"skin":false,"move":true,"mind":false}');
  await expect(answer(page)).toHaveText('');
  await expect(step.getByRole('status')).toHaveText('');
});

test('yesterday’s page, still open after midnight, colours in yesterday', async () => {
  await site.setNow(at('2027-01-10 23:59'));
  const page = await open(await phone('her'), '/today');
  await site.setNow(at('2027-01-11 00:01'));
  await colour(page).click();
  await becomes(async () => (await marksOf('her', 10)).done, true);
  assert.deepEqual(await marksOf('her', 11), {});
});

test('the switch puts a flower on the open page and takes it off again', async () => {
  const context = await phone('her');
  const page = await open(context, '/day/3');
  await colour(page).click();
  await becomes(async () => (await marksOf('her', 3)).done, true);
  await page.goto('/settings');
  const show = page.getByRole('switch', { name: /^Show your (flower|180 days) on the open page$/ });
  await expect(show).not.toBeChecked();
  await show.click();
  await expect(show).toBeChecked();
  await becomes(async () => JSON.stringify((await site.read('her')).open), '{"his":null,"her":[3]}');
  // The name of the drawing, or a line beside it that is only to be heard.
  const front = await open(context, '/');
  await expect(front.getByRole('img', { name: 'her180, 1 day coloured in' }).or(front.locator('.whose .her, .person.her, figure.her', { hasText: '1 day coloured in' }))).toBeVisible();

  await context.setOffline(true);
  await show.click();
  await expect(show).toBeChecked();
  await says(page, NOT_SAVED);
  await context.setOffline(false);
  await show.click();
  await becomes(async () => (await site.read('her')).open.her, null);
});

test('after the first page, the next one needs nothing but itself', async () => {
  const context = await phone('her');
  const page = await open(context, '/today');
  const loaded = () => page.evaluate(() => performance.getEntriesByType('resource').filter((file) => file.transferSize > 0).map((file) => file.name));
  // Firefox gets the two icons a moment after the page.
  if (ENGINE === 'firefox') await becomes(async () => (await loaded()).filter((name) => name.includes('/icons/')).length, 2);
  // What the solid flower takes comes last.
  await page.waitForLoadState('networkidle');
  await page.goto('/flower');
  await expect(page.getByRole('link', { name: 'Day 10, today' }).first()).toBeVisible();
  await page.waitForTimeout(500);
  // Safari always asks for the manifest again, once the page is there.
  assert.deepEqual((await loaded()).filter((name) => !name.endsWith('/manifest.json')), []);
});

// Notes

test('a note saves by itself a moment after typing', async () => {
  const context = await phone('her');
  const page = await open(context, '/today');
  await box(page).pressSequentially('A walk & <b>tea</b>');
  await saved(page);
  assert.equal(await noteOf('her'), 'A walk & <b>tea</b>');
  assert.deepEqual(await kept(page), [], 'nothing is left on the phone');
  await expect(box(await open(context, '/day/10'))).toHaveValue('A walk & <b>tea</b>');

  await box(page).press('End');
  await box(page).pressSequentially('!');
  await expect(page.getByText('Saved', { exact: true })).toBeHidden();
  await saved(page);
  assert.equal(await noteOf('her'), 'A walk & <b>tea</b>!');

  // Tapping anywhere else saves without waiting.
  const sent = page.waitForRequest('**/api/note', { timeout: 700 });
  await write(page, 'A walk');
  await sent;
  await becomes(() => noteOf('her'), 'A walk');
});

test('nothing is sent while somebody types, and one time is enough after the last key', async () => {
  const page = await (await phone('her')).newPage();
  await page.clock.install({ time: DAY_TEN });
  await page.goto('/today');
  await page.clock.pauseAt(DAY_TEN + 60_000);
  const sent = [];
  page.on('request', (request) => { if (request.url().endsWith('/api/note')) sent.push(request.postDataJSON().text); });
  for (const text of ['A', 'A w', 'A walk']) {
    await box(page).fill(text);
    await page.clock.runFor(1400);
    assert.deepEqual(sent, []);
  }
  await page.clock.runFor(200);
  await saved(page);
  await page.clock.runFor(5000);
  assert.deepEqual(sent, ['A walk']);
});

test('a note that can’t be opened says so where it would be', async () => {
  await site.account('her', PASSWORD);
  await site.sql("INSERT INTO notes (who, page, rev, sealed) VALUES ('her', 'day-10', 1, 'something else')");
  const page = await open(await phone('her'), '/today');
  await says(page, 'Something is written here, but it can’t be opened');
  const edge = (what) => page.locator(what).evaluate((e) => {
    const words = document.createRange();
    words.selectNodeContents(e);
    return words.getBoundingClientRect().left;
  });
  assert.equal(await edge('.note p:not(.pill, #hint)'), await edge('.note label'));
});

test('a note that is full says so', async () => {
  const page = await open(await phone('her'), '/today');
  await box(page).focus();
  await page.keyboard.insertText('x'.repeat(4100));
  await says(page, 'Saved. This is as long as a note can be.');
  assert.equal(await noteOf('her'), 'x'.repeat(4000));
});

test('“Saved” goes away as soon as there is something new, also where the browser has translated it', async () => {
  const page = await open(await phone('her'), '/today');
  await write(page, 'one');
  await saved(page);
  const line = page.locator('.note [role=status]');
  await line.evaluate((e) => { e.innerHTML = '<font><font>সংরক্ষিত</font></font>'; });
  await box(page).pressSequentially('!');
  assert.equal(await line.textContent(), '');
  await saved(page);
});

test('a note is saved when the page is left right after typing', async () => {
  const context = await phone('her');
  // Here a request gets away in time either way. On a slow phone only `keepalive` lets it finish.
  await context.addInitScript(() => {
    const real = window.fetch;
    window.fetch = (path, how) => {
      localStorage.setItem('asked with', JSON.stringify(how.keepalive));
      return real(path, how);
    };
  });
  const page = await open(context, '/today');
  await box(page).fill('gone in a second');
  await page.goto('about:blank');
  await becomes(() => noteOf('her'), 'gone in a second');
  await page.goto('/robots.txt');
  assert.equal(await page.evaluate(() => localStorage.getItem('asked with')), 'true');
});

test('typing on while a save is on its way loses nothing and asks nothing', async () => {
  const context = await phone('her');
  const page = await open(context, '/today');
  await site.slow(500);
  await box(page).fill('one');
  await turn(page, 'hidden'); // saves at once
  await becomes(() => noteOf('her'), 'one');
  await box(page).fill('one two');
  await saved(page);
  assert.equal(await noteOf('her'), 'one two');

  // The same, but the page is gone before the answer comes.
  await box(page).fill('one two three');
  await turn(page, 'hidden');
  await becomes(() => noteOf('her'), 'one two three');
  await box(page).fill('one two three four');
  await page.goto('about:blank');
  await site.slow(0);
  const later = await open(context, '/today');
  await expect(box(later)).toHaveValue('one two three four');
  await becomes(() => noteOf('her'), 'one two three four');
  await expect(later.getByText(TWO_COPIES)).toBeHidden();
});

test('answers that get lost don’t look like a copy from somewhere else', async () => {
  const context = await phone('her');
  const page = await open(context, '/today');
  // Each save arrives, but its answer doesn't.
  const loseAnswer = async (route) => { await route.fetch(); await route.abort(); };
  const loseSome = async (texts) => {
    await page.route('**/api/note', loseAnswer);
    for (const text of texts) {
      const lost = page.waitForEvent('requestfailed');
      await write(page, text);
      await lost;
      await says(page, NOT_SAVED_YET);
    }
    assert.equal(await noteOf('her'), texts[0], 'the later ones were meant for an older version');
    await page.unrouteAll();
  };
  await loseSome(['a', 'a walk', 'a walk and']);
  await write(page, 'a walk and tea');
  await saved(page);
  assert.equal(await noteOf('her'), 'a walk and tea');

  // The same, but the page is closed before anything gets through.
  await loseSome(['b', 'b and', 'b and c']);
  await box(page).fill('b and c and d');
  await page.close();
  const later = await open(context, '/today');
  await expect(box(later)).toHaveValue('b and c and d');
  await saved(later);
  await expect(later.getByText(TWO_COPIES)).toBeHidden();
  assert.equal(await noteOf('her'), 'b and c and d');
});

test('minutes without signal after a lost answer still ask nothing', async () => {
  const page = await (await phone('her')).newPage();
  await page.clock.install({ time: DAY_TEN });
  await page.goto('/today');
  await page.route('**/api/note', async (route) => { await route.fetch(); await route.abort(); });
  await write(page, 'a walk');
  await says(page, NOT_SAVED_YET);
  assert.equal(await noteOf('her'), 'a walk');

  // Typed on for a while, then left open. Nothing gets through.
  await page.unrouteAll();
  const tried = [];
  await page.route('**/api/note', (route) => { tried.push(route.request().postDataJSON().text); return route.abort(); });
  const tryUntil = (enough) => expect.poll(async () => { await page.clock.fastForward(10_000); return enough(); }, { intervals: [10], timeout: 10_000 }).toBe(true);
  for (let cups = 1; cups <= 25; cups++) {
    const text = `a walk and tea, ${cups}`;
    await box(page).fill(text);
    await tryUntil(() => tried.includes(text));
  }
  await tryUntil(() => tried.length > 60);

  await page.unrouteAll();
  const line = page.getByText(/^Saved$|^This note was changed/);
  await expect.poll(async () => { await page.clock.fastForward(10_000); return line.allTextContents(); }).not.toEqual([]);
  assert.deepEqual(await line.allTextContents(), ['Saved']);
  assert.equal(await noteOf('her'), 'a walk and tea, 25');
});

test('a note typed offline survives closing the page and saves later', async () => {
  const context = await phone('her');
  let page = await open(context, '/today');
  await write(page, 'typed at home');
  await saved(page);
  const other = await open(context, '/day/9');
  await context.setOffline(true);
  await write(page, 'typed on the bus');
  await write(other, 'about yesterday');
  await says(page, NOT_SAVED_YET);
  await says(other, NOT_SAVED_YET);
  // Asked before the pages close: they try once more then, and Playwright's "offline" ends with the page.
  assert.equal(await noteOf('her'), 'typed at home');
  await page.close();
  await other.close();

  // With no way through for the first, the second isn't tried: each could take 15 seconds.
  await context.setOffline(false);
  let asked = 0;
  await context.route('**/api/note', (route) => { asked++; return route.abort(); });
  page = await open(context, '/flower');
  await page.waitForTimeout(400);
  assert.equal(asked, 1);
  await context.unrouteAll();
  await page.close();

  page = await open(context, '/today');
  await expect(box(page)).toHaveValue('typed on the bus');
  await saved(page);
  assert.equal(await noteOf('her'), 'typed on the bus');
  // Any page brings in what the others left.
  await becomes(() => noteOf('her', 'day-9'), 'about yesterday');
  assert.deepEqual(await kept(page), []);
});

test('a note that couldn’t be saved is saved once the phone is online again', async () => {
  const context = await phone('her');
  const page = await open(context, '/today');
  await context.setOffline(true);
  await write(page, 'in the lift');
  await says(page, NOT_SAVED_YET);
  await context.setOffline(false);
  await saved(page);
  assert.equal(await noteOf('her'), 'in the lift');

  // Online the whole time, but the site didn't answer: it is tried again on coming back.
  await page.route('**/api/note', (route) => route.abort());
  await write(page, 'in the lift again');
  await says(page, NOT_SAVED_YET);
  const failed = page.waitForEvent('requestfailed');
  await turn(page, 'hidden');
  await failed;
  await page.unrouteAll();
  await turn(page, 'visible');
  await saved(page);
  assert.equal(await noteOf('her'), 'in the lift again');
});

test('a press right after typing hits what it was aimed at, though the message about the note moves the page', async () => {
  for (const [who, letsGo] of [['her', true], ['his', false]]) {
    const context = await phone(who);
    const page = await open(context, '/today');
    await context.route('**/api/note', (route) => route.abort());
    await box(page).fill('typed in the lift');
    const next = page.getByRole('link', { name: 'Day 11' }).last(); // below the note
    await next.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await next.boundingBox();
    await page.mouse.move(x + width / 2, y + height / 2);
    const failed = page.waitForEvent('requestfailed');
    await page.mouse.down(); // leaves the box, so the note is sent, and that has failed before the button is up again
    await failed;
    await page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }));
    const line = page.locator('.note [role=status]');
    await expect(line).toHaveText('');
    if (letsGo) {
      await page.mouse.up();
      await expect(page).toHaveURL('/day/11');
    } else {
      await expect(line).toHaveText(NOT_SAVED_YET); // it isn't kept from anyone for long
    }
  }
});

test('a phone without any room left still saves a note, and never says that it keeps it', async () => {
  const context = await phone('her');
  await context.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('No room', 'QuotaExceededError'); };
  });
  const page = await open(context, '/today');
  await write(page, 'A walk');
  await saved(page);
  await becomes(() => noteOf('her'), 'A walk');

  await context.setOffline(true);
  await write(page, 'A walk, then tea');
  await says(page, 'Not saved yet. This device has no room to keep it, so leave this page open until the site can be reached.');
  // Looking something up in another app must not load the page again, as that would lose the note.
  await turn(page, 'hidden');
  await turn(page, 'visible');
  await page.waitForTimeout(300);
  await expect(box(page)).toHaveValue('A walk, then tea');
  await context.setOffline(false);
  await becomes(() => noteOf('her'), 'A walk, then tea');

  await site.sql('DELETE FROM sessions');
  await write(page, 'A walk, tea and a book');
  await says(page, 'You’re logged out. Log in to save this. Copy what you typed first, as this device has no room to keep it.');
});

test('once there is room again, a note is kept on the phone like any other', async () => {
  const context = await phone('her');
  await context.addInitScript(() => {
    const { setItem } = Storage.prototype;
    window.full = true;
    Storage.prototype.setItem = function set(...args) {
      if (window.full) throw new DOMException('No room', 'QuotaExceededError');
      setItem.apply(this, args);
    };
  });
  const page = await open(context, '/today');
  await context.setOffline(true);
  await write(page, 'A walk');
  await says(page, 'This device has no room to keep it');
  await page.evaluate(() => { window.full = false; });
  await write(page, 'A walk, then tea');
  await says(page, NOT_SAVED_YET);
  assert.deepEqual(await kept(page), ['hh180:her:day-10']);
  await context.setOffline(false);
  await saved(page);
  assert.equal(await noteOf('her'), 'A walk, then tea');
  assert.deepEqual(await kept(page), []);
});

test('the list of notes has one that was still on the phone', async () => {
  const context = await phone('her');
  for (const [list, text] of [['/notes', 'typed on the bus'], ['/notes/january', 'typed on the train']]) {
    const page = await open(context, '/today');
    await context.setOffline(true);
    await write(page, text);
    await says(page, NOT_SAVED_YET);
    await page.close();
    await context.setOffline(false);
    await says(await open(context, list), text);
  }
});

test('two copies of a note: the person chooses which to keep', async () => {
  const [one, two] = [await open(await phone('her'), '/today'), await open(await phone('her'), '/today')];
  await write(one, 'from the phone');
  await saved(one);
  await write(two, 'from the laptop');
  await says(two, TWO_COPIES);
  await says(two, 'from the phone');
  await expect(box(two)).toHaveValue('from the laptop');
  assert.equal(await noteOf('her'), 'from the phone', 'nothing is replaced before she has chosen');
  assert.deepEqual(await two.locator('.choice button').evaluateAll((all) => all.map((e) => [e.textContent, e.className])),
    [['Keep what I typed', 'button'], ['Use the other copy', 'button quiet']]);

  // Still a choice after closing the page, and typing on doesn't decide it.
  await two.reload();
  await says(two, TWO_COPIES);
  await write(two, 'from the laptop, longer');
  await two.waitForTimeout(300);
  assert.equal(await noteOf('her'), 'from the phone');
  await press(two, 'Keep what I typed');
  await saved(two);
  await expect(two.getByText(TWO_COPIES)).toBeHidden();
  assert.equal(await noteOf('her'), 'from the laptop, longer');

  // And the other way round.
  await write(one, 'phone again');
  await says(one, TWO_COPIES);
  await press(one, 'Use the other copy');
  await expect(box(one)).toHaveValue('from the laptop, longer');
  await expect(one.getByText(TWO_COPIES)).toBeHidden();
  await expect(box(one)).toBeFocused();
  assert.deepEqual(await kept(one), []);
  await write(one, 'from the laptop, longer still');
  await saved(one);
  assert.equal(await noteOf('her'), 'from the laptop, longer still');
});

/** Keeps the script that saves away from the pages of a phone. Gives what lets it come. */
async function withoutScript(context) {
  let come;
  const wait = new Promise((done) => { come = done; });
  await context.route(/\/record\.js$/, async (route) => {
    await wait;
    await route.continue();
  });
  return come;
}

test('what is typed before the page’s script has come is saved as well', async () => {
  for (const [path, page, field] of [['/today', 'day-10', box], ['/book/opening', 'opening', (tab) => tab.locator('[data-cell]').first()]]) {
    const context = await phone('her');
    const come = await withoutScript(context);
    const tab = await context.newPage();
    await tab.goto(path, { waitUntil: 'commit' });
    await field(tab).fill('typed at once');
    come();
    await saved(tab);
    assert.equal(await noteOf('her', page), 'typed at once');
  }
});

test('a note that this device has kept isn’t replaced by what is typed before the page’s script has come', async () => {
  const context = await phone('her');
  const first = await open(context, '/today');
  await context.setOffline(true);
  await write(first, 'written on the bus');
  await says(first, NOT_SAVED_YET);
  await first.close();
  await context.setOffline(false);

  const come = await withoutScript(context);
  const page = await context.newPage();
  await page.goto('/today', { waitUntil: 'commit' });
  await box(page).fill('x');
  come();
  await expect(box(page)).toHaveValue('written on the bus');
  await saved(page);
  assert.equal(await noteOf('her'), 'written on the bus');
});

test('a note that is open in two tabs shows the same in both, and nothing typed gets lost', async () => {
  const context = await phone('her');
  const [one, two] = [await open(context, '/today'), await open(context, '/today')];
  await context.setOffline(true);
  await write(one, 'a walk');
  await says(one, NOT_SAVED_YET);
  await expect(box(two)).toHaveValue('a walk');
  await write(two, 'a walk and tea');
  await expect(box(one)).toHaveValue('a walk and tea');
  await context.setOffline(false);
  await becomes(() => noteOf('her'), 'a walk and tea');
  await Promise.all([one, two].map(async (page) => {
    await expect(page.getByText(NOT_SAVED_YET)).toBeHidden();
    await expect(box(page)).toHaveValue('a walk and tea');
  }));

  // Going back and forth between them asks nothing: both have the text that is typed on.
  for (const [page, text] of [[one, 'a walk, tea'], [two, 'a walk, tea and a book'], [one, 'a walk, tea and two books']]) {
    await write(page, text);
    await saved(page);
    assert.equal(await noteOf('her'), text);
    await Promise.all([one, two].map((each) => expect(box(each)).toHaveValue(text)));
  }
  assert.deepEqual(await kept(one), []);

  await context.setOffline(true);
  await write(two, 'only on the phone');
  await expect(box(one)).toHaveValue('only on the phone');
  await expect(one.getByText('Saved', { exact: true })).toBeHidden();
});

test('a tab that slept while another one was typed in shows that text before anything is typed over it', async () => {
  const context = await phone('her');
  await context.addInitScript(() => addEventListener('storage', (event) => event.stopImmediatePropagation(), true));
  const [one, two] = [await open(context, '/today'), await open(context, '/today')];
  await turn(two, 'hidden');
  await context.setOffline(true);
  await write(one, 'a walk');
  await says(one, NOT_SAVED_YET);
  await expect(box(two)).toHaveValue('');
  await turn(two, 'visible');
  await expect(box(two)).toHaveValue('a walk');
});

test('a tab that has just saved a note isn’t loaded again because another one has saved the same', async () => {
  const context = await phone('her');
  const [one, two] = [await open(context, '/today'), await context.newPage()];
  // The news from the other tab reaches this one late, as it does when there is much to do.
  await two.addInitScript(() => {
    const seen = new WeakSet();
    addEventListener('storage', (event) => {
      if (seen.has(event)) return;
      event.stopImmediatePropagation();
      const { key, oldValue, newValue } = event;
      const late = new StorageEvent('storage', { key, oldValue, newValue });
      seen.add(late);
      setTimeout(() => dispatchEvent(late), 200);
    }, true);
  });
  await two.goto('/today');
  await context.setOffline(true);
  await write(one, 'a walk');
  await says(one, NOT_SAVED_YET);
  await expect(box(two)).toHaveValue('a walk');
  await two.evaluate(() => dispatchEvent(new Event('online'))); // it has the note as well, and tries to send it
  await says(two, NOT_SAVED_YET);

  // Both send it at the same time, however busy the computer is.
  let sent;
  const isSent = new Promise((resolve) => { sent = resolve; });
  await one.route('**/api/note', async (route) => {
    await isSent;
    await route.continue();
  });
  await two.route('**/api/note', async (route) => {
    const response = await route.fetch();
    sent();
    await saved(one);
    await route.fulfill({ response });
  });
  await two.evaluate(() => { globalThis.isStill = true; });
  await context.setOffline(false);
  await saved(two);
  await two.waitForTimeout(600);
  assert.equal(await two.evaluate(() => globalThis.isStill), true, 'the page is still the same one');
  await saved(two);
  assert.equal(await noteOf('her'), 'a walk');
});

test('a tab that has missed what was typed in another one shows it as soon as it’s saved there', async () => {
  const context = await phone('her');
  const [one, two] = [await open(context, '/today'), await context.newPage()];
  await two.addInitScript(() => addEventListener('storage', (event) => { if (event.newValue !== null) event.stopImmediatePropagation(); }, true));
  await two.goto('/today');
  await write(one, 'a walk');
  await saved(one);
  await expect(box(two)).toHaveValue('a walk');
});

/**
 * The page at `path` is made before the site saves a note, and comes after the answer to that: as when a link is tapped
 * right after the last word, or a second tab is loading. `one` saves the note, and `two` opens the page.
 */
async function overtake(one, two, path) {
  let made;
  const isMade = new Promise((done) => { made = done; });
  await one.route('**/api/note', async (route) => {
    await isMade;
    await route.continue();
  });
  let isFirst = true;
  await two.route(`**${path}`, async (route) => {
    if (!isFirst) return route.continue();
    isFirst = false;
    const response = await route.fetch();
    made();
    await new Promise((next) => setTimeout(next, 400)); // the note is saved now, and the page before this one knows it
    return route.fulfill({ response });
  });
}

test('a page that was on its way while a note was saved has the note as well', async () => {
  const context = await phone('her');
  for (const [path, text] of [['/notes', 'a walk'], ['/notes/january', 'a walk and tea'], ['/today', 'a walk, tea and a book']]) {
    const page = await open(context, '/today');
    await overtake(page, page, path);
    await write(page, text);
    await page.goto(path);
    if (path === '/today') await expect(box(page)).toHaveValue(text);
    else await says(page, text);
    await page.close();
  }

  const [one, two] = [await open(context, '/today'), await context.newPage()];
  await overtake(one, two, '/today');
  await write(one, 'only tea');
  await two.goto('/today');
  await expect(box(two)).toHaveValue('only tea');
});

test('a page is loaded once more only if a note on it was saved meanwhile, and never more than that', async () => {
  const page = await open(await phone('her'), '/today');
  const asked = [];
  page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  const loads = (path) => asked.splice(0).filter((each) => each === path).length;
  await write(page, 'a walk');
  await saved(page);
  await page.goto('/notes');
  await page.waitForTimeout(300);
  assert.equal(loads('/notes'), 1, 'the note was there before');

  await page.goto('/today');
  await overtake(page, page, '/flower');
  await write(page, 'a walk and tea');
  await page.goto('/flower');
  await page.waitForTimeout(300);
  assert.equal(loads('/flower'), 1, 'the flower shows no notes');

  // The clock of this device has been put back since, so what was saved before seems to come later.
  await page.evaluate(() => {
    const { page, at } = JSON.parse(localStorage.getItem('hh180-saved'));
    localStorage.setItem('hh180-saved', JSON.stringify({ page, at: at + 3_600_000 }));
  });
  await page.goto('/notes');
  await page.waitForTimeout(600);
  assert.equal(loads('/notes'), 3, 'loaded, asked for again, and loaded again');
  await says(page, 'a walk and tea');
});

test('two copies of a note in two tabs: one choice is enough', async () => {
  for (const [choice, text] of [['Keep what I typed', 'on the bus'], ['Use the other copy', 'at home']]) {
    await site.sql('DELETE FROM notes');
    const context = await phone('her');
    const [one, two] = [await open(context, '/today'), await open(context, '/today')];
    await context.setOffline(true);
    await write(one, 'on the bus');
    await says(one, NOT_SAVED_YET);
    const laptop = await open(await phone('her'), '/today');
    await write(laptop, 'at home');
    await saved(laptop);
    await context.setOffline(false);
    await Promise.all([says(one, TWO_COPIES), says(two, TWO_COPIES)]);

    await press(one, choice);
    await becomes(() => noteOf('her'), text);
    await expect(two.getByText(TWO_COPIES)).toBeHidden();
    await Promise.all([one, two].map((page) => expect(box(page)).toHaveValue(text)));
    assert.deepEqual(await kept(one), []);
  }
});

test('a choice made twice, in two tabs, still saves what was typed', async () => {
  const context = await phone('her');
  await context.addInitScript(() => addEventListener('storage', (event) => event.stopImmediatePropagation(), true));
  await context.setOffline(false);
  const [one, two] = [await open(context, '/today'), await open(context, '/today')];
  await context.setOffline(true);
  await write(one, 'on the bus');
  await says(one, NOT_SAVED_YET);
  await turn(two, 'visible');
  const laptop = await open(await phone('her'), '/today');
  await write(laptop, 'at home');
  await saved(laptop);
  await context.setOffline(false);
  await Promise.all([says(one, TWO_COPIES), says(two, TWO_COPIES)]);
  for (const page of [one, two]) {
    await press(page, 'Keep what I typed');
    await saved(page);
  }
  assert.equal(await noteOf('her'), 'on the bus');
  await write(two, 'on the bus and at work');
  await saved(two);
  assert.equal(await noteOf('her'), 'on the bus and at work');
  assert.deepEqual(await kept(two), []);
});

test('a page stops saying that its note isn’t saved when another page has saved it', async () => {
  const context = await phone('her');
  const page = await open(context, '/today');
  await page.route('**/api/note', (route) => route.abort());
  await write(page, 'a walk');
  await says(page, NOT_SAVED_YET);
  await open(context, '/flower');
  await becomes(() => noteOf('her'), 'a walk');
  await expect(page.getByText(NOT_SAVED_YET)).toBeHidden();
  await expect(box(page)).toHaveValue('a walk');
});

test('a note emptied somewhere else doesn’t need a choice', async () => {
  const [one, two] = [await open(await phone('her'), '/today'), await open(await phone('her'), '/today')];
  await write(one, 'first');
  await saved(one);
  await write(one, '');
  await becomes(() => noteOf('her'), '');
  await write(two, 'second');
  await saved(two);
  assert.equal(await noteOf('her'), 'second');
});

test('the book’s fill-in page saves its lines', async () => {
  const context = await phone('her');
  const page = await open(context, '/book/opening');
  const cells = page.locator('[data-cell]');
  await cells.nth(0).fill('3 March');
  await cells.nth(2).fill('with\ta tab');
  await cells.nth(4).fill('second line');
  await saved(page);
  assert.equal(await noteOf('her', 'opening'), '3 March\t\twith a tab\n\tsecond line');
  const again = (await open(context, '/book/opening')).locator('[data-cell]');
  assert.deepEqual(await again.evaluateAll((all) => all.map((cell) => cell.value)),
    ['3 March', '', 'with a tab', '', 'second line', '', '', '', '']);

  for (const nth of [0, 2, 4]) await cells.nth(nth).fill('');
  await becomes(() => noteOf('her', 'opening'), '');
});

test('a filled-in table that is still on the phone comes back into its boxes', async () => {
  const context = await phone('her');
  const page = await open(context, '/book/opening');
  await context.setOffline(true);
  await page.locator('[data-cell]').nth(1).fill('5 days');
  await page.locator('[data-cell]').nth(6).fill('third line');
  await page.locator('[data-cell]').nth(6).blur();
  await says(page, NOT_SAVED_YET);
  await page.close();
  await context.setOffline(false);
  const again = await open(context, '/book/opening');
  assert.deepEqual(await again.locator('[data-cell]').evaluateAll((all) => all.map((cell) => cell.value)),
    ['', '5 days', '', '', '', '', 'third line', '', '']);
  await saved(again);
  assert.equal(await noteOf('her', 'opening'), '\t5 days\t\n\t\t\nthird line');
});

test('two copies of a filled-in table: the other one is shown without its empty boxes, and fits into them', async () => {
  const [one, two] = [await open(await phone('her'), '/book/opening'), await open(await phone('her'), '/book/opening')];
  for (const [nth, text] of [[0, '3 March'], [2, '5 days'], [7, 'later']]) await one.locator('[data-cell]').nth(nth).fill(text);
  await saved(one);
  await two.locator('[data-cell]').nth(4).fill('mine');
  await two.locator('[data-cell]').nth(4).blur();
  await says(two, TWO_COPIES);
  assert.equal(await two.locator('.choice blockquote').textContent(), '3 March, 5 days\nlater');
  await press(two, 'Use the other copy');
  await expect(two.locator('[data-cell]').nth(0)).toBeFocused();
  assert.deepEqual(await two.locator('[data-cell]').evaluateAll((all) => all.map((cell) => cell.value)),
    ['3 March', '', '5 days', '', '', '', '', 'later', '']);
});

test('in the fill-in table the Enter key goes to the next box', async () => {
  const page = await open(await phone('her'), '/book/opening');
  const cells = page.locator('[data-cell]');
  await cells.nth(0).click();
  await page.keyboard.type('19 Jan');
  await page.keyboard.press('Enter');
  await expect(cells.nth(1)).toBeFocused();
  await page.keyboard.type('5 days');
  await cells.nth(8).click();
  await page.keyboard.type('last');
  await page.keyboard.press('Enter');
  await expect(cells.nth(8)).not.toBeFocused();
  await saved(page);
  assert.equal(await noteOf('her', 'opening'), '19 Jan\t5 days\t\n\t\t\n\t\tlast');
});

test('boxes grow with what is written in them, so nothing is cut off', async () => {
  const long = 'Tired on the first day, a headache on the second, and fine again from the third day on.';
  const cutOff = (box) => box.evaluate((e) => Math.max(e.scrollHeight - e.clientHeight, e.scrollWidth - e.clientWidth));
  for (const old of [false, true]) {
    await site.sql('DELETE FROM notes');
    const context = await phone('her');
    // Browsers from before 2026 don't do this by themselves.
    if (old) await context.route(/\/(app|coffee)\.css$/, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replaceAll('field-sizing: content;', '') });
    });
    const page = await open(context, '/book/opening');
    const cell = page.locator('[data-cell]').nth(2);
    await cell.fill(long.slice(0, 80));
    assert.ok(await cutOff(cell) <= 0, `the table, old: ${old}`);
    await saved(page);
    await page.goto('/today');
    await write(page, `${long}\n`.repeat(12));
    assert.ok(await cutOff(box(page)) <= 0, `a note, old: ${old}`);
    await saved(page);
    for (const [path, field] of [['/today', box(page)], ['/book/opening', cell]]) {
      await page.goto(path);
      await expect(field).not.toHaveValue('');
      await expect.poll(() => cutOff(field), `${path} opened again, old: ${old}`).toBeLessThanOrEqual(0);
    }
  }
});

test('a login that has ended keeps the draft and asks to log in', async () => {
  await site.account('her', PASSWORD);
  const page = await open(await phone('her'), '/today');
  await site.sql('DELETE FROM sessions');
  await colour(page).click();
  await expect(answer(page)).toHaveText('You’re logged out. Log in to save this.');
  await isOn(colour(page), false);
  await write(page, 'typed after the login ended');
  await says(page, 'It’s kept on this device.');
  await page.locator('.note').getByRole('link', { name: 'Log in' }).click();
  await expect(page).toHaveURL('/login?to=%2Ftoday');
  await logIn(page, 'her');
  await page.waitForURL('/today');
  await expect(box(page)).toHaveValue('typed after the login ended');
  await saved(page);
  assert.equal(await noteOf('her'), 'typed after the login ended');
});

// Coming back to a page

test('going back to the flower shows the day that was just coloured in', async () => {
  const page = await open(await phone('her', { keepsPages: true, reducedMotion: 'reduce' }), '/flower');
  const [dot, cell] = ['.flower, .half, .tiles', '.chapters, .months'].map((part) => page.locator(part));
  await dot.getByRole('link', { name: 'Day 9', exact: true }).focus(); // taps on a solid flower: test/browser-solid.test.js
  await page.keyboard.press('Enter');
  await page.waitForURL('/day/9');
  await colour(page).click();
  await becomes(async () => (await marksOf('her', 9)).done, true);
  await page.goBack();
  for (const place of [dot, cell]) await expect(place.getByRole('link', { name: 'Day 9, coloured in' })).toBeVisible();
});

test('a page left open overnight shows the new day when you come back', async () => {
  const page = await (await phone('her')).newPage();
  await page.clock.install({ time: DAY_TEN });
  await page.goto('/today');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Day 10');
  await page.evaluate(() => { window.sameLoad = true; });

  await page.clock.fastForward('30:00'); // reading
  await turn(page, 'hidden');
  await page.clock.fastForward('05:00');
  await turn(page, 'visible');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.sameLoad), true, 'five minutes away changes nothing');

  await site.setNow(at('2027-01-11 07:00'));
  await turn(page, 'hidden');
  await page.clock.fastForward('11:00:00');
  await page.context().setOffline(true);
  await turn(page, 'visible');
  await page.waitForTimeout(300);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Day 10', { timeout: 1 });

  await page.context().setOffline(false);
  await turn(page, 'hidden');
  await page.clock.fastForward('11:00');
  await turn(page, 'visible');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Day 11');
});

test('coming back waits for a tap that is still on its way', async () => {
  const page = await (await phone('her')).newPage();
  await page.clock.install({ time: DAY_TEN });
  await page.goto('/today');
  await page.evaluate(() => { window.sameLoad = true; });
  let answer;
  const answered = new Promise((resolve) => { answer = resolve; });
  await page.route('**/api/mark', async (route) => {
    await answered;
    await route.continue();
  });
  await colour(page).click();
  await turn(page, 'hidden');
  await page.clock.setSystemTime(DAY_TEN + 2 * 60 * 60_000); // the phone had stopped the page
  await turn(page, 'visible');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.sameLoad), true);
  answer();
  await becomes(async () => (await marksOf('her')).done, true);
  await isOn(colour(page));

  // The next time nothing is on its way.
  await turn(page, 'hidden');
  await page.clock.setSystemTime(DAY_TEN + 4 * 60 * 60_000);
  await turn(page, 'visible');
  await page.waitForFunction(() => !window.sameLoad); // the page is a new one
  await isOn(colour(page));
});

test('coming back never throws away what is being typed', async () => {
  const page = await (await phone('her')).newPage();
  await page.clock.install({ time: DAY_TEN });
  await page.goto('/today');
  await page.route('**/api/note', (route) => route.fulfill({ status: 409, json: { text: 'from elsewhere', rev: 5 } }));
  await write(page, 'half a thought');
  await says(page, TWO_COPIES);
  await page.evaluate(() => { window.sameLoad = true; });
  await turn(page, 'hidden');
  await page.clock.fastForward('02:00:00');
  await turn(page, 'visible');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.sameLoad), true);
  await says(page, TWO_COPIES);
  await expect(box(page)).toHaveValue('half a thought');
});

test('coming back never throws away what is typed while the page is being renewed', async () => {
  const page = await (await phone('her')).newPage();
  await page.clock.install({ time: DAY_TEN });
  await page.goto('/today');
  await page.evaluate(() => { window.sameLoad = true; });
  let arrive;
  const onItsWay = new Promise((resolve) => { arrive = resolve; });
  await page.route('**/today', async (route) => {
    await onItsWay;
    await route.continue();
  });
  await turn(page, 'hidden');
  await page.clock.fastForward('02:00:00');
  const asked = page.waitForRequest('**/today');
  await turn(page, 'visible');
  await asked;
  await box(page).fill('half a thought');
  arrive();
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.sameLoad), true);
  await expect(box(page)).toHaveValue('half a thought');
});
