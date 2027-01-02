// Water, how somebody feels, their own rituals, the notebook, the companion and the reminders, in a real browser. With
// LOOK=dahlia or LOOK=coffee all of it is done in another look.

import assert from 'node:assert/strict';
import { becomes, box, colour, expect, isOn, LAPTOP, NOT_SAVED, open, phone, press, saved, says, site, STILL, test, turn } from './browser.js';
import { at } from './helpers.js';

const part = (page, name) => page.locator(`[data-part=${name}]`);
const drunk = (page) => part(page, 'water').locator('.drunk');
/** What the site has, as a second phone of the same person shows it. */
const elsewhere = async (who, path) => open(await phone(who), path);
const both = (page, name) => page.getByRole('button', { name }).click();

// The start and the pauses

test('one tap starts somebody’s 180 days, and the day is open', async () => {
  const context = await phone('her', { start: null });
  const page = await open(context, '/today');
  await expect(page.getByText(/opens here on Friday 15.January/)).toBeVisible();
  await expect(colour(page)).toHaveCount(0);
  await press(page, 'Start today');
  await expect(colour(page)).toHaveText(/Colour in Day.1\s*Coloured/);
  await expect(page.getByText('Sunday 10').first()).toBeVisible();
  await colour(page).click();
  await isOn(colour(page));
  await expect(colour(await elsewhere('her', '/day/1'))).toHaveAttribute('aria-pressed', 'true');
  await expect(colour(await elsewhere('her', '/day/2'))).toHaveCount(0);
});

test('another day can be Day 1: one that has been, or one that is to come', async () => {
  const context = await phone('his', { start: null });
  const page = await open(context, '/today');
  await page.getByText('Choose another day').click();
  await page.getByLabel('Which day is your Day 1?').fill('2027-01-04');
  await press(page, 'Set Day 1');
  await expect(page.getByText('his title 7', { exact: true })).toBeVisible();
  await colour(page).click();
  await isOn(colour(page));

  await page.goto('/plan');
  await expect(page.getByText('Day 7 of 180')).toBeVisible();
  await page.getByLabel('Which day is your Day 1?').fill('2027-01-12');
  await press(page, 'Set Day 1');
  await says(page, 'You’ve recorded something for Day 7 already, so Day 1 has to be early enough for that.');
  await colour(await open(context, '/day/7')).click();
  await becomes(async () => (await open(context, '/day/7')).locator('[data-mark=done]').getAttribute('aria-pressed'), 'false');
  await press(page, 'Set Day 1');
  await expect(page.getByText(/^2 days/).first()).toBeVisible();
  await expect(page.getByText(/Day.1 opens here on Tuesday 12.January\./)).toBeVisible();
});

test('a pause of several days holds the day that waits, and somebody can go on sooner', async () => {
  const context = await phone('her');
  const page = await open(context, '/today');
  await page.getByRole('link', { name: 'Pause for some days' }).click();
  await expect(page.getByText('Nothing is recorded for Day 10 yet, so the pause begins today, and Day 10 waits.')).toBeVisible();
  await page.getByLabel('For how long?').selectOption({ label: '5 days' });
  await press(page, 'Pause');
  await expect(page.getByText(/Day.10 waits for you\./).first()).toBeVisible();
  await expect(page.getByText(/goes on by itself on Friday 15.January/)).toBeVisible();
  await expect(colour(page)).toHaveCount(0);

  await site.setNow(at('2027-01-13 09:00'));
  await page.reload();
  await expect(page.getByText(/Day.10 waits for you\./).first()).toBeVisible();
  await press(page, 'Go on today');
  await expect(page.getByText('her title 10', { exact: true })).toBeVisible();
  await expect(page.getByText('Wednesday 13').first()).toBeVisible();
  await colour(page).click();
  await isOn(colour(page));
  await site.setNow(at('2027-01-14 09:00'));
  await page.goto('/today');
  await expect(page.getByText('her title 11', { exact: true })).toBeVisible();
});

test('before the start and in a pause nothing lies on top of anything else, on a phone and on a laptop', async () => {
  for (const [who, start, pause] of [['his', null], ['her', 14], ['her', 1, 4]]) for (const size of [{}, LAPTOP]) {
    await site.clear();
    const context = await phone(who, { start, ...STILL, ...size });
    if (pause) await context.request.post('/api/course', { data: { pause }, headers: { Origin: site.url } });
    const page = await open(context, '/today');
    const hidden = await page.evaluate(() => {
      for (const one of document.querySelectorAll('details.adding')) one.open = true;
      const right = document.documentElement.clientWidth;
      return [...document.querySelectorAll('main :is(h1, h2, p, button, summary)')].filter((one) => {
        one.scrollIntoView({ block: 'center' });
        const range = document.createRange();
        range.selectNodeContents(one);
        const [box] = [...range.getClientRects()].filter(({ width, height }) => width > 2 && height > 2);
        if (!box) return false;
        const there = document.elementFromPoint(box.left + Math.min(8, box.width / 2), box.top + box.height / 2);
        return box.left < 4 || box.right > right || !(one.contains(there) || there?.contains(one) || there?.closest('.wheel')); // the empty petals behind the letters
      }).map((one) => one.textContent.trim().slice(0, 60));
    });
    assert.deepEqual(hidden, [], `${who} ${start} ${pause} ${JSON.stringify(size)}`);
  }
});

// Water

test('a tap adds a glass, and Undo takes the last one back', async () => {
  const page = await open(await phone('her'), '/today');
  await expect(drunk(page)).toHaveText('0 of 3 litres');
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
  for (let i = 0; i < 3; i++) await press(page, 'Add a glass'); // without waiting for the site
  await expect(drunk(page)).toHaveText('0.75 of 3 litres');
  await part(page, 'water').getByRole('button', { name: 'Undo' }).click();
  await expect(drunk(page)).toHaveText('0.5 of 3 litres');
  await expect(drunk(await elsewhere('her', '/day/10'))).toHaveText('0.5 of 3 litres');
  await expect(drunk(await elsewhere('his', '/today'))).toHaveText('0 of 3 litres');
});

test('two taps in quick succession both count, also when the answer to the first comes between them', async () => {
  const page = await open(await phone('her', { isMobile: false, hasTouch: false }), '/today');
  await page.getByRole('button', { name: 'Add a glass' }).hover();
  const came = page.waitForResponse('**/api/water');
  await page.mouse.down();
  await page.mouse.up();
  await came;
  await page.mouse.down();
  await page.waitForTimeout(300);
  await page.mouse.up();
  await expect(drunk(page)).toHaveText('0.5 of 3 litres');
});

test('a button also counts when the answer to the one before it comes while the space bar is down', async () => {
  const page = await open(await phone('her', { isMobile: false, hasTouch: false }), '/today');
  let answer;
  const answered = new Promise((done) => { answer = done; });
  await page.route('**/api/water', async (route) => {
    await answered;
    await route.continue();
  }, { times: 1 });
  await page.getByRole('button', { name: 'Add a glass' }).focus();
  await page.keyboard.press('Space');
  await page.keyboard.down('Space');
  const came = page.waitForResponse('**/api/water');
  answer();
  await came;
  await page.waitForTimeout(300);
  await page.keyboard.up('Space');
  await expect(drunk(page)).toHaveText('0.5 of 3 litres');
});

test('a glass counts once, also if the answer got lost', async () => {
  const page = await open(await phone('his'), '/today');
  await page.route('**/api/water', async (route) => {
    await route.fetch();
    await route.abort();
  }, { times: 1 });
  await press(page, 'Add a glass');
  await says(page, NOT_SAVED);
  await expect(drunk(page)).toHaveText('0 of 3 litres');
  await press(page, 'Add a glass');
  await expect(drunk(page)).toHaveText('0.25 of 3 litres');
  await expect(page.getByText(NOT_SAVED)).toHaveCount(0);
  await expect(drunk(await elsewhere('his', '/today'))).toHaveText('0.25 of 3 litres');
});

test('the page about water has every glass, takes any amount, and keeps a goal', async () => {
  const page = await open(await phone('her'), '/water');
  await press(page, 'Add a glass');
  await page.getByLabel('Another amount, in ml').fill('330');
  await press(page, 'Add');
  await says(page, 'Added');
  await expect(page.getByLabel('Another amount, in ml')).toHaveValue('');
  await expect(drunk(page)).toHaveText('0.58 of 3 litres');
  await expect(page.locator('.log li')).toHaveText([/^20:00 330 ml/, /^20:00 250 ml/]);
  await both(page, 'Take back 250 ml, 20:00');
  await expect(page.locator('.log li')).toHaveText([/^20:00 330 ml/]);

  await page.getByLabel('Your glass, in ml').fill('200');
  await page.getByLabel('Your goal for a day, in ml').fill('2000');
  await page.locator('[data-daily=amounts]').getByRole('button', { name: 'Save' }).click();
  await saved(page);
  await expect(drunk(page)).toHaveText('0.33 of 2 litres');
  await press(page, 'Add a glass');
  await expect(drunk(page)).toHaveText('0.53 of 2 litres');
});

test('the times of the reminders can be changed', async () => {
  const page = await open(await phone('his'), '/water');
  await says(page, '10 times a day');
  await page.getByText('Change the times').click();
  await page.getByLabel('First').fill('09:00');
  await page.getByLabel('Last').fill('21:00');
  await page.getByLabel('How many a day').fill('5');
  await page.locator('[data-daily=times]').getByRole('button', { name: 'Save' }).click();
  await says(page, '5 times a day');
  await expect(page.locator('.times li')).toHaveText(['9:00', '12:00', '15:00', '18:00', '21:00']);
  await expect((await elsewhere('his', '/water')).locator('.times li')).toHaveCount(5);
  await expect((await elsewhere('her', '/water')).locator('.times li')).toHaveCount(10);
});

// How somebody feels, and private questions

test('one face at a time says how somebody feels, and a second tap takes it back', async () => {
  const page = await open(await phone('her'), '/day/9');
  const face = (name) => part(page, 'mood').getByRole('button', { name });
  await face('Low').click();
  await face('Good').click();
  await isOn(face('Good'));
  await isOn(face('Low'), false);
  await expect(part(page, 'mood')).not.toHaveAttribute('aria-busy');
  await page.reload();
  await isOn(face('Good'));
  await face('Good').click();
  await expect(part(page, 'mood')).not.toHaveAttribute('aria-busy');
  await page.reload();
  await isOn(face('Good'), false);
});

test('the questions of a book are folded away, and count the days since the last time', async () => {
  const page = await open(await phone('her'), '/day/3');
  const yes = page.getByRole('group', { name: 'Did it start to rain?' }).getByRole('button', { name: 'Yes' });
  await expect(yes).toBeHidden();
  await page.getByText('Weather notes').click();
  await yes.click();
  await isOn(yes);
  await expect(part(page, 'answers')).not.toHaveAttribute('aria-busy');
  await page.goto('/day/10');
  await page.getByText('Weather notes').click();
  await yes.click();
  await says(page, '7 days after the one before');
  await expect((await elsewhere('his', '/day/10')).getByText('Weather notes')).toHaveCount(0);
});

// Rituals

test('somebody’s own rituals are there every day, and one that is taken away can come back', async () => {
  const page = await open(await phone('his'), '/today');
  await page.getByText('Add a ritual').click();
  const field = page.locator('[data-daily=ritual]').getByRole('textbox');
  await field.fill('Tea before the phone');
  await page.locator('[data-daily=ritual] select').selectOption({ label: 'Morning' });
  await field.press('Enter');
  await says(page, 'Added');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  const tick = page.getByRole('button', { name: 'Done: Tea before the phone' });
  await tick.click();
  await isOn(tick);
  await says(page, '1 of 1 done');
  await expect(part(page, 'rituals')).not.toHaveAttribute('aria-busy');

  const other = await elsewhere('his', '/day/9');
  await expect(other.getByRole('button', { name: 'Done: Tea before the phone' })).toHaveCount(0);
  await site.setNow(at('2027-01-11 08:00'));
  await other.goto('/today');
  await isOn(other.getByRole('button', { name: 'Done: Tea before the phone' }), false);

  await both(other, 'Take away: Tea before the phone');
  await says(other, '“Tea before the phone” is gone from this day on.');
  await expect(other.getByRole('button', { name: 'Done: Tea before the phone' })).toHaveCount(0);
  await press(other, 'Undo');
  await expect(other.getByRole('button', { name: 'Done: Tea before the phone' })).toBeVisible();
  await page.goto('/day/10');
  await isOn(tick);
});

test('after a tap with the keyboard the focus stays on that button', async () => {
  const page = await open(await phone('her'), '/today');
  const add = page.getByRole('button', { name: 'Add a glass' });
  await add.focus();
  await page.keyboard.press('Enter');
  await expect(drunk(page)).toHaveText('0.25 of 3 litres');
  await expect(add).toBeFocused();
});

test('the timer runs in this page, nudges every five minutes, and says how long it was', async () => {
  const page = await (await phone('her')).newPage();
  await page.addInitScript(() => { globalThis.nudges = 0; navigator.vibrate = () => { globalThis.nudges += 1; return true; }; });
  await page.clock.install({ time: new Date(at('2027-01-10 20:00')) });
  await page.goto('/today');
  await press(page, 'Start a timer');
  await page.clock.runFor(61_000);
  await expect(page.getByRole('timer')).toHaveText('1:01');
  await page.clock.runFor(10 * 60_000);
  await expect(page.getByRole('timer')).toHaveText('11:01');
  assert.equal(await page.evaluate(() => globalThis.nudges), 2);
  await press(page, 'Stop the timer');
  await says(page, 'That was 11 minutes.');
  await expect(page.getByRole('timer')).toBeHidden();
});

// Days in a row

test('the days in a row change with the day that is coloured in', async () => {
  const page = await open(await phone('his'), '/day/9');
  await colour(page).click();
  await isOn(colour(page));
  await page.goto('/day/10');
  await expect(page.locator('.run')).toBeHidden();
  await colour(page).click();
  await says(page, '2 days in a row');
  await colour(page).click();
  await expect(page.locator('.run')).toBeHidden();
});

// What comes back from somewhere else

test('a page that is looked at again shows what was written down elsewhere', async () => {
  const page = await open(await phone('her'), '/today');
  await press(await elsewhere('her', '/water'), 'Add a glass');
  await turn(page, 'hidden');
  await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 3_600_000; });
  await turn(page, 'visible');
  await expect(drunk(page)).toHaveText('0.25 of 3 litres');
});

// Notebook

const field = (page, name) => page.locator('[data-daily=page]').getByLabel(name);

test('either of them can stop sharing, in the settings or where both are shown', async () => {
  const hers = await open(await phone('her'), '/today');
  await colour(hers).click();
  await isOn(colour(hers));
  // One window for him throughout: many at once, each with two solid flowers, are too much without a graphics card.
  const his = await elsewhere('his', '/together');
  const hersThere = async () => (await his.reload(), his.locator('.each.her'));
  await expect(his.locator('.each.her')).toContainText('1 day coloured in');
  await hers.goto('/settings');
  const share = (page) => page.getByRole('switch', { name: 'Share your progress with his180' });
  await expect(share(hers)).toBeChecked();
  await share(hers).click();
  await expect(share(hers)).not.toBeChecked();
  await becomes(async () => (await hersThere()).locator('.facts').count(), 0);
  await expect(await hersThere()).toHaveText('her180 isn’t sharing at the moment.');
  await hers.goto('/together');
  await share(hers).click();
  await expect(share(hers)).toBeChecked();
  await becomes(async () => (await hersThere()).locator('.facts').count(), 1);
  await expect(await hersThere()).toContainText('1 day coloured in');
});

test('her cycle: a tap says that a period started, and another that it’s over', async () => {
  const page = await open(await phone('her'), '/today');
  await page.locator('summary', { hasText: 'Your cycle' }).click();
  await press(page, 'It started today');
  await expect(part(page, 'cycle')).toContainText('Day 1 of your period');
  await press(page, 'It ended today');
  await part(page, 'cycle').getByRole('button', { name: 'Medium' }).first().click();
  await expect(part(page, 'cycle').getByRole('button', { name: 'Medium' }).first()).toHaveAttribute('aria-pressed', 'true');
  const other = await elsewhere('her', '/cycle');
  await expect(part(other, 'cycle').locator('.spans')).toHaveText(/10 January\s*1 day/);
  await other.getByRole('button', { name: 'Take away: 10 January' }).click();
  await expect(part(other, 'cycle')).toContainText('Nothing is written down yet');
  await other.getByRole('button', { name: 'Undo' }).click();
  await expect(part(other, 'cycle')).toContainText('Day 1 of your period');
});

test('her cycle also counts before Day 1', async () => {
  await site.setNow(at('2026-12-31 20:00'));
  const page = await open(await phone('her'), '/cycle');
  await press(page, 'It started today');
  await expect(part(page, 'cycle')).toContainText('Day 1 of your period');
  await page.reload();
  await expect(part(page, 'cycle')).toContainText('Day 1 of your period');
});

test('an earlier period is written down with its dates, and usual lengths can be set', async () => {
  const page = await open(await phone('her'), '/cycle');
  await page.getByLabel('Started').fill('2026-12-14');
  await page.getByLabel('Ended, if you know it').fill('2026-12-12');
  await press(page, 'Write it down');
  await says(page, 'The end comes after the start, and a period is two weeks long at most.');
  await page.getByLabel('Ended, if you know it').fill('2026-12-18');
  await press(page, 'Write it down');
  await says(page, 'Written down');
  await expect(part(page, 'cycle')).toContainText('14 to 18 December 2026');
  await expect(page.getByLabel('Started')).toHaveValue('');
  await page.getByLabel('Started').fill('2026-12-16');
  await press(page, 'Write it down');
  await says(page, 'One that you wrote down is on these days already.');
  await page.getByLabel('From start to start, in days').fill('31');
  await page.locator('[data-daily=lengths]').getByRole('button', { name: 'Save' }).click();
  await expect(part(page, 'cycle')).toContainText('Thursday 14 January');
});

test('a page of the notebook is written, found, changed and thrown away', async () => {
  const page = await open(await phone('her'), '/notebook');
  await says(page, 'Nothing here yet.');
  await page.getByRole('link', { name: 'New page' }).click();
  await field(page, 'Title').fill('Lentil <soup>');
  await field(page, 'Text').fill('Red lentils.\n\nCumin at the end.');
  await field(page, 'Topic').fill('Kitchen');
  await press(page, 'Save');
  await page.waitForURL('/notebook');
  await page.getByLabel('Look for words').fill('cumin LENTILS');
  await press(page, 'Search');
  await page.getByRole('link', { name: 'Lentil <soup>' }).click();
  await expect(field(page, 'Text')).toHaveValue('Red lentils.\n\nCumin at the end.');
  await field(page, 'Title').fill('Soup');
  await press(page, 'Save');
  await page.waitForURL('/notebook');
  assert.equal(await page.locator('.titles li').count(), 1);
  await expect((await elsewhere('his', '/notebook')).locator('.titles li')).toHaveCount(0);

  await page.getByRole('link', { name: 'Soup' }).click();
  await both(page, 'Throw this page away');
  await page.waitForTimeout(700); // the second half of a double tap isn't an answer
  await both(page, 'Throw it away for good');
  await page.waitForURL('/notebook');
  await says(page, 'Nothing here yet.');
});

test('a double tap doesn’t throw a page away', async () => {
  const page = await open(await phone('his'), '/notebook/new');
  await field(page, 'Title').fill('Keep me');
  await press(page, 'Save');
  await page.waitForURL('/notebook');
  await page.getByRole('link', { name: 'Keep me' }).click();
  await page.locator('[data-do=away]').dblclick();
  await page.waitForTimeout(300);
  assert.match(page.url(), /\/notebook\/\w+$/);
  await expect((await elsewhere('his', '/notebook')).locator('.titles li')).toHaveCount(1);
});

test('nobody loses a page that was changed in two places, or that wasn’t saved yet', async () => {
  const page = await open(await phone('her'), '/notebook/new');
  await field(page, 'Title').fill('List');
  await field(page, 'Text').fill('one');
  await press(page, 'Save');
  await page.waitForURL('/notebook');
  await page.getByRole('link', { name: 'List' }).click();
  const other = await elsewhere('her', new URL(page.url()).pathname);
  await field(other, 'Text').fill('one, two');
  await press(other, 'Save');
  await other.waitForURL('/notebook');

  await field(page, 'Text').fill('one, three');
  await press(page, 'Save');
  await says(page, 'This page was changed somewhere else too.');
  await expect(page.getByRole('link', { name: 'Open that one' })).toBeVisible();
  const asked = page.waitForEvent('dialog');
  const leaving = page.getByRole('link', { name: 'Back to all pages' }).click().catch(() => {});
  const dialog = await asked;
  assert.equal(dialog.type(), 'beforeunload');
  await dialog.dismiss();
  await leaving;
  await expect(field(page, 'Text')).toHaveValue('one, three');
  await press(page, 'Save');
  await page.waitForURL('/notebook');
  await says(page, 'one, three');
});

// Companion

test('the companion answers, does what it offers after a tap, and forgets a conversation', async () => {
  await site.outside({ reply: 'Begin with one glass.\nThen another.', actions: [{ type: 'log_water', ml: 300 }, { type: 'add_ritual', title: 'Fill the bottle', time: 'morning' }] });
  const page = await open(await phone('his'), '/companion');
  await page.getByLabel('What’s on your mind?').fill('How do I <begin>?');
  await press(page, 'Ask');
  await page.waitForURL(/\/companion\/\w+$/);
  await says(page, 'How do I <begin>?');
  await says(page, 'Begin with one glass.');
  await press(page, 'Write down 300 ml of water');
  await says(page, 'Done: Write down 300 ml of water');
  await expect(page.getByRole('button', { name: 'Write down 300 ml of water' })).toHaveCount(0);

  await site.outside({ reply: 'Yes, that is enough.' });
  await page.getByLabel('Your next question').fill('Is that enough?');
  await press(page, 'Ask');
  await says(page, 'Yes, that is enough.');
  await expect(page.getByLabel('Your next question')).toHaveValue('');
  await expect(page.locator('.turn')).toHaveCount(2);
  // An answer begins where the box for the next question does, so nothing beside it takes its room.
  const left = (what) => page.locator(what).first().evaluate((e) => Math.round(e.getBoundingClientRect().left));
  assert.equal(await left('.turn .written'), await left('#ask'));
  await expect(page.getByRole('button', { name: 'Add “Fill the bottle” to your rituals' })).toBeVisible();
  const [{ body }] = await site.outside({ reply: '-' });
  assert.deepEqual(body.contents.map(({ parts: [{ text }] }) => text), ['How do I <begin>?', 'Begin with one glass.\nThen another.', 'Is that enough?']);

  const today = await elsewhere('his', '/today');
  await expect(drunk(today)).toHaveText('0.3 of 3 litres');
  await expect(part(today, 'rituals').getByText('Fill the bottle')).toHaveCount(0);
  await expect((await elsewhere('her', '/companion')).getByText('How do I <begin>?')).toHaveCount(0);

  await both(page, 'Throw this one away');
  await page.waitForTimeout(700);
  await both(page, 'Throw it away for good');
  await page.waitForURL('/companion');
  await expect(page.getByText('How do I <begin>?')).toHaveCount(0);
  await site.outside();
});

test('a question that got no answer is still there to be asked again', async () => {
  await site.outside({ reply: 'Here I am.' });
  const page = await open(await phone('her'), '/companion');
  await page.route('**/api/ask', (route) => route.fulfill({ status: 424, json: { why: 'busy' } }), { times: 1 });
  await page.getByLabel('What’s on your mind?').fill('Hello?');
  await press(page, 'Ask');
  await says(page, 'It has been asked too often for now. Try again in a while.');
  await expect(page.getByLabel('What’s on your mind?')).toHaveValue('Hello?');
  await press(page, 'Ask');
  await says(page, 'Here I am.');
  await site.outside();
});

test('what the companion may know is a switch, and without a key the page says what to do', async () => {
  await site.outside({ reply: 'Good.' });
  const page = await open(await phone('her'), '/companion');
  const share = page.getByRole('switch', { name: 'Let it know about your day' });
  await expect(share).not.toBeChecked();
  await share.click();
  await expect(share).toBeChecked();
  await expect((await elsewhere('her', '/companion')).getByRole('switch')).toBeChecked();
  await site.outside();
  await page.reload();
  await says(page, 'The companion isn’t switched on yet.');
  await expect(page.getByLabel('What’s on your mind?')).toHaveCount(0);
});

// Reminders

const reminders = (page) => page.locator('[data-do=remind]');

/** What the browser asks its maker's servers for, which no test can reach: an address for this device. */
const addressed = (context) => context.addInitScript(() => {
  let now = null;
  Object.assign(PushManager.prototype, {
    async subscribe() {
      const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
      const encode = (bytes) => new Uint8Array(bytes).toBase64({ alphabet: 'base64url', omitPadding: true });
      const keys = { p256dh: encode(await crypto.subtle.exportKey('raw', pair.publicKey)), auth: encode(crypto.getRandomValues(new Uint8Array(16))) };
      const endpoint = `https://push.example/${crypto.randomUUID()}`;
      now = { endpoint, toJSON: () => ({ endpoint, keys }), unsubscribe: async () => { now = null; return true; } };
      return now;
    },
    async getSubscription() { return now; },
  });
});

test('reminders are switched on and off for one device', async () => {
  await site.outside();
  const context = await phone('his', { permissions: ['notifications'] });
  await addressed(context);
  const page = await open(context, '/water');
  await press(page, 'Turn on for this device');
  await says(page, 'Reminders are on. A first one is on its way to this device.');
  await expect(reminders(page)).toHaveText('Turn off for this device');
  await isOn(reminders(page));
  assert.deepEqual((await site.outside()).map(({ to }) => new URL(to).host), ['push.example']);
  await becomes(async () => (await site.sql('SELECT count(*) AS n FROM pushes'))[0].n, 1);

  await press(page, 'Turn off for this device');
  await says(page, 'Reminders are off on this device.');
  await isOn(reminders(page), false);
  await becomes(async () => (await site.sql('SELECT count(*) AS n FROM pushes'))[0].n, 0);
}, 'chromium');

test('a reminder shows up while the site is closed, and a tap on it writes a glass down', async () => {
  await site.outside();
  const context = await phone('her', { keepsPages: true, permissions: ['notifications'] });
  await addressed(context);
  const page = await open(context, '/water');
  const session = await context.newCDPSession(page);
  const known = new Promise((resolve) => {
    session.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => registrations[0] && resolve(registrations[0].registrationId));
  });
  await session.send('ServiceWorker.enable');
  await press(page, 'Turn on for this device');
  await says(page, 'Reminders are on. A first one is on its way to this device.');
  const [worker] = context.serviceWorkers();
  assert.equal(new URL(worker.url()).pathname, '/reminders.js');

  const message = { title: 'Time for a glass of water', body: 'The next one is at 21:30.', who: 'her', log: true };
  await session.send('ServiceWorker.deliverPushMessage', { origin: site.url, registrationId: await known, data: JSON.stringify(message) });
  const shown = () => worker.evaluate(async () => (await registration.getNotifications()).map(({ title, body, actions, tag }) => ({ title, body, actions: actions.map(({ action }) => action), tag })));
  await becomes(async () => JSON.stringify(await shown()), JSON.stringify([{ title: message.title, body: message.body, actions: ['drink'], tag: 'water' }]));

  // Nobody can tap on a notification in a test, so the worker hears of one that wasn't there.
  const tap = (action) => worker.evaluate(async (action) => {
    const [notification] = await registration.getNotifications();
    const event = new NotificationEvent('notificationclick', { notification, action });
    let done;
    event.waitUntil = (promise) => { done = promise; };
    dispatchEvent(event);
    await done;
  }, action);
  await tap('drink');
  await expect(drunk(page)).toHaveText('0.25 of 3 litres');
  assert.deepEqual(await shown(), []);
}, 'chromium');

test('whoever logs out isn’t reminded any more', async () => {
  await site.outside();
  const context = await phone('his', { permissions: ['notifications'] });
  await addressed(context);
  const page = await open(context, '/water');
  await press(page, 'Turn on for this device');
  await says(page, 'Reminders are on.');
  await page.goto('/settings');
  await press(page, 'Log out');
  await page.waitForURL('/');
  await becomes(async () => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 0);
  await site.outside();
  await site.setNow(at('2027-01-10 21:30'));
  assert.equal((await page.request.get('/clock')).status(), 200);
  assert.deepEqual(await site.outside(), []);
}, 'chromium');

test('a browser that can’t remind anybody says so', async () => {
  const context = await phone('his');
  await context.addInitScript(() => { delete globalThis.PushManager; });
  const page = await open(context, '/water');
  await says(page, 'This browser can’t show reminders.');
  await expect(reminders(page)).toBeHidden();
});

test('on an iPhone the page says that the site has to be on the Home Screen', async () => {
  const context = await phone('her');
  await context.addInitScript(() => {
    delete globalThis.PushManager;
    Object.defineProperty(navigator, 'standalone', { value: false, configurable: true });
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true });
  });
  const page = await open(context, '/water');
  await says(page, 'On an iPhone or iPad, reminders only work from the Home Screen.');
});

/** What the Android app puts into its window, see apps/android. It notes down what it's asked for. */
const inApp = (context, answer) => context.addInitScript((detail) => {
  delete globalThis.PushManager; // there is none in an app
  const kept = (name, value) => (value === undefined ? sessionStorage.getItem(name) : sessionStorage.setItem(name, value));
  globalThis.HolyGlowUp = {
    reminders: (who) => (kept('who') === who ? 'on' : 'off'),
    remind: (plan) => {
      if (detail === 'on') { kept('who', JSON.parse(plan).who); kept('plan', plan); }
      setTimeout(() => dispatchEvent(new CustomEvent('app-reminders', { detail })));
    },
    plan: (plan) => kept('plan', plan),
    stopReminders: () => sessionStorage.clear(),
  };
}, answer);
const plannedIn = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('plan')));

test('in the Android app the reminders come from the app itself', async () => {
  const context = await phone('his');
  await inApp(context, 'on');
  const page = await open(context, '/water');
  await expect(page.locator('[data-browser]')).toBeHidden();
  await press(page, 'Turn on for this device');
  await says(page, 'Reminders are on.');
  await expect(reminders(page)).toHaveText('Turn off for this device');
  const { who, times } = await plannedIn(page);
  assert.deepEqual([who, times.length], ['his', 10]);

  await page.reload();
  await expect(reminders(page)).toHaveText('Turn off for this device');
  await page.getByText('Change the times').click();
  await page.getByLabel('How many a day').fill('4');
  await page.locator('[data-daily=times]').getByRole('button', { name: 'Save' }).click();
  await becomes(async () => (await plannedIn(page)).times.length, 4);

  await press(page, 'Turn off for this device');
  await says(page, 'Reminders are off on this device.');
  assert.equal(await plannedIn(page), null);
});

test('where the phone shows nothing of the Android app, the page says what to do', async () => {
  const context = await phone('her');
  await inApp(context, 'settings');
  const page = await open(context, '/water');
  await press(page, 'Turn on for this device');
  await says(page, 'Allow notifications for Holy Glow Up in the settings that have opened');
  await isOn(reminders(page), false);
});

test('the settings offer the Android app, but not inside it', async () => {
  const offer = (page) => page.getByRole('link', { name: 'Get the Android app' });
  const page = await open(await phone('his'), '/settings');
  await expect(offer(page)).toHaveAttribute('href', '/holy-glow-up.apk');
  const response = await page.request.get('/holy-glow-up.apk');
  assert.equal(response.headers()['content-type'], 'application/vnd.android.package-archive');
  const context = await phone('his');
  await inApp(context, 'on');
  await expect(offer(await open(context, '/settings'))).toBeHidden();
});

test('logging out ends the reminders of the Android app', async () => {
  const context = await phone('her');
  await inApp(context, 'on');
  const page = await open(context, '/water');
  await press(page, 'Turn on for this device');
  await says(page, 'Reminders are on.');
  await page.goto('/settings');
  await press(page, 'Log out');
  await page.waitForURL('/');
  assert.equal(await plannedIn(page), null);
});

test('the settings lead to the reminders', async () => {
  const page = await open(await phone('his'), '/settings');
  await page.getByRole('link', { name: 'Set up reminders' }).click();
  await page.waitForURL('/water#reminders');
  await expect(page.getByRole('heading', { name: 'Reminders' })).toBeVisible();
});

test('a note and a glass on the same page are both saved', async () => {
  const page = await open(await phone('her'), '/today');
  await box(page).fill('Slept well');
  await press(page, 'Add a glass');
  await expect(drunk(page)).toHaveText('0.25 of 3 litres');
  await expect(box(page)).toHaveValue('Slept well');
  await becomes(async () => (await site.read('her', 'day-10')).note.text, 'Slept well');
});
