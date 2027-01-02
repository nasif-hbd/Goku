// Starting over: back to a day, or from the beginning. It needs the password, and touches nothing of the other person.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { at, LOOKS, secret, startApi } from './helpers.js';
import { assertSays, assertSound, textOf } from './html.js';

const noon = (date) => at(`${date} 12:00`);
const KEY = secret();
const NAMES = ['day-2', 'day-5', 'day-10', 'since', 'rituals', 'plan', 'pages-0', 'chats', 'chat-a', 'cycle'];

let api;
let his;
let her;
before(async () => { api = await startApi(); });
after(() => api.stop());
beforeEach(async () => {
  await api.clear();
  await api.setNow(noon('2027-01-10'));
  [his, her] = await Promise.all([api.account('his', { key: KEY }), api.account('her', { key: KEY })]); // Day 10 for both
  for (const cookie of [his, her]) {
    for (const day of [1, 2, 4, 5, 9, 10]) await post(cookie, 'mark', { day, what: 'done', on: true });
    for (const page of ['day-2', 'day-5', 'day-10']) await post(cookie, 'note', { page, text: `on ${page}`, rev: 0 });
    for (const day of [2, 5, 10]) await post(cookie, 'water', { day, id: `w${day}`, on: true, ml: 250 });
  }
  await api.db.prepare("INSERT INTO notes (who, page, rev, sealed) VALUES ('his', 'opening', 1, 'x'), ('her', 'opening', 1, 'x')").run();
});

const post = (cookie, to, body) => api.post(`/api/${to}`, body, { cookie });
const reset = (cookie, body) => post(cookie, 'reset', { key: KEY, ...body });
const open = async (cookie, path = '/today') => (await api.get(path, { cookie })).text();
const names = async (table, column, who) => (await api.db.prepare(`SELECT ${column} AS name FROM ${table} WHERE who = ? AND sealed <> '' ORDER BY 1`).bind(who).all()).results.map(({ name }) => name);
const course = (who) => api.db.prepare('SELECT start, pauses FROM courses WHERE who = ?').bind(who).first();
const allOf = async (who) => JSON.stringify([Object.keys((await api.read(who)).marks), await names('notes', 'page', who), await names('drawers', 'name', who), await course(who)]);

test('the page offers every day so far and a new Day 1, in each look', async () => {
  for (const [look, chosen] of Object.entries(LOOKS)) {
    const html = await open(her + chosen, '/reset');
    assertSound(html, look);
    assert.equal(html.match(/<option value="\d+">Day /g).length, 10, look);
    assert.match(html, /name="start" type="date"[^>]* value="2027-01-15"/, look);
    for (const path of ['/settings', '/plan']) assert.match(await open(her + chosen, path), /href="\/reset"/, `${look}, ${path}`);
  }
  await post(her, 'course', { start: 'today' });
  await api.setNow(noon('2027-02-20'));
  assert.match(await open(her, '/reset'), /name="start" type="date"[^>]* value="2027-02-20"/, 'later it offers today');
  assert.equal((await api.get('/reset')).status, 303, 'only after a login');
});

test('without the right password nothing is deleted, and tries are counted', async () => {
  const was = await allOf('her');
  for (const body of [{ day: 2 }, { start: '2027-01-15', rest: true }]) {
    const answer = await reset(her, { ...body, key: secret() });
    assert.equal(answer.status, 403);
    assert.ok((await answer.json()).salt);
    assert.equal((await post(her, 'reset', body)).status, 400, 'none at all');
  }
  assert.equal((await api.post('/api/reset', { key: KEY, day: 2 })).status, 401, 'not logged in');
  assert.equal((await reset(her, { day: 2, who: 'his' })).status, 401, 'a page of his that is still open');
  for (let i = 0; i < 8; i++) await reset(her, { day: 2, key: secret() });
  assert.equal((await reset(her, { day: 2 })).status, 429);
  assert.equal(await allOf('her'), was);
});

test('what can’t be is refused', async () => {
  const was = await allOf('her');
  for (const body of [{}, { day: 0 }, { day: 1.5 }, { day: '5' }, { day: null }, { start: 'soon' }, { start: '2027-06-01' }, { start: '2027-01-15', rest: 1 }]) {
    assert.equal((await reset(her, body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await reset(her, { day: 11 })).status, 409, 'a day that hasn’t come');
  assert.equal(await allOf('her'), was);
});

test('back to a day: it is today’s again, it and all after it are empty, and those before it keep their dates', async () => {
  const hisWas = await allOf('his');
  assert.equal((await reset(her, { day: 5 })).status, 200);
  const { marks } = await api.read('her');
  assert.deepEqual(Object.keys(marks), ['1', '2', '4']);
  assert.equal(await api.db.prepare("SELECT coloured FROM accounts WHERE who = 'her'").first('coloured'), '[1,2,4]');
  assert.deepEqual(await names('notes', 'page', 'her'), ['day-2', 'opening']);
  assert.deepEqual((await names('drawers', 'name', 'her')).filter((name) => name.startsWith('day-')), ['day-2']);
  const html = await open(her);
  assert.match(html, /data-mark="done" data-day="5"/);
  assertSays(html, ['Sunday 10 January'], 'Day 5 is today');
  assertSays(await open(her, '/day/4'), ['Monday 4 January'], 'Day 4 was when it was');
  assert.equal((await post(her, 'mark', { day: 6, what: 'done', on: true })).status, 403, 'Day 6 is tomorrow');
  await api.setNow(noon('2027-01-11'));
  assert.match(await open(her), /data-mark="done" data-day="6"/);
  assert.equal(await allOf('his'), hisWas);
});

test('back to today’s day empties only that, and doing it twice changes nothing more', async () => {
  for (let i = 0; i < 2; i++) assert.equal((await reset(her, { day: 10 })).status, 200);
  assert.deepEqual(Object.keys((await api.read('her')).marks), ['1', '2', '4', '5', '9']);
  assert.deepEqual(await course('her'), { start: 1, pauses: '[]' });
  for (let i = 0; i < 2; i++) assert.equal((await reset(her, { day: 4 })).status, 200);
  assert.deepEqual(await course('her'), { start: 1, pauses: '[[4,10]]' });
  await reset(her, { day: 2 });
  assert.deepEqual(await course('her'), { start: 1, pauses: '[[2,10]]' });
  await reset(her, { day: 1 });
  assert.deepEqual(await course('her'), { start: 10, pauses: '[]' });
});

test('back to a day also ends a pause, and works after Day 180', async () => {
  await post(her, 'course', { pause: 0 });
  await api.setNow(noon('2027-01-20'));
  assert.equal((await reset(her, { day: 9 })).status, 200);
  assert.match(await open(her), /data-mark="done" data-day="9"/);
  await api.setNow(noon('2027-12-01'));
  assert.equal((await reset(her, { day: 180 })).status, 200);
  assert.match(await open(her), /data-mark="done" data-day="180"/);
});

test('from the beginning: all progress goes, and with the box ticked all that was written', async () => {
  await api.db.batch(NAMES.map((name) => api.db.prepare("INSERT INTO drawers (who, name, rev, sealed) VALUES ('his', ?, 1, 'x') ON CONFLICT DO UPDATE SET sealed = 'x'").bind(name)));
  const herWas = await allOf('her');
  assert.equal((await reset(his, { start: '2027-01-15' })).status, 200);
  assert.deepEqual((await api.read('his')).marks, {});
  assert.deepEqual(await names('notes', 'page', 'his'), ['opening']);
  assert.deepEqual(await names('drawers', 'name', 'his'), ['chat-a', 'chats', 'cycle', 'pages-0', 'plan', 'rituals']);
  assert.deepEqual(await course('his'), { start: 15, pauses: '[]' });
  assert.match(textOf(await open(his)), /5 days to go/);
  assert.equal((await reset(his, { start: '2027-01-08', rest: true })).status, 200);
  assert.deepEqual(await names('notes', 'page', 'his'), []);
  assert.deepEqual(await names('drawers', 'name', 'his'), ['plan', 'rituals']);
  assert.match(await open(his), /data-mark="done" data-day="3"/);
  assert.equal(await allOf('her'), herWas);
});

test('a page that is still open elsewhere can’t bring an old note back', async () => {
  await reset(her, { start: '2027-01-08' });
  const answer = await post(her, 'note', { page: 'day-2', text: 'on day-2, and more', rev: 1 });
  assert.deepEqual([answer.status, (await answer.json()).text], [409, '']);
});
