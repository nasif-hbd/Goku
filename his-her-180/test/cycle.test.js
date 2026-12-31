// The period tracker of her book: what it counts, what it expects, and who gets to see it.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { dateOf, dayOf } from '../src/calendar.js';
import { stateOf } from '../src/cycle-days.js';
import { change } from '../src/drawers.js';
import { at, startApi } from './helpers.js';
import { assertSound, linksOf, tagsOf, textOf } from './html.js';

// Cloudflare has these, and Node doesn't yet.
Uint8Array.fromBase64 ??= (text) => new Uint8Array(Buffer.from(text, 'base64'));
Uint8Array.prototype.toBase64 ??= function toBase64() { return Buffer.from(this).toString('base64'); };

let api;
let his;
let her;
const LOOKS = { garden: '', dahlia: '; hh180-style=dahlia', coffee: '; hh180-style=coffee' };

before(async () => { api = await startApi({ now: at('2027-02-10 12:00') }); }); // Day 41
beforeEach(async () => {
  await api.clear();
  await api.setNow(at('2027-02-10 12:00'));
  [his, her] = await Promise.all([api.account('his'), api.account('her')]);
});
after(() => api.stop());

const post = (cookie, body, to = 'cycle') => api.post(`/api/${to}`, body, { cookie });
async function say(body, cookie = her) {
  const response = await post(cookie, body);
  assert.equal(response.status, 200, JSON.stringify(body));
  return textOf(`<body>${(await response.json()).html}`);
}
const refused = async (status, body, cookie = her) => assert.equal((await post(cookie, body)).status, status, JSON.stringify(body));
async function open(path = '/cycle', cookie = her) {
  const html = await (await api.get(path, { cookie })).text();
  assertSound(html, path);
  return html;
}
const read = async (...some) => textOf(await open(...some));
const pressed = (html, attribute) => tagsOf(html).filter((t) => t.attrs['data-do']?.startsWith('cycle') && t.attrs['aria-pressed'] === 'true').map((t) => t.attrs[attribute]).filter(Boolean);

// What it counts

const cycle = (periods, more) => ({ periods: periods.map(([start, end]) => ({ start, ...(end !== undefined && { end }) })), days: {}, usual: 28, long: 5, ...more });

test('a date is the day it is in the book, also before Day 1 and after the last', () => {
  for (const [date, day] of [['2027-01-01', 1], ['2026-12-31', 0], ['2027-01-31', 31], ['2027-06-29', 180], ['2027-07-01', 182], ['2026-02-28', -306]]) assert.equal(dayOf(date), day, date);
  for (const odd of ['2027-02-29', '2027-1-1', '', 'x', null, undefined, 5, '2027-01-01T00:00']) assert.equal(dayOf(odd), null, String(odd));
  for (let day = -400; day < 400; day += 13) {
    const { year, date } = dateOf(day);
    assert.equal(dayOf(new Date(Date.UTC(2027, 0, day)).toISOString().slice(0, 10)), day, `${year} ${date}`);
  }
});

test('the day of the cycle counts from the last start, and the next is expected after the usual length', () => {
  const state = stateOf(cycle([[1, 5]]), 10);
  assert.equal(state.day, 10);
  assert.equal(state.period, null);
  assert.deepEqual(state.next, { day: 29, from: 29, to: 29, known: 0 });
  assert.equal(stateOf(cycle([]), 10).day, null);
  assert.equal(stateOf(cycle([]), 10).next, null);
  assert.equal(stateOf(cycle([[12, 14]]), 10).day, null, 'what comes later doesn’t count yet');
});

test('her own cycles count more than the usual length, the last six of them', () => {
  const starts = [-200, -170, -144, -116, -86, -58, -27, 3]; // 30 26 28 30 28 31 30
  const { next } = stateOf(cycle(starts.map((start) => [start, start + 4])), 10);
  assert.deepEqual(next, { day: 3 + 29, from: 3 + 26, to: 3 + 31, known: 6 });
  // A gap of three months is one that wasn't written down, and one of a week isn't a cycle.
  assert.deepEqual(stateOf(cycle([[-100, -96], [-10, -6], [-3, -2]]), 10).next, { day: 25, from: 25, to: 25, known: 0 });
});

test('one that has begun goes on until its end is written down, but not for ever', () => {
  assert.deepEqual(stateOf(cycle([[8]]), 10).period, { start: 8 });
  assert.deepEqual(stateOf(cycle([[8]]), 22).period, { start: 8 });
  assert.equal(stateOf(cycle([[8]]), 23).period, null, 'after fifteen days somebody forgot to say so');
  assert.deepEqual(stateOf(cycle([[8, 11]]), 11).period, { start: 8, end: 11 });
  assert.equal(stateOf(cycle([[8, 11]]), 12).period, null);
});

// Writing it down

test('start and end are one tap each, and the same tap again takes them back', async () => {
  assert.match(await read(), /Nothing is written down yet/);
  assert.match(await say({ day: 38, start: true, large: true }), /Day 1 of your period/);
  assert.match(await read(), /Day 4 of your period/);
  assert.match(await say({ end: true, large: true }), /Day 4 of your period/);
  assert.match(await read(), /7 to 10 February 4 days/);
  assert.match(await say({ end: true, large: true }), /7 to 10 February 4 days/, 'the same tap that arrives twice');
  assert.match(await say({ end: false, large: true }), /Since 7 February/);
  await say({ day: 40, end: true });
  assert.match(await read(), /Day 4 of your cycle.*expected around Sunday 7 March.*7 to 9 February 3 days/);
  assert.doesNotMatch(await say({ day: 38, start: false, large: true }), /February/);
  assert.match(await read(), /Nothing is written down yet/);
});

test('the calendar has the month in which the last one began, and the next', async () => {
  const months = async () => [...(await open()).matchAll(/<div class="moon"><b>(\w+)<\/b>/g)].map(([, month]) => month);
  const marked = async (as) => [...(await open()).matchAll(new RegExp(`<span class="[^"]*\\b${as}\\b[^"]*">(\\d+)<`, 'g'))].map(([, date]) => Number(date));
  await say({ from: '2027-01-29', to: '2027-02-02' });
  assert.deepEqual(await months(), ['January', 'February']);
  assert.deepEqual(await marked('red'), [29, 30, 31, 1, 2]);
  assert.deepEqual(await marked('due'), [26, 27, 28]);
  assert.deepEqual(await marked('now'), [10]);
  await say({ from: '2027-02-08' });
  assert.deepEqual(await months(), ['February', 'March']);
  assert.deepEqual(await marked('red'), [1, 2, 8, 9, 10]);
  assert.deepEqual(await marked('due'), [8, 9, 10, 11, 12], 'ten days aren’t a cycle, so the usual length counts');
  await api.setNow(at('2027-05-31 12:00'));
  assert.deepEqual(await months(), ['May', 'June']);
  await api.setNow(at('2027-12-31 12:00'));
  assert.deepEqual(await months(), ['December', 'January']);
});

test('an earlier one is written down with its dates, corrected, and taken away', async () => {
  await say({ from: '2026-12-15', to: '2026-12-19' });
  await say({ from: '2027-01-12', to: '2027-01-17' });
  const said = await read();
  assert.match(said, /12 to 17 January 6 days, 28 days after the one before.*15 to 19 December 2026 5 days/);
  assert.match(said, /Day 30 of your cycle.*was expected around Tuesday 9 February/);
  await say({ from: '2027-01-12', to: '2027-01-15' });
  assert.match(await read(), /12 to 15 January 4 days/, 'the same start again corrects the end');
  await refused(409, { from: '2027-01-10', to: '2027-01-13' });
  await refused(409, { from: '2027-01-14' });
  await refused(409, { day: 14, start: true });
  await say({ remove: 12 });
  assert.doesNotMatch(await read(), /to 1\d January/);
  await say({ from: '2027-01-12', to: '2027-01-15' });
  assert.match(await read(), /12 to 15 January 4 days/, 'and it can come back');
  await say({ remove: 100 });
});

test('one without an end doesn’t get in the way of the next', async () => {
  await say({ from: '2027-01-12' });
  assert.match(await read(), /Since 12 January, no end written down/);
  assert.match(await say({ start: true, large: true }), /Day 1 of your period/);
  assert.match(await read(), /Since 10 February.*12 January, no end written down/);
});

test('how much, how it feels and what else is kept for a day, and shown on that day', async () => {
  await say({ day: 40, flow: 'medium' });
  await say({ day: 40, pain: 'mild' });
  await say({ day: 40, sign: 'headache', on: true });
  await say({ day: 40, sign: 'tired', on: true });
  await say({ day: 40, sign: 'tired', on: true });
  await say({ day: 40, sign: 'headache', on: false });
  assert.deepEqual(pressed(await open('/day/40'), 'data-value'), ['medium', 'mild', 'tired']);
  assert.deepEqual(pressed(await open('/day/41'), 'data-value'), []);
  await say({ day: 40, flow: null });
  assert.deepEqual(pressed(await open('/day/40'), 'data-value'), ['mild', 'tired']);
});

test('only what can be true is taken, and only from her', async () => {
  for (const body of [{}, { start: 1 }, { day: '3', start: true }, { day: 1.5, start: true }, { day: -400, start: true }, { flow: 'x' }, { flow: 'toString' }, { pain: 3 }, { sign: 'x', on: true }, { sign: 'tired' },
    { from: '2027-02-30' }, { from: '2027-01-10', to: '2027-01-09' }, { from: '2027-01-01', to: '2027-01-30' }, { from: '2027-01-10', to: 'x' }, { from: '2025-01-01' }, { remove: 'x' }, { usual: 28 },
    { usual: 10, long: 5 }, { usual: 61, long: 5 }, { usual: 28, long: 0 }, { usual: 28, long: 15 }, { day: 41, end: true }]) await refused(400, body);
  await refused(403, { day: 42, start: true });
  await refused(403, { from: '2027-02-11' });
  await refused(403, { from: '2027-02-09', to: '2027-02-11' });
  await refused(404, { start: true }, his);
  assert.equal((await post(undefined, { start: true })).status, 401);
  await refused(401, { start: true, who: 'his' });
  assert.equal((await api.get('/cycle', { cookie: his })).status, 404);
  assert.equal((await api.get('/cycle')).headers.get('Location'), '/login?to=%2Fcycle');
});

test('it also counts before Day 1 and after Day 180', async () => {
  await api.setNow(at('2026-12-31 20:00')); // Day 0
  assert.match(await say({ start: true, large: true }), /Day 1 of your period/);
  assert.deepEqual(pressed(await open(), 'data-do'), ['cycle-start']);
  await api.setNow(at('2027-01-02 12:00'));
  assert.match(await read(), /Day 3 of your period/);
  assert.match(await read('/day/2'), /Day 3 of your period/);
  await api.setNow(at('2027-07-05 12:00'));
  assert.match(await say({ start: true, large: true }), /Day 1 of your period/);
});

test('the usual lengths can be set, until there are cycles of her own to go by', async () => {
  await say({ day: 38, start: true });
  await say({ usual: 35, long: 6 });
  assert.match(await read(), /expected around Sunday 14 March/);
  assert.match(await read(), /a usual length of 35 days/);
  await say({ from: '2027-01-08', to: '2027-01-12' });
  assert.match(await read(), /expected around Tuesday 9 March.*From the one cycle you’ve written down/);
  await say({ from: '2026-12-11', to: '2026-12-15' });
  assert.match(await read(), /expected around Monday 8 March, between 7 and 9 March.*From the 2 cycles/);
});

test('it says that this is an estimate, and nothing about days on which one could get pregnant', async () => {
  await say({ day: 30, start: true });
  assert.match(await read(), /an estimate.*can’t tell you when you can or can’t get pregnant/);
  assert.doesNotMatch(await read(), /fertil|ovulat/i);
});

test('all three looks have it on its page, on every day, in the settings and at the foot or in the menu', async () => {
  await say({ day: 39, start: true });
  for (const [name, look] of Object.entries(LOOKS)) {
    assert.match(await read('/cycle', her + look), /Day 3 of your period/, name);
    assert.match(await read('/day/40', her + look), /Your cycle.*Day 2 of your period/, name);
    for (const path of ['/today', '/settings', '/day/40']) assert.ok(linksOf(await open(path, her + look)).includes('/cycle'), `${name} ${path}`);
    for (const path of ['/today', '/settings', '/book']) assert.ok(!linksOf(await open(path, his + look)).includes('/cycle'), `${name} ${path}, his`);
    assert.doesNotMatch(await read('/today', his + look), /cycle|period/i, name);
  }
});

// Who sees it

test('he sees nothing of it unless she says so, and then only where she is and when the next is expected', async () => {
  await say({ day: 38, start: true });
  await say({ flow: 'heavy' });
  await say({ sign: 'headache', on: true });
  for (const [name, look] of Object.entries(LOOKS)) assert.doesNotMatch(await read('/together', his + look), /cycle|period|heavy|headache/i, name);
  await post(her, { cycle: true }, 'plan');
  for (const [name, look] of Object.entries(LOOKS)) {
    const said = await read('/together', his + look);
    assert.match(said, /Day 4 of her period Next one around 7 March/, name);
    assert.doesNotMatch(said, /heavy|headache/i, name);
  }
  await post(her, { together: false }, 'plan');
  assert.doesNotMatch(await read('/together', his), /period|cycle/i);
  await post(her, { together: true }, 'plan');
  await post(her, { cycle: false }, 'plan');
  assert.doesNotMatch(await read('/together', his), /period|cycle/i);
});

test('nothing of it can be read in the database, and her copy has all of it', async () => {
  await say({ from: '2027-01-12', to: '2027-01-15' });
  await say({ day: 13, flow: 'heavy' });
  await say({ day: 0, pain: 'strong' });
  await say({ day: 13, sign: 'headache', on: true });
  const { results } = await api.db.prepare("SELECT * FROM drawers WHERE who = 'her'").all();
  assert.doesNotMatch(JSON.stringify(results), /heavy|period/);
  let copy = '';
  for (let part = 0; part < 60; part++) {
    const response = await api.post('/api/copy', { part }, { cookie: her });
    if (response.status !== 200) break;
    copy += (await response.json()).html;
  }
  assert.match(textOf(copy), /Your cycle 12 to 15 January.*Thursday 31 December Pain: strong.*Wednesday 13 January Flow: heavy.*Also: headache/s);
});

test('what can’t be opened with this key is said, and left as it is', async () => {
  await say({ day: 38, start: true });
  await api.db.prepare("UPDATE drawers SET sealed = 'AAAA' WHERE name = 'cycle'").run();
  assert.doesNotMatch(await read(), /Nothing is written down yet/);
  await refused(409, { start: true });
  assert.equal((await api.get('/today', { cookie: her })).status, 200);
  assert.doesNotMatch(await read('/together', his), /period/);
});

test('what she answered before there was a tracker is taken over, once', async () => {
  const env = { DB: api.db, NOTE_KEY: api.noteKey };
  await change(env, 'her', 'since', () => ({ start: [3, 4, 31] }));
  await change(env, 'her', 'day-3', () => ({ water: [], mood: 'good', done: [], answers: { start: 0, flow: 2, pain: 3 } }));
  await change(env, 'her', 'day-32', () => ({ answers: { flow: 0 } }));
  assert.match(await read(), /Since 31 January.*Since 3 January, no end written down/);
  assert.deepEqual(pressed(await open('/day/3'), 'data-value'), ['heavy', 'strong']);
  assert.deepEqual(pressed(await open('/day/32'), 'data-value'), ['light']);
  await say({ remove: 3 });
  await say({ remove: 31 });
  assert.match(await read(), /Nothing is written down yet/, 'and what she takes away then stays away');
});
