// What a person keeps about a day besides its colour and its note: water, how they feel, their own rituals, and the
// private questions of her book. All of it is sealed, and nobody else gets to see it.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { at, startApi } from './helpers.js';
import { assertSound, tagsOf, textOf } from './html.js';

let api;
let his;
let her;
const DAY_TEN = at('2027-01-10 12:00');
const LOOKS = { garden: '', dahlia: '; hh180-style=dahlia', coffee: '; hh180-style=coffee' };

before(async () => { api = await startApi({ now: DAY_TEN }); });
beforeEach(async () => {
  await api.clear();
  await api.setNow(DAY_TEN);
  [his, her] = await Promise.all([api.account('his'), api.account('her')]);
});
after(() => api.stop());

const post = (cookie, to, body) => api.post(`/api/${to}`, body, { cookie });
/** What the changed part of the page says, after a change that has to work. */
async function change(cookie, to, body) {
  const response = await post(cookie, to, body);
  assert.equal(response.status, 200, `${to} ${JSON.stringify(body)}`);
  return textOf(`<body>${(await response.json()).html}`);
}
const open = async (cookie, path) => (await api.get(path, { cookie })).text();
const drink = (cookie, id, more = {}) => change(cookie, 'water', { day: 10, id, on: true, ...more });
const buttons = (html, what) => tagsOf(html).filter((t) => t.attrs['data-do'] === what).map((t) => t.attrs);
const pressed = (html, what, name) => buttons(html, what).filter((attrs) => attrs['aria-pressed'] === 'true').map((attrs) => attrs[name]);

// Water

test('every glass counts once, also when the same tap arrives twice', async () => {
  assert.match(await drink(his, 'glass-1'), /^0\.25 of 3 litres 1 glass of 250 ml /);
  assert.match(await drink(his, 'glass-1'), /^0\.25 of 3 litres /);
  assert.match(await drink(his, 'glass-2'), /^0\.5 of 3 litres 2 glasses of 250 ml /);
  assert.match(await drink(his, 'mug', { ml: 330 }), /^0\.83 of 3 litres 3 glasses of 250 ml and 80 ml /);
  assert.match(await change(his, 'water', { day: 10, id: 'glass-2', on: false }), /^0\.58 of 3 litres /);
  assert.match(await change(his, 'water', { day: 10, id: 'glass-2', on: false }), /^0\.58 of 3 litres /);
  const html = await open(his, '/day/10');
  assert.match(textOf(html), /0\.58 of 3 litres/);
  assert.deepEqual(buttons(html, 'undrink').map((attrs) => attrs['data-id']), ['mug'], 'undo takes back the last one');
});

test('taps on two devices at the same moment both count', async () => {
  await Promise.all(Array.from({ length: 8 }, (_, i) => drink(his, `tap-${i}`)));
  assert.match(textOf(await open(his, '/day/10')), /2 of 3 litres 8 glasses of 250 ml/);
});

test('without a day a glass counts for today, and past midnight that is the next day', async () => {
  await change(his, 'water', { id: 'late-1', on: true });
  await api.setNow(at('2027-01-11 00:30'));
  await change(his, 'water', { id: 'late-2', on: true });
  await change(his, 'water', { day: 9, id: 'forgotten', on: true });
  for (const day of [9, 10, 11]) assert.match(textOf(await open(his, `/day/${day}`)), /0\.25 of 3 litres/, `Day ${day}`);
});

test('only today and earlier can be filled in, and only with what makes sense', async () => {
  assert.equal((await post(undefined, 'water', { day: 10, id: 'glass-1', on: true })).status, 401);
  assert.equal((await post(his, 'water', { day: 11, id: 'glass-1', on: true })).status, 403);
  assert.equal((await post(his, 'water', { day: 10, id: 'glass-1', on: true, who: 'her' })).status, 401, 'a page of hers can’t save into his book');
  for (const odd of [{ day: 0 }, { day: 181 }, { day: '1' }, { day: null }, { id: '' }, { id: 'a b' }, { id: 5 }, { id: 'x'.repeat(40) }, { id: undefined }, { ml: 0 }, { ml: 1501 }, { ml: 1.5 }, { ml: '250' }, { on: 1 }, { on: undefined }]) {
    assert.equal((await post(his, 'water', { day: 10, id: 'glass-1', on: true, ...odd })).status, 400, JSON.stringify(odd));
  }
  for (let i = 0; i < 60; i++) await drink(his, `glass-${i}`, { ml: 1 });
  assert.equal((await post(his, 'water', { day: 10, id: 'glass-60', on: true })).status, 409, 'a day has room for 60');
  await api.setNow(at('2026-12-31 23:00'));
  assert.equal((await post(his, 'water', { id: 'glass-1', on: true })).status, 403, 'before Day 1 there is no day');
  await api.setNow(at('2027-07-01 12:00'));
  assert.equal((await post(his, 'water', { id: 'glass-1', on: true })).status, 403, 'and none after the last');
});

test('the size of a glass and the goal can be changed, and today’s glasses keep what they had', async () => {
  await drink(her, 'glass-1');
  assert.equal((await post(her, 'plan', { glass: 400, goal: 2000 })).status, 200);
  assert.match(await drink(her, 'glass-2'), /^0\.65 of 2 litres 1 glass of 400 ml and 250 ml /);
  assert.match(textOf(await open(his, '/day/10')), /0 of 3 litres/, 'his are his own');
  for (const odd of [{ glass: 49, goal: 2000 }, { glass: 1501, goal: 2000 }, { glass: 250, goal: 499 }, { glass: 250, goal: 5001 }, { glass: 250 }, { glass: '250', goal: 2000 }, {}, { glass: 250, goal: 2000.5 }]) {
    assert.equal((await post(her, 'plan', odd)).status, 400, JSON.stringify(odd));
  }
});

// How they feel

test('one of five moods, which another tap takes back', async () => {
  await change(her, 'mood', { day: 10, mood: 'good' });
  assert.deepEqual(pressed(await open(her, '/day/10'), 'mood', 'data-mood'), ['good']);
  await change(her, 'mood', { day: 10, mood: 'low' });
  assert.deepEqual(pressed(await open(her, '/day/10'), 'mood', 'data-mood'), ['low']);
  assert.deepEqual(pressed(await open(her, '/day/9'), 'mood', 'data-mood'), []);
  await change(her, 'mood', { day: 10, mood: null });
  assert.deepEqual(pressed(await open(her, '/day/10'), 'mood', 'data-mood'), []);
  for (const mood of ['fine', '', 5, undefined, 'constructor']) assert.equal((await post(her, 'mood', { day: 10, mood })).status, 400, String(mood));
  assert.equal((await post(her, 'mood', { day: 11, mood: 'good' })).status, 403);
});

// Rituals

const add = (cookie, id, title, time = 'any', day = 10) => change(cookie, 'rituals', { day, add: { id, title, time } });

test('rituals of one’s own: added, ticked on each day, and counted', async () => {
  assert.match(await add(her, 'tea', 'Drink a cup of <b>tea</b>', 'evening'), /^0 of 1 done Evening Drink a cup of <b>tea<\/b>/);
  await add(her, 'tea', 'Drink a cup of <b>tea</b>', 'evening');
  await add(her, 'read', 'Read ten pages', 'morning');
  assert.match(await change(her, 'ritual', { day: 10, id: 'tea', on: true }), /^1 of 2 done Morning Read ten pages Evening Drink/);
  assert.deepEqual(pressed(await open(her, '/day/10'), 'ritual', 'data-id'), ['tea']);
  await api.setNow(at('2027-01-11 08:00'));
  assert.deepEqual(pressed(await open(her, '/day/11'), 'ritual', 'data-id'), [], 'every day begins anew');
  assert.doesNotMatch(textOf(await open(her, '/day/9')), /Read ten pages/, 'and they begin on the day they were added on');
  assert.doesNotMatch(textOf(await open(his, '/day/10')), /Read ten pages/);
});

test('a ritual that is taken away stays on the days before, and can come back', async () => {
  await add(his, 'walk', 'Walk around the block', 'any', 8);
  await change(his, 'ritual', { day: 9, id: 'walk', on: true });
  assert.doesNotMatch(await change(his, 'rituals', { day: 10, remove: 'walk' }), /Walk/);
  assert.match(textOf(await open(his, '/day/9')), /1 of 1 done Any time Walk around the block/);
  assert.doesNotMatch(textOf(await open(his, '/day/10')), /Walk around/);
  assert.equal((await post(his, 'ritual', { day: 10, id: 'walk', on: true })).status, 404);
  assert.match(await change(his, 'rituals', { day: 10, back: 'walk' }), /Walk around the block/);
  assert.match(textOf(await open(his, '/day/10')), /0 of 1 done Any time Walk around the block/);
});

test('a ritual needs a name, and a list has room for thirty', async () => {
  for (const odd of [{ title: '' }, { title: '   ' }, { title: 'x'.repeat(121) }, { title: 5 }, { time: 'noon' }, { time: undefined }, { id: 'a b' }]) {
    assert.equal((await post(his, 'rituals', { day: 10, add: { id: 'one', title: 'One', time: 'any', ...odd } })).status, 400, JSON.stringify(odd));
  }
  for (const body of [{}, { remove: 5 }, { back: 'a b' }, { add: null }]) assert.equal((await post(his, 'rituals', { day: 10, ...body })).status, 400, JSON.stringify(body));
  for (let i = 0; i < 30; i++) await add(his, `r-${i}`, `Ritual ${i}`);
  assert.equal((await post(his, 'rituals', { day: 10, add: { id: 'more', title: 'More', time: 'any' } })).status, 409);
  await change(his, 'rituals', { day: 10, remove: 'r-3' });
  await add(his, 'more', 'More');
});

// The private questions of her book

test('her book asks a few private questions, and his doesn’t', async () => {
  const hers = await open(her, '/day/10');
  assert.match(textOf(hers), /Weather notes .*Did it start to rain\? Yes .*How much\? A little A lot/);
  assert.doesNotMatch(await open(his, '/day/10'), /Weather notes|data-do="answer"/);
  await change(her, 'answer', { day: 2, question: 'rain', answer: 0 });
  assert.match(await change(her, 'answer', { day: 9, question: 'rain', answer: 0 }), /Did it start to rain\? Yes 7 days after the one before/);
  await change(her, 'answer', { day: 9, question: 'much', answer: 1 });
  assert.deepEqual(buttons(await open(her, '/day/9'), 'answer').map((attrs) => attrs['aria-pressed']), ['true', 'false', 'true']);
  await change(her, 'answer', { day: 2, question: 'rain', answer: null });
  assert.doesNotMatch(textOf(await open(her, '/day/9')), /after the one before/);
  for (const odd of [{ question: 'snow' }, { question: 5 }, { answer: 1 }, { answer: -1 }, { answer: 'Yes' }, { answer: undefined }]) {
    assert.equal((await post(her, 'answer', { day: 9, question: 'rain', answer: 0, ...odd })).status, 400, JSON.stringify(odd));
  }
  assert.equal((await post(his, 'answer', { day: 9, question: 'rain', answer: 0 })).status, 400);
});

// Days in a row

test('days in a row show from the second on, and today may still be open', async () => {
  const run = async (day, cookie = his) => /<(?:p|span) class="run"[^>]*>([^<]*)</.exec(await open(cookie, `/day/${day}`))?.[1];
  const mark = (day, on = true) => post(his, 'mark', { day, what: 'done', on });
  for (const day of [5, 7, 8, 9]) await mark(day);
  assert.equal(await run(10), '3 days in a row');
  await mark(10);
  assert.equal(await run(10), '4 days in a row');
  assert.match(await open(his, '/day/10'), /<span class="run" data-with="4" data-without="3">/);
  assert.match(await open(his, '/day/9'), /<span class="run" data-with="4" data-without="1">/, 'an earlier day shows what it is part of now');
  await mark(9, false);
  assert.equal(await run(10), '');
  assert.match(await open(his, '/flower'), /Longest: 2 days in a row/);
});

// Everywhere

test('every look shows the same parts on the days that are open, and none on those to come', async () => {
  for (const [look, chosen] of Object.entries(LOOKS)) {
    for (const day of [10, 3]) {
      const html = await open(her + chosen, `/day/${day}`);
      assertSound(html, `${look}, Day ${day}`);
      assert.deepEqual(tagsOf(html).filter((t) => 'data-part' in t.attrs).map((t) => t.attrs['data-part']).sort(), ['answers', 'cycle', 'mood', 'rituals', 'water'], look);
    }
    assert.doesNotMatch(await open(her + chosen, '/day/11'), /data-part/, look);
  }
});

test('all of it is sealed, and lost with the key instead of overwritten', async () => {
  await add(her, 'secret', 'A private ritual');
  await drink(her, 'glass-1');
  await change(her, 'mood', { day: 10, mood: 'radiant' });
  const everything = await api.everything();
  assert.doesNotMatch(everything, /private ritual|radiant|glass-1/);
  await api.db.prepare("UPDATE drawers SET sealed = 'AAAA' WHERE name = 'day-10'").run();
  assert.equal((await post(her, 'water', { day: 10, id: 'glass-2', on: true })).status, 409);
  assert.equal(await api.db.prepare("SELECT sealed FROM drawers WHERE name = 'day-10'").first('sealed'), 'AAAA');
  assert.match(textOf(await open(her, '/day/10')), /can’t be opened/);
});

test('what is sealed for one person, day or thing doesn’t open for another', async () => {
  await drink(her, 'glass-1');
  await api.db.prepare("INSERT INTO drawers SELECT 'his', name, rev, sealed FROM drawers").run();
  assert.match(textOf(await open(his, '/day/10')), /can’t be opened/);
  await api.db.prepare("UPDATE drawers SET name = 'day-9' WHERE who = 'her'").run();
  assert.match(textOf(await open(her, '/day/9')), /can’t be opened/);
});
