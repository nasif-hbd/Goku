// The file a person can save with everything they have recorded.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { at, startApi } from './helpers.js';
import { assertSays, assertSound, tagsOf, textOf } from './html.js';

let api;
let his;
let her;

before(async () => { api = await startApi({ now: at('2027-06-29 20:00') }); });
beforeEach(async () => {
  await api.clear();
  await api.setNow(at('2027-06-29 20:00'));
  [his, her] = await Promise.all([api.account('his'), api.account('her')]);
});
after(() => api.stop());

const mark = (cookie, day, what = 'done', on = true) => api.post('/api/mark', { day, what, on }, { cookie });
const save = (cookie, page, text, rev = 0) => api.post('/api/note', { page, text, rev }, { cookie });

/** How many parts the button in the settings asks for. */
async function partsFor(cookie) {
  const page = await (await api.get('/settings', { cookie })).text();
  return Number(tagsOf(page).find((t) => t.attrs['data-act'] === 'copy').attrs['data-parts']);
}

/** The whole file, put together the way public/record.js does it. */
async function copy(cookie) {
  const answers = await Promise.all(Array.from({ length: await partsFor(cookie) }, async (_, part) => {
    const response = await api.post('/api/copy', { part }, { cookie });
    assert.equal(response.status, 200, `part ${part}`);
    return response.json();
  }));
  const [name, ...others] = new Set(answers.map((answer) => answer.name));
  assert.deepEqual(others, [], 'one name for all parts');
  const parts = answers.map((answer) => answer.html);
  return { name, parts, html: parts.join('') };
}

const coloured = (html) => tagsOf(html).filter((t) => /^dot\b.* on\b/.test(t.attrs.class ?? '')).length;

test('the file has everything a person recorded, in the order of the book', async () => {
  for (const [page, text] of [['day-180', 'the last'], ['day-32', 'in February'], ['day-9', 'ninth <i>day</i>\nand a second line'],
    ['opening', '1 Jan\t<b>two</b>\tthree\n\t\tlast cell']]) await save(her, page, text);
  await mark(her, 9);
  await mark(her, 9, 'skin');
  await mark(her, 9, 'mind');
  await mark(her, 10, 'move');
  await mark(her, 33);
  await mark(her, 34);
  await mark(her, 34, 'done', false);

  const { html } = await copy(her);
  assertSays(html, ['her180', 'Saved on Tuesday 29 June 2027',
    'Filled-in pages', 'her opening', '1 Jan', '<b>two</b>', 'three', 'last cell',
    'January', 'Day 9', 'Saturday 9 January', 'Coloured in', 'skin, mind', 'ninth <i>day</i>', 'and a second line',
    'Day 10', 'Sunday 10 January', 'movement',
    'February', 'Day 32', 'in February', 'Day 33', 'Coloured in',
    'June', 'Day 180', 'Tuesday 29 June', 'the last'], 'the file');
  assert.doesNotMatch(textOf(html), /Day 8\b|Day 34\b|March/, 'nothing about days with nothing recorded');
  assert.equal(coloured(html), 2, 'the flower as it is now');
  const days = tagsOf(html).filter((t) => t.name === 'article');
  assert.deepEqual(days.map((t) => t.attrs.class), [undefined, 'day on', 'day', 'day', 'day on', 'day'], 'the coloured days have their dot');
});

test('the file needs nothing but itself, and runs nothing', async () => {
  await save(her, 'day-9', '<script>alert(1)</script>');
  await mark(her, 9);
  const { html } = await copy(her);
  assertSound(html.replace(/<style>[^<]*<\/style>/, ''), 'the file');
  assert.equal(html.match(/<style>/g).length, 1);
  assert.doesNotMatch(html, /url\(|@import/);
  for (const { name, attrs } of tagsOf(html)) {
    assert.ok(!['script', 'link', 'a', 'img', 'iframe', 'form'].includes(name), name);
    assert.ok(!('src' in attrs || 'href' in attrs), name);
  }
  // Even if a note ever got through as markup, a browser that opens the file from a disk wouldn't run it.
  const policy = tagsOf(html).find((t) => t.attrs['http-equiv'] === 'Content-Security-Policy').attrs.content;
  assert.equal(policy, "default-src 'none'; style-src 'unsafe-inline'");
});

test('a part has ten days at most, so the free plan can make it, and each month has one heading', async () => {
  for (let day = 9; day <= 34; day++) await (day % 2 ? save(her, `day-${day}`, `note ${day}`) : mark(her, day));
  const { parts, html } = await copy(her);
  assert.deepEqual(parts.map((part) => part.match(/<article/g)?.length ?? 0).filter(Boolean), [2, 10, 10, 4]);
  assert.deepEqual([...html.matchAll(/<h2>(.*?)<\/h2>/g)].map(([, name]) => name), ['January', 'February']);
  assertSays(html, ['January', ...Array.from({ length: 23 }, (_, i) => `Day ${i + 9}`), 'February', 'Day 32', 'Day 33', 'Day 34'], 'the file');
});

test('each person’s file has only their own records', async () => {
  await save(his, 'day-9', 'only his');
  await mark(his, 9);
  await save(her, 'day-9', 'only hers');
  await save(her, 'day-12', 'only hers');
  const [hisFile, herFile] = [await copy(his), await copy(her)];
  assert.match(hisFile.html, /only his/);
  assert.doesNotMatch(hisFile.html, /hers|her180|Day 12/);
  assert.match(herFile.html, /only hers/);
  assert.doesNotMatch(herFile.html, /only his|his180/);
  assert.equal((await api.post('/api/copy', { part: 0 })).status, 401);
  assert.equal((await api.post('/api/copy', { part: 0, who: 'his' }, { cookie: her })).status, 401, 'a page left open by him');
});

test('the file is named after its book and the day it was saved', async () => {
  assert.equal((await copy(her)).name, 'her180-2027-06-29.html');
  await api.setNow(at('2026-12-27 00:30'));
  const early = await copy(his);
  assert.equal(early.name, 'his180-2026-12-27.html');
  assertSays(early.html, ['his180', 'Saved on Sunday 27 December 2026', 'Nothing is recorded yet.'], 'an empty file');
  assert.doesNotMatch((await copy(her)).html, /January/);
});

test('a note that can’t be opened is mentioned in the file', async () => {
  await save(her, 'day-9', 'text');
  await save(her, 'opening', 'text');
  await api.db.prepare("UPDATE notes SET sealed = 'AAAA'").run();
  assert.equal(textOf((await copy(her)).html).match(/can’t be opened/g).length, 2);
});

test('parts that don’t exist are refused', async () => {
  const parts = await partsFor(her);
  assert.equal(parts, 25, 'the flower, the filled-in pages, ten days at a time, the notebook and the conversations');
  for (const part of [-1, parts, 0.5, '0', null, undefined]) {
    assert.equal((await api.post('/api/copy', { part }, { cookie: her })).status, 400, String(part));
  }
});

test('the file also has water, mood, rituals, answers, the notebook and the conversations', async () => {
  const send = (to, body) => api.post(`/api/${to}`, body, { cookie: her });
  for (const [to, body] of [
    ['water', { day: 9, id: 'a', on: true, ml: 750 }], ['water', { day: 9, id: 'b', on: true }], ['mood', { day: 12, mood: 'good' }],
    ['rituals', { day: 9, add: { id: 'r', title: 'Stretch <slowly>', time: 'any' } }], ['ritual', { day: 9, id: 'r', on: true }],
    ['rituals', { day: 9, remove: 'r' }], ['answer', { day: 9, question: 'much', answer: 1 }],
    ['page', { id: 'p', rev: 0, title: 'A page', topic: 'Topic', link: 'https://example.com', text: 'of <my> own' }],
  ]) assert.equal((await send(to, body)).status, 200, to);
  await api.post('/api/mark', { day: 33, what: 'done', on: true }, { cookie: her });
  const { html } = await copy(her);
  assertSays(html, ['January', 'Day 9', 'Water: 1 litre', 'Own rituals: Stretch <slowly>', 'How much? A lot', 'Day 12', 'Felt: Good', 'February', 'Day 33',
    'Notebook', 'A page', 'Topic', 'https://example.com', 'of <my> own'], 'the file');
  assert.doesNotMatch(textOf((await copy(his)).html), /Water|Notebook|Felt/);
});
