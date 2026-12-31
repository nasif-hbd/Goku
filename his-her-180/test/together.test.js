// The page on which the two see each other's progress. It's shared from the start, either of them can stop that, and
// what is private stays private.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { books } from './fixture.js';
import { at, startApi } from './helpers.js';
import { assertSound, linksOf, tagsOf, textOf } from './html.js';

let api;
let his;
let her;
const LOOKS = { garden: '', dahlia: '; hh180-style=dahlia', coffee: '; hh180-style=coffee' };

before(async () => { api = await startApi({ now: at('2027-01-10 12:00') }); });
beforeEach(async () => {
  await api.clear();
  await api.setNow(at('2027-01-10 12:00'));
  [his, her] = await Promise.all([api.account('his'), api.account('her')]);
});
after(() => api.stop());

async function save(cookie, to, body) {
  const response = await api.post(`/api/${to}`, body, { cookie });
  assert.equal(response.status, 200, `${to} ${JSON.stringify(body)}`);
}
const colour = async (cookie, ...days) => { for (const day of days) await save(cookie, 'mark', { day, what: 'done', on: true }); };
async function open(cookie, path = '/together') {
  const html = await (await api.get(path, { cookie })).text();
  assertSound(html, path);
  return html;
}
/** What the page says about one of them. */
const about = (html, who) => textOf(`<body>${new RegExp(`<div class="one ${who}">([^]*?)</div>`).exec(html)?.[1] ?? ''}`);
const switches = (html) => tagsOf(html).filter((t) => t.attrs['data-act'] === 'together').map((t) => t.attrs['aria-checked']);

test('from the start each sees which days the other has coloured in, and what they drink today', async () => {
  await colour(his, 1, 2, 3, 8, 9);
  await colour(her, 2, 3, 9, 10);
  await save(her, 'water', { day: 10, id: 'glass', on: true, ml: 500 });
  await save(her, 'water', { day: 9, id: 'glass', on: true, ml: 700 });
  for (const [name, look] of Object.entries(LOOKS)) {
    for (const cookie of [his, her]) {
      const html = await open(cookie + look);
      assert.match(about(html, 'his'), /his180 .*5 days coloured in .*2 days in a row .*Day 10 is still open .*0 of 3 litres today/, name);
      assert.match(about(html, 'her'), /her180 .*4 days coloured in .*2 days in a row .*Day 10 is coloured in .*0\.5 of 3 litres today/, name);
      assert.match(textOf(html), /You both coloured in 3 of the same days/, name);
      assert.deepEqual(switches(html), ['true'], name);
    }
  }
});

test('whoever stops sharing isn’t shown to the other any more, and still sees themselves', async () => {
  await colour(his, 4);
  await colour(her, 5, 6);
  await save(her, 'water', { day: 10, id: 'glass', on: true, ml: 500 });
  await save(her, 'plan', { together: false });
  for (const [name, look] of Object.entries(LOOKS)) {
    const forHim = await open(his + look);
    assert.match(about(forHim, 'her'), /^her180 isn’t sharing at the moment\.$/, name);
    assert.doesNotMatch(textOf(forHim), /2 days coloured in|0\.5 of|You both/, name);
    assert.match(about(forHim, 'his'), /1 day coloured in/, name);
    assert.deepEqual(switches(forHim), ['true'], name);
    const forHer = await open(her + look);
    assert.match(about(forHer, 'her'), /2 days coloured in/, name);
    assert.match(about(forHer, 'her'), /Only you see this/, name);
    assert.match(about(forHer, 'his'), /1 day coloured in/, name);
    assert.deepEqual(switches(forHer), ['false'], name);
    assert.deepEqual(switches(await open(her + look, '/settings')), ['false'], name);
  }
  await save(her, 'plan', { together: true });
  assert.match(about(await open(his), 'her'), /2 days coloured in/);
});

test('the pictures don’t give away what somebody has stopped sharing', async () => {
  for (const look of Object.values(LOOKS)) {
    await save(her, 'plan', { together: false });
    const before = await open(his + look);
    await colour(her, 1, 2, 3);
    await save(her, 'water', { day: 10, id: 'glass', on: true });
    assert.equal(await open(his + look), before);
    await save(her, 'plan', { together: true });
    assert.notEqual(await open(his + look), before);
    await api.clear();
    [his, her] = await Promise.all([api.account('his'), api.account('her')]);
  }
});

test('nothing else about somebody ever gets there', async () => {
  const before = {};
  for (const [name, look] of Object.entries(LOOKS)) before[name] = await open(his + look);
  for (const what of ['skin', 'move', 'mind']) await save(her, 'mark', { day: 10, what, on: true });
  await save(her, 'mood', { day: 10, mood: 'low' });
  await save(her, 'rituals', { day: 10, add: { id: 'secret', title: 'Something only she knows', time: 'any' } });
  await save(her, 'ritual', { day: 10, id: 'secret', on: true });
  await save(her, 'note', { page: 'day-10', rev: 0, text: 'a private thought' });
  await save(her, 'answer', { day: 10, question: books.her.questions.list[0].id, answer: 0 });
  await save(her, 'plan', { glass: 300, goal: 3000 });
  await save(her, 'plan', { share: true });
  for (const [name, look] of Object.entries(LOOKS)) assert.equal(await open(his + look), before[name], name);
});

test('water that can’t be opened with this key is left out, and so is whether somebody shares', async () => {
  await colour(her, 1);
  await save(her, 'water', { day: 10, id: 'glass', on: true });
  await api.db.prepare("UPDATE drawers SET sealed = 'AAAA' || substr(sealed, 5) WHERE who = 'her' AND name = 'day-10'").run();
  assert.match(about(await open(his), 'her'), /1 day coloured in/);
  assert.doesNotMatch(about(await open(his), 'her'), /litres/);
  await save(her, 'plan', { together: true });
  await save(her, 'plan', { together: false });
  await api.db.prepare("UPDATE drawers SET sealed = 'AAAA' || substr(sealed, 5) WHERE who = 'her' AND name = 'plan'").run();
  assert.match(about(await open(his), 'her'), /isn’t sharing/, 'nobody can tell what she had chosen');
});

test('before Day 1 and after Day 180 there is no today on it', async () => {
  await colour(his, 1);
  for (const when of ['2026-12-31 12:00', '2027-07-01 12:00']) {
    await api.setNow(at(when));
    for (const look of Object.values(LOOKS)) assert.doesNotMatch(textOf(await open(her + look)), /Today is|litres today/, when);
  }
});

test('people get there from the menu, a day, all days and the settings, and it says what is shared', async () => {
  for (const [name, look] of Object.entries(LOOKS)) {
    for (const path of ['/today', '/flower', '/settings']) assert.ok(linksOf(await open(her + look, path)).includes('/together'), `${name} ${path}`);
    const says = textOf(await open(her + look));
    assert.match(says, /his180 sees which days you’ve coloured in, how many in a row, and what you drink today\. Never your notes, mood, ticks, rituals or notebook/, name);
    assert.match(textOf(await open(her + look, '/day/10')), /his180 can see this and your coloured days/, name);
    await save(her, 'plan', { together: false });
    assert.doesNotMatch(textOf(await open(her + look, '/day/10')), /his180 can see/, name);
    await save(her, 'plan', { together: true });
  }
  assert.equal((await api.get('/together')).headers.get('Location'), '/login?to=%2Ftogether');
});

test('only yes or no can be said to it', async () => {
  for (const together of [1, 'true', null]) assert.equal((await api.post('/api/plan', { together }, { cookie: her })).status, 400);
  assert.equal((await api.post('/api/plan', { together: false })).status, 401);
});
