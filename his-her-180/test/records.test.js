import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { openFlowers } from '../src/records.js';
import { at, migrations, secret, startApi, UPLOAD } from './helpers.js';

let api;
let his;
let her;
const DAY_TEN = at('2027-01-10 12:00');

before(async () => { api = await startApi({ now: DAY_TEN }); });
beforeEach(async () => {
  await api.clear();
  await api.setNow(DAY_TEN);
  [his, her] = await Promise.all([api.account('his'), api.account('her')]);
});
after(() => api.stop());

const mark = (cookie, day, what = 'done', on = true) => api.post('/api/mark', { day, what, on }, { cookie });
const save = (cookie, page, text, rev = 0) => api.post('/api/note', { page, text, rev }, { cookie });

test('without a login nothing can be recorded', async () => {
  assert.equal((await mark(undefined, 5)).status, 401);
  assert.equal((await save(undefined, 'day-5', 'text')).status, 401);
  assert.equal((await api.post('/api/flower', { on: true })).status, 401);
});

test('today and earlier can be recorded, tomorrow cannot', async () => {
  assert.equal((await mark(his, 1)).status, 200);
  assert.equal((await mark(his, 10)).status, 200);
  assert.equal((await mark(his, 11)).status, 403);
  assert.equal((await save(his, 'day-10', 'text')).status, 200);
  assert.equal((await save(his, 'day-11', 'text')).status, 403);
  assert.deepEqual(Object.keys((await api.read('his')).marks), ['1', '10']);
  assert.equal((await api.read('his')).notes.length, 1);
});

test('before Day 1 nothing can be recorded, and after Day 180 everything can', async () => {
  await api.setNow(at('2026-12-31 23:59'));
  assert.equal((await mark(her, 1)).status, 403);
  await api.setNow(at('2027-01-01 00:00'));
  assert.equal((await mark(her, 1)).status, 200);
  await api.setNow(at('2027-08-01 09:00'));
  assert.equal((await mark(her, 180)).status, 200);
});

test('a page opened yesterday still records yesterday', async () => {
  await api.setNow(at('2027-01-10 23:59'));
  assert.equal((await mark(his, 11)).status, 403);
  await api.setNow(at('2027-01-11 00:01'));
  assert.equal((await mark(his, 10)).status, 200);
  assert.deepEqual((await api.read('his')).marks, { 10: { done: true, skin: false, move: false, mind: false } });
});

test('days and ticks that don’t exist are refused', async () => {
  for (const day of [0, 181, -1, 1.5, '1', null, undefined, [1], 1e9]) {
    assert.equal((await mark(his, day)).status, 400, JSON.stringify(day));
  }
  for (const what of ['who', 'day', 'done = 1', '', null, 'constructor']) {
    assert.equal((await mark(his, 1, what)).status, 400, String(what));
  }
  for (const on of [1, 'true', null, undefined]) {
    assert.equal((await api.post('/api/mark', { day: 1, what: 'done', on }, { cookie: his })).status, 400);
  }
  assert.deepEqual((await api.read('his')).marks, {});
});

test('ticks and colouring in are independent', async () => {
  const state = async (response) => (await response).json();
  assert.deepEqual(await state(mark(her, 3, 'skin')), { done: false, skin: true, move: false, mind: false });
  assert.deepEqual(await state(mark(her, 3, 'done')), { done: true, skin: true, move: false, mind: false });
  assert.deepEqual(await state(mark(her, 3, 'mind')), { done: true, skin: true, move: false, mind: true });
  assert.deepEqual(await state(mark(her, 3, 'done', false)), { done: false, skin: true, move: false, mind: true });
  assert.deepEqual(await state(mark(her, 4, 'move')), { done: false, skin: false, move: true, mind: false });
});

test('each person sees only their own records', async () => {
  await mark(her, 2);
  await mark(her, 2, 'skin');
  await save(her, 'day-2', 'only hers');
  await save(her, 'opening', 'her\tpage');

  assert.deepEqual(await (await mark(his, 2, 'mind')).json(), { done: false, skin: false, move: false, mind: true });
  assert.deepEqual((await api.read('his')).notes, []);
  assert.equal((await api.read('his', 'day-2')).note.text, '');
  const first = await save(his, 'day-2', 'only his');
  assert.deepEqual([first.status, await first.json()], [200, { rev: 1 }]);
  assert.equal((await api.read('her', 'day-2')).note.text, 'only hers');
  assert.equal((await save(his, 'opening', 'text')).status, 404, 'his book has nothing to fill in on that page');
});

test('only days and pages with something to fill in take a note', async () => {
  for (const page of ['how', 'nothing', 'day-0', 'day-181', 'day-05', 'day-1.5', 'day-', 'a-day-5', 'day-5a', 'day-5\n', 'week-1', 'constructor', '']) {
    assert.equal((await save(her, page, 'text')).status, 404, page);
  }
  assert.equal((await save(her, 'opening', 'text')).status, 200);
});

test('a note is unreadable in the database', async () => {
  await save(his, 'day-3', 'a very private sentence');
  await save(her, 'opening', 'a very private table');
  assert.ok(!(await api.everything()).includes('private'));
  assert.equal((await api.read('his', 'day-3')).note.text, 'a very private sentence');
});

test('every save is encrypted afresh, so equal notes can’t be spotted', async () => {
  const starts = new Set();
  for (let rev = 0; rev < 5; rev++) {
    await save(his, 'day-3', 'same', rev);
    const { sealed } = await api.db.prepare('SELECT sealed FROM notes').first();
    starts.add(sealed.slice(0, 16)); // the 12 random bytes at the front
  }
  assert.equal(starts.size, 5);
});

test('an older copy does not replace a newer note', async () => {
  assert.deepEqual(await (await save(her, 'day-9', 'first', 0)).json(), { rev: 1 });
  assert.deepEqual(await (await save(her, 'day-9', 'second', 1)).json(), { rev: 2 });
  const late = await save(her, 'day-9', 'from another phone', 1);
  assert.equal(late.status, 409);
  assert.deepEqual(await late.json(), { text: 'second', rev: 2 });
  const older = await save(her, 'day-9', 'opened before the first', 0);
  assert.equal(older.status, 409);
  assert.equal((await api.read('her', 'day-9')).note.text, 'second');
});

test('of two copies saved at the same moment one wins and the other is told', async () => {
  const both = await Promise.all(['one', 'two', 'three'].map((text) => save(her, 'day-9', text, 0)));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409, 409]);
  const winner = ['one', 'two', 'three'][both.findIndex((r) => r.status === 200)];
  for (const response of both.filter((r) => r.status === 409)) {
    assert.deepEqual(await response.json(), { text: winner, rev: 1 });
  }
});

test('a note can be emptied, and an older copy still can’t replace it', async () => {
  await save(his, 'day-2', 'something');
  assert.deepEqual(await (await save(his, 'day-2', '', 1)).json(), { rev: 2 });
  assert.deepEqual((await api.read('his')).notes, [], 'empty notes are not listed');
  const late = await save(his, 'day-2', 'something else', 1);
  assert.deepEqual([late.status, await late.json()], [409, { text: '', rev: 2 }]);
});

test('a note keeps Bangla, emoji, tabs and line breaks', async () => {
  const text = 'আজ ভালো লাগছে 🌷👩‍👩‍👧\n\n\tline two   \n<b>&amp;</b> "quotes" \u0000 end';
  await save(her, 'day-1', text);
  assert.equal((await api.read('her', 'day-1')).note.text, text);
  assert.deepEqual((await api.read('her')).notes, [{ page: 'day-1', text }]);
});

test('a note holds 4,000 characters and not more', async () => {
  assert.equal((await save(his, 'day-1', 'অ'.repeat(4000))).status, 200);
  assert.equal((await api.read('his', 'day-1')).note.text.length, 4000);
  assert.equal((await save(his, 'day-2', 'a'.repeat(4001))).status, 413);
});

test('notes with the wrong kind of values are refused', async () => {
  for (const body of [
    { page: 'day-1', text: 5, rev: 0 }, { page: 'day-1', rev: 0 }, { page: 'day-1', text: 'a' },
    { page: 'day-1', text: 'a', rev: -1 }, { page: 'day-1', text: 'a', rev: '0' }, { page: 'day-1', text: 'a', rev: 0.5 },
    { text: 'a', rev: 0 }, null,
  ]) assert.equal((await api.post('/api/note', body, { cookie: his })).status, 400, JSON.stringify(body));
});

test('a note that can’t be decrypted is kept, not replaced', async () => {
  await save(his, 'day-1', 'his words');
  await save(her, 'day-1', 'her words');
  await save(her, 'day-2', 'still fine');
  // Her sealed note put in his place must not open for him.
  await api.db.prepare("UPDATE notes SET sealed = (SELECT sealed FROM notes WHERE who = 'her' AND page = 'day-1') WHERE who = 'his'").run();
  const { note, notes } = await api.read('his', 'day-1');
  assert.deepEqual(note, { text: '', rev: 1, locked: true });
  assert.deepEqual(notes, [{ page: 'day-1', text: '', locked: true }]);
  const over = await save(his, 'day-1', 'something new', 1);
  assert.deepEqual([over.status, await over.json()], [409, { locked: true, text: '', rev: 1 }]);

  // Nor may her own note from one day pass as another day's.
  await api.db.prepare("UPDATE notes SET sealed = (SELECT sealed FROM notes WHERE who = 'her' AND page = 'day-1') WHERE who = 'her' AND page = 'day-2'").run();
  assert.equal((await api.read('her', 'day-2')).note.locked, true);
  assert.equal((await api.read('her', 'day-1')).note.text, 'her words');
});

test('without its key the site keeps old notes and says new ones can’t be saved', { skip: UPLOAD && 'An upload makes its own' }, async () => {
  const keyless = await startApi({ now: DAY_TEN, noteKey: null });
  try {
    const cookie = await keyless.account('his');
    const response = await keyless.post('/api/note', { page: 'day-1', text: 'text', rev: 0 }, { cookie });
    assert.equal(response.status, 503);
    assert.ok(!(await keyless.everything()).includes('text'));
    assert.deepEqual((await keyless.read('his', 'day-1')).note, { text: '', rev: 0, locked: false });
  } finally {
    await keyless.stop();
  }
});

test('a flower is private until its owner switches it on', async () => {
  await mark(her, 1);
  await mark(her, 4);
  await mark(her, 4, 'done', false);
  await mark(her, 5, 'skin');
  await mark(his, 2);
  assert.deepEqual((await api.read('her')).open, { his: null, her: null });

  assert.equal((await api.post('/api/flower', { on: true }, { cookie: her })).status, 200);
  assert.deepEqual((await api.read('her')).open, { his: null, her: [1] });
  assert.equal((await api.post('/api/flower', { on: true }, { cookie: his })).status, 200);
  assert.deepEqual((await api.read('her')).open, { his: [2], her: [1] });
  assert.equal((await api.post('/api/flower', { on: false }, { cookie: her })).status, 200);
  assert.deepEqual((await api.read('her')).open, { his: [2], her: null });
  for (const body of [{ on: 'yes' }, { on: 1 }, {}, null]) assert.equal((await api.post('/api/flower', body, { cookie: her })).status, 400);
});

test('an open flower with no days yet is empty, not hidden', async () => {
  await api.post('/api/flower', { on: true }, { cookie: her });
  assert.deepEqual((await api.read('her')).open, { his: null, her: [] });
});

test('flowers from before the open page had its own list keep their days', async () => {
  const db = await api.empty();
  const run = (statements) => db.batch(statements.map((sql) => db.prepare(sql)));
  const [first, ...later] = readdirSync(new URL('../migrations', import.meta.url)).sort();
  await run(migrations([first]));
  await run([
    "INSERT INTO accounts (who, salt, verifier, flower_open) VALUES ('his', 's', 'v', 1), ('her', 's', 'v', 1)",
    "INSERT INTO days (who, day, done) VALUES ('his', 12, 1), ('his', 3, 1), ('his', 4, 0)",
  ]);
  await run(migrations(later));
  const { his, her } = await openFlowers({ DB: db }, at('2027-01-20 12:00'));
  assert.deepEqual({ his: [...his.done], her: [...her.done] }, { his: [3, 12], her: [] });
});

test('resetting a password keeps the records', async () => {
  await mark(her, 1);
  await save(her, 'day-1', 'kept');
  her = await api.account('her', { key: secret() });
  const { marks, notes } = await api.read('her');
  assert.deepEqual(marks, { 1: { done: true, skin: false, move: false, mind: false } });
  assert.deepEqual(notes, [{ page: 'day-1', text: 'kept' }]);
});

test('a page made for one person can’t save for the other', async () => {
  const wrong = [['/api/mark', { day: 3, what: 'done', on: true }], ['/api/flower', { on: true }], ['/api/note', { page: 'day-3', text: 'hers', rev: 0 }]];
  for (const [path, body] of wrong) {
    assert.equal((await api.post(path, { ...body, who: 'her' }, { cookie: his })).status, 401, path);
    assert.deepEqual(await api.read('his', 'day-3'), await api.read('her', 'day-3'), `${path} changed something`);
    assert.equal((await api.post(path, { ...body, who: 'his' }, { cookie: his })).status, 200, path);
    await api.db.batch([api.db.prepare('DELETE FROM days'), api.db.prepare('DELETE FROM notes'), api.db.prepare('UPDATE accounts SET flower_open = 0')]);
  }
});
