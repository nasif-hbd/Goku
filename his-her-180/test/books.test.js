// The real books on the real pages. Skipped where private/ is missing, as on GitHub.
// Nothing in this file may say what is in them.

import { after, before, test as run } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { PHOTO_DAYS } from '../src/calendar.js';
import { at, plain, startApi, WAYS_IN } from './helpers.js';
import { assertSays, assertSound, bookTexts, crawl, linksOf, tagsOf, textOf, typedCells } from './html.js';

const place = (who) => new URL(`../private/${who}.json`, import.meta.url);
const here = existsSync(place('his')) && existsSync(place('her'));
const test = (name, body) => run(name, { skip: !here && 'The books are not in here' }, body);

const books = {};
const cookies = {};
let api;

before(async () => {
  if (!here) return;
  for (const who of ['his', 'her']) books[who] = JSON.parse(readFileSync(place(who), 'utf8'));
  api = await startApi({ entry: './entry-real.js', now: at('2027-06-29 12:00') });
  for (const who of ['his', 'her']) cookies[who] = await api.account(who);
});
after(() => api?.stop());

const textsIn = (value) => (typeof value === 'string' ? [value]
  : value && typeof value === 'object' ? Object.values(value).flatMap(textsIn) : []);
const other = { his: 'her', her: 'his' };

test('every page of both books opens, and says all that the book says, in its order', async () => {
  for (const who of ['his', 'her']) {
    const book = books[who];
    assert.equal(book.days.length, 180);
    assert.equal(book.weeks.length, 26);
    assert.deepEqual([...book.order].sort(), Object.keys(book.pages).sort());

    const pages = await crawl((path) => api.get(path, { cookie: cookies[who] }), '/flower');
    for (const [path, html] of pages) assertSound(html, `${who} ${path}`);
    const texts = bookTexts(book, { dated: false });
    assert.equal(texts.length, 4 + book.order.length + 26 + 180);
    for (const [path, said] of texts) {
      assert.ok(pages.has(path), `${who}: nothing leads to ${path}`);
      assertSays(pages.get(path), said, `${who} ${path}`);
    }

    // Many sentences are in both books. The long ones that aren't must stay with their owner.
    const own = texts.map(([, said]) => said.join('')).join('\n');
    const theirs = textsIn(books[other[who]]).filter((text) => text.length >= 40 && !own.includes(text));
    assert.ok(theirs.length > 100);
    const all = [...pages].filter(([path]) => path !== '/').map(([, html]) => textOf(html)).join('\n');
    for (const text of theirs) assert.ok(!all.includes(text), `${who} can read what only ${other[who]} should: ${text}`);
  }
});

test('the days for a photo are the ones both books name', () => {
  for (const who of ['his', 'her']) {
    const lists = textsIn(books[who]).flatMap((text) => text.match(/\bDays \d+(?:, \d+)+ and \d+/g) ?? []);
    assert.ok(lists.length > 0);
    for (const list of lists) assert.deepEqual(list.match(/\d+/g).map(Number), PHOTO_DAYS);
  }
});

test('what goes online has both books and the real clock', async () => {
  const site = await startApi({ entry: '../src/index.js', now: Date.now() });
  try {
    for (const who of ['his', 'her']) {
      const cookie = await site.account(who);
      assertSays(await (await site.get('/cover', { cookie })).text(), books[who].cover.title, who);
    }
    await api.setNow(Date.now());
    const [says, expected] = await Promise.all([site, api].map(async (x) => textOf(await (await x.get('/')).text())));
    assert.equal(says, expected);
  } finally {
    await api.setNow(at('2027-06-29 12:00'));
    await site.stop();
  }
});

test('neither can open a page that only the other’s book has', async () => {
  for (const who of ['his', 'her']) {
    const theirs = books[other[who]].order.filter((id) => !(id in books[who].pages));
    assert.ok(theirs.length > 0);
    for (const id of theirs) assert.equal((await api.get(`/book/${id}`, { cookie: cookies[who] })).status, 404, id);
  }
});

test('without a login nothing of the books can be read', async () => {
  const said = ['his', 'her'].flatMap((who) => textsIn(books[who]))
    .filter((text) => text.trim().length > 12 && !/^\w+day \d+ \w+$/.test(text));
  for (const path of ['/', ...WAYS_IN, '/start', '/no-such-page']) {
    const html = await (await api.get(path)).text();
    for (const text of said) assert.ok(!textOf(html).includes(text), `${path} says ${text}`);
    for (const to of linksOf(html)) assert.ok(['/', ...WAYS_IN].includes(plain(to)), `${path} links to ${to}`);
  }
  for (const who of ['his', 'her']) {
    const paths = bookTexts(books[who]).map(([path]) => path);
    for (const path of paths) assert.equal((await api.get(path)).status, 303, path);
  }
});

test('every page to fill in, and every day, takes a note and gives it back', async () => {
  const toFill = (who) => books[who].order.filter((id) => books[who].pages[id].blocks.some((block) => block.t === 'fill'));
  assert.ok(toFill('his').length + toFill('her').length > 0);
  for (const who of ['his', 'her']) {
    const cookie = cookies[who];
    const fill = toFill(who);
    for (const page of [...fill, ...Array.from({ length: 180 }, (_, i) => `day-${i + 1}`)]) {
      const text = `${who} on ${page}`;
      assert.equal((await api.post('/api/note', { page, text, rev: 0 }, { cookie })).status, 200, page);
      assert.equal((await api.read(who, page)).note.text, text);
      if (fill.includes(page)) {
        const html = await (await api.get(`/book/${page}`, { cookie })).text();
        assert.equal(typedCells(html)[0], text);
        const cells = tagsOf(html).filter((t) => 'data-cell' in t.attrs);
        assert.ok(cells.reduce((sum, { attrs }) => sum + Number(attrs.maxlength) + 1, 0) <= 4001, `${page} can hold more than a note can`);
      }
    }
    // All of them are in the lists, once, a month at a time.
    const listOf = async (path) => (await api.get(path, { cookie })).text();
    const parts = new Set(linksOf(await listOf('/notes')).filter((to) => to.startsWith('/notes/')));
    assert.equal(parts.size, 6 + (fill.length > 0));
    const lists = (await Promise.all([...parts].map(listOf))).map(textOf).join('\n');
    assert.deepEqual(lists.match(/h(is|er) on [\w-]+/g).sort(), [...fill, ...Array.from({ length: 180 }, (_, i) => `day-${i + 1}`)].map((page) => `${who} on ${page}`).sort());
  }
});
