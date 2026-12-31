// The notebook: pages of one's own, beside the notes on the days.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { at, startApi } from './helpers.js';
import { assertSays, assertSound, linksOf, tagsOf, textOf } from './html.js';

let api;
let his;
let her;

before(async () => { api = await startApi({ now: at('2027-01-10 12:00') }); });
beforeEach(async () => {
  await api.clear();
  await api.setNow(at('2027-01-10 12:00'));
  [his, her] = await Promise.all([api.account('his'), api.account('her')]);
});
after(() => api.stop());

const EMPTY = { topic: '', link: '', text: '' };
const save = (cookie, id, page, rev = 0) => api.post('/api/page', { id, rev, ...EMPTY, ...page }, { cookie });
const read = async (path, cookie) => (await api.get(path, { cookie })).text();
/** The titles on the list, in its order. */
const titles = (html) => [...html.matchAll(/<h3><a href="\/notebook\/[\w-]+">([^<]*)<\/a><\/h3>/g)].map(([, title]) => title);

test('a page is kept as it was written, and can be changed and thrown away', async () => {
  assert.match(textOf(await read('/notebook', her)), /Nothing here yet/);
  const page = { title: 'A <b>recipe</b>', topic: 'Food & drink', link: 'https://example.com/?a=1&b=2', text: 'First line\n\n<script>alert(1)</script> last' };
  assert.deepEqual(await (await save(her, 'recipe-1', page)).json(), { rev: 1 });

  const list = await read('/notebook', her);
  assertSound(list, 'the list');
  assertSays(list, ['Notebook', 'A <b>recipe</b>', 'Food & drink', '10 January', 'First line'], 'the list');
  const open = await read('/notebook/recipe-1', her);
  assertSound(open, 'the page');
  const fields = tagsOf(open);
  assert.equal(fields.find((t) => t.attrs.name === 'title').attrs.value, page.title);
  assert.equal(fields.find((t) => t.attrs.name === 'link').attrs.value, page.link);
  assert.match(textOf(open), /First line <script>alert\(1\)<\/script> last/);
  const [away] = fields.filter((t) => t.attrs.href === page.link);
  assert.deepEqual([away.attrs.target, away.attrs.rel], ['_blank', 'noreferrer']);

  assert.deepEqual(await (await save(her, 'recipe-1', { ...page, title: 'Changed' }, 1)).json(), { rev: 2 });
  assert.deepEqual(titles(await read('/notebook', her)), ['Changed']);
  assert.equal((await api.post('/api/page/remove', { id: 'recipe-1' }, { cookie: her })).status, 200);
  assert.deepEqual(titles(await read('/notebook', her)), []);
  assert.equal((await api.get('/notebook/recipe-1', { cookie: her })).status, 404);
});

test('the newest is first, and a search looks through titles, topics and texts', async () => {
  await save(her, 'a', { title: 'Oats', text: 'with BANANA' });
  await api.setNow(at('2027-01-11 08:00'));
  await save(her, 'b', { title: 'Banana bread', text: 'flour' });
  await api.setNow(at('2027-01-12 08:00'));
  await save(her, 'c', { title: 'Walks', topic: 'Outside', text: 'by the river' });
  assert.deepEqual(titles(await read('/notebook', her)), ['Walks', 'Banana bread', 'Oats']);
  assert.deepEqual(titles(await read('/notebook?q=banana', her)), ['Banana bread', 'Oats']);
  assert.deepEqual(titles(await read('/notebook?q=OUTSIDE', her)), ['Walks']);
  assert.deepEqual(titles(await read('/notebook?q=river%20walks', her)), ['Walks'], 'every word, in any place');
  const none = await read('/notebook?q=%3Cb%3E%22', her);
  assertSound(none, 'a search with nothing in it');
  assert.match(textOf(none), /Nothing has all of these words: <b>"/);
  assert.equal(tagsOf(none).find((t) => t.attrs.name === 'q').attrs.value, '<b>"');
});

test('what another device has changed meanwhile isn’t overwritten, and a save that arrives twice counts once', async () => {
  assert.equal((await save(her, 'a', { title: 'One' })).status, 200);
  assert.deepEqual(await (await save(her, 'a', { title: 'One' })).json(), { rev: 1 }, 'the same again, as its answer got lost');
  assert.equal((await save(her, 'a', { title: 'Two' }, 1)).status, 200);
  const late = await save(her, 'a', { title: 'Three' }, 1);
  assert.equal(late.status, 409);
  assert.deepEqual(await late.json(), { rev: 2 });
  assert.deepEqual(titles(await read('/notebook', her)), ['Two']);
  assert.equal((await save(her, 'a', { title: 'Three' }, 2)).status, 200, 'after having been told');
  await api.post('/api/page/remove', { id: 'a' }, { cookie: her });
  assert.equal((await save(her, 'a', { title: 'Four' }, 3)).status, 409, 'thrown away elsewhere');
});

test('a page needs a title, and nothing longer than the fields allow', async () => {
  for (const odd of [{ title: '' }, { title: '  ' }, { title: 'x'.repeat(121) }, { title: 5 }, { text: 'x'.repeat(4001) }, { text: null }, { topic: 'x'.repeat(41) },
    { link: 'javascript:alert(1)' }, { link: 'example.com' }, { link: `https://example.com/${'x'.repeat(500)}` }, { id: 'a/b' }, { id: '' }, { rev: -1 }, { rev: '0' }]) {
    const { id = 'a', rev = 0, ...page } = odd;
    assert.equal((await save(her, id, { title: 'Fine', ...page }, rev)).status, 400, JSON.stringify(odd).slice(0, 60));
  }
  assert.equal((await api.post('/api/page', { id: 'a', rev: 0, title: 'x', ...EMPTY })).status, 401);
  for (let i = 0; i < 200; i += 20) await Promise.all(Array.from({ length: 20 }, (_, j) => save(her, `p-${i + j}`, { title: `Page ${i + j}` })));
  assert.equal((await save(her, 'one-more', { title: 'One more' })).status, 413);
  assert.equal((await save(her, 'p-7', { title: 'Changed' }, 1)).status, 200, 'the ones that are there can still be changed');
});

test('a notebook is only its owner’s', async () => {
  await save(her, 'secret-1', { title: 'Lighthouse', text: 'Peppermint' });
  assert.doesNotMatch(await api.everything(), /Lighthouse|Peppermint/, 'sealed');
  assert.doesNotMatch(await read('/notebook', his), /Lighthouse/);
  assert.equal((await api.get('/notebook/secret-1', { cookie: his })).status, 404);
  assert.equal((await api.post('/api/page/remove', { id: 'secret-1' }, { cookie: his })).status, 200, 'there’s nothing of his by that name');
  assert.deepEqual(titles(await read('/notebook', her)), ['Lighthouse']);
  assert.equal((await api.get('/notebook')).headers.get('Location'), '/login?to=%2Fnotebook');
});

test('every look has the notebook, with a way to it from the notes and back', async () => {
  await save(her, 'a', { title: 'Something', topic: 'Topic', text: 'Text', link: 'https://example.com' });
  for (const chosen of ['', '; hh180-style=dahlia', '; hh180-style=coffee']) {
    for (const path of ['/notebook', '/notebook?q=some', '/notebook/new', '/notebook/a']) assertSound(await read(path, her + chosen), path + chosen);
    assert.ok(linksOf(await read('/notes', her + chosen)).includes('/notebook'));
    assert.ok(linksOf(await read('/notebook', her + chosen)).includes('/notes'));
    assert.ok(linksOf(await read('/notebook', her + chosen)).includes('/notebook/new'));
  }
});
