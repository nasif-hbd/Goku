// Every page that Garden, Pine and Dahlia share, in one of the three: Garden, or the one that LOOK says. pine.test.js and
// dahlia.test.js do all of this again for theirs.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { blocksOf, inline } from '../src/blocks.js';
import { fileAt, folderOf } from '../src/files.js';
import { PLACES } from '../src/dahlia.js';
import { DOTS } from '../src/flower.js';
import * as skins from '../src/skins.js';
import { books } from './fixture.js';
import { at, plain, SITE, startApi, WAYS_IN } from './helpers.js';
import { assertSays, assertSound, bookTexts, crawl, linksOf, nameOf, SWITCH, tagsOf, textOf, typedCells, typedNote } from './html.js';

let api;
let his;
let her;
const DAY_TEN = at('2027-01-10 12:00');

const LOOK = process.env.LOOK ?? 'garden';
const { page, drawing } = skins[LOOK];
/** What a day is in the flower of this look. */
const DAY_IS = drawing.oneDay;
const STYLES = LOOK === 'garden' ? ['app.css'] : ['app.css', `${LOOK}.css`];

before(async () => { api = await startApi({ now: DAY_TEN, look: LOOK }); });
beforeEach(async () => {
  await api.clear();
  await api.setNow(DAY_TEN);
  [his, her] = await Promise.all([api.account('his'), api.account('her')]);
});
after(() => api.stop());

async function open(path, cookie) {
  const response = await api.get(path, { cookie });
  return { status: response.status, to: response.headers.get('Location'), headers: response.headers, html: await response.text() };
}

async function ok(request) {
  assert.equal((await request).status, 200);
}
const mark = (cookie, day, what = 'done') => ok(api.post('/api/mark', { day, what, on: true }, { cookie }));
const save = (cookie, page, text) => ok(api.post('/api/note', { page, text, rev: 0 }, { cookie }));
const showFlower = (cookie, on = true) => ok(api.post('/api/flower', { on }, { cookie }));

/** The page itself, without the menu, the bar and the foot. test/frame.test.js looks at those. */
const mainOf = (html) => /<main\b[^>]*>([^]*)<\/main>/.exec(html)[1];
const having = (html, attribute) => tagsOf(html).filter((t) => attribute in t.attrs);
/** The days in the flowers on a page that are marked as `what`. A flower that only stands beside a title has none. */
const daysThatAre = (what, html) => having(html.replace(/<span class="plant [^]*?<\/svg><\/span>/g, ''), 'class')
  .filter((t) => t.name !== (DAY_IS === 'dot' ? 'use' : 'a') && t.attrs.class.startsWith(`${DAY_IS} `) && t.attrs.class.split(' ').includes(what));
const coloured = (html) => daysThatAre('on', html).length;
const plants = (html) => [...html.matchAll(/<span class="plant solid" data-solid="(?:his|her)"><svg [^>]*>/g)].map(([tags]) => tagsOf(tags).at(-1));
const flowerNamed = (html, start) => having(html, 'aria-label').find((t) => t.name === 'svg' && t.attrs['aria-label'].startsWith(start)).attrs['aria-label'];

/** Every text in a value, however deep. */
const textsIn = (value) => (typeof value === 'string' ? [value]
  : value && typeof value === 'object' ? Object.values(value).flatMap(textsIn) : []);

const PRIVATE = ['/today', '/day/1', '/day/180', '/week/1', '/flower', '/book', '/book/opening', '/cover', '/closing', '/notes', '/settings'];

// The open page

test('the open page shows both flowers and nothing private', async () => {
  for (const cookie of [his, her]) {
    await showFlower(cookie);
    await mark(cookie, 3);
    await mark(cookie, 4, 'mind');
    await save(cookie, 'day-3', 'a private thought');
  }
  for (const path of ['/', ...WAYS_IN, '/start']) {
    const { status, html } = await open(path);
    assert.equal(status, 200);
    assertSound(html, path);
    assert.doesNotMatch(html, /private thought/);
    const text = textOf(html);
    for (const said of textsIn(books)) {
      if (said.trim().length < 8) continue;
      assert.ok(!text.includes(said), `${path} says ${said}`);
    }
    for (const to of linksOf(html)) assert.ok(['/', ...WAYS_IN].includes(plain(to)), `${path} links to ${to}`);
  }
  const { html } = await open('/');
  assert.equal(coloured(html), 2, 'Day 3 in each flower, and not the day that only has a tick');
  assert.match(flowerNamed(html, 'his180'), /1 day coloured in/);
  assert.match(flowerNamed(html, 'her180'), /1 day coloured in/);
});

test('the open page costs the same after 180 days as after one', async () => {
  // Anyone can open it as often as they like, and the free plan counts every row that is read.
  await api.setNow(at('2027-06-29 20:00'));
  for (const cookie of [his, her]) {
    await showFlower(cookie);
    for (let day = 1; day <= 180; day++) await mark(cookie, day);
  }
  await api.rows();
  const { html } = await open('/');
  assert.equal(coloured(html), 360);
  assert.deepEqual(await api.rows(), { read: 4, written: 0 });
});

test('a flower that is off says so and shows no days', async () => {
  await mark(his, 3);
  await mark(his, 5);
  await mark(her, 3);
  await showFlower(his);
  const { html } = await open('/');
  assert.equal(coloured(html), 2, 'only his');
  assert.match(flowerNamed(html, 'his180'), /2 days coloured in/);
  assert.equal(flowerNamed(html, 'her180'), 'her180, kept private');
  assert.match(textOf(html), /Kept private/);

  await showFlower(his, false);
  assert.equal(coloured((await open('/')).html), 0);
});

test('the open page says for whoever is logged in which day it is, or when Day 1 is', async () => {
  const says = async (cookie) => {
    const { html } = await open('/', cookie);
    return textOf(html.slice(0, html.indexOf('<div class="flowers">'))).replace(`Holy Glow Up ${SWITCH} `, '');
  };
  for (const [moment, own] of [
    ['2026-12-25 12:00', '7 days to go Day 1 is Friday 1 January.'],
    ['2026-12-31 23:59', '1 day to go Day 1 is Friday 1 January.'],
    ['2027-01-01 00:00', 'Day 1 Friday 1 January'],
    ['2027-02-11 09:00', 'Day 42 Thursday 11 February'],
    ['2027-06-29 23:59', 'Day 180 Tuesday 29 June'],
    ['2027-06-30 00:00', 'Day 180 The last day was Tuesday 29 June.'],
  ]) {
    await api.setNow(at(moment));
    assert.equal(await says(her), `${own} Open today’s page`, moment);
    assert.equal(await says(), '180 days Side by side, each at their own pace. Log in', moment);
  }
});

test('each flower on the open page marks today, and only a private one says that it’s private', async () => {
  await mark(her, 9);
  await showFlower(her);
  const { html } = await open('/');
  const [his180, her180] = [...html.matchAll(/<figure class="card (\w+)">([^]*?)<\/figure>/g)].map(([, who, inside]) => ({
    who, says: textOf(`<body>${inside}`), solid: inside.includes(`data-solid="${who}"`), today: daysThatAre('now', inside).length,
  }));
  assert.deepEqual(his180, { who: 'his', says: 'his180 Kept private', solid: true, today: 0 });
  assert.deepEqual(her180, { who: 'her', says: 'her180', solid: true, today: 1 });
});

test('the open page leads to the login, or to today’s page for someone logged in', async () => {
  assert.ok(linksOf((await open('/')).html).includes('/login'));
  const { html } = await open('/', her);
  assert.ok(linksOf(html).includes('/today'));
  assert.ok(!linksOf(html).includes('/login'));
});

// Getting in

test('every private page asks for a login', async () => {
  for (const path of PRIVATE) {
    const { status, to, html } = await open(path);
    assert.equal(status, 303, path);
    const target = new URL(to, SITE);
    assert.equal(target.pathname, '/login');
    assert.equal(target.searchParams.get('to'), path);
    assert.equal(html, '');
  }
  await api.post('/api/logout', {}, { cookie: her });
  assert.equal((await open('/today', her)).status, 303, 'after logging out');
});

test('the login page returns only to a path on this site', async () => {
  const goes = async (to) => having((await open(`/login?to=${encodeURIComponent(to)}`)).html, 'data-form')[0].attrs['data-to'];
  for (const to of PRIVATE) assert.equal(await goes(to), to);
  for (const to of ['//example.com', 'https://example.com', '/\\example.com', '/\t/example.com', '/.//example.com',
    'javascript:alert(1)', '/api/logout', '/login', '/', '', '/day/3?x=1', '/today//example.com', '/today\n//example.com']) {
    assert.equal(await goes(to), '/today', JSON.stringify(to));
  }
  for (const path of PRIVATE) {
    for (const to of [`//example.com${path}`, `https://example.com${path}`, `${path}//example.com`, `${path}\n`]) {
      assert.equal(await goes(to), '/today', JSON.stringify(to));
    }
  }
  assert.equal(having((await open('/login')).html, 'data-form')[0].attrs['data-to'], '/today');
});

test('someone already logged in goes straight on from the login page', async () => {
  assert.deepEqual([(await open('/login?to=/day/3', her)).status, (await open('/login?to=/day/3', her)).to], [303, '/day/3']);
  assert.equal((await open('/login?to=//example.com', her)).to, '/today');
});

test('the login page carries what a phone needs to work out each password, and nothing it could log in with', async () => {
  const { results } = await api.db.prepare('SELECT who, salt, verifier FROM accounts ORDER BY who').all();
  const { html } = await open('/login');
  const choices = tagsOf(html).filter((t) => t.attrs.name === 'who').sort((a, b) => (a.attrs.value < b.attrs.value ? -1 : 1));
  assert.deepEqual(choices.map((t) => [t.attrs.value, t.attrs['data-salt']]), results.map((row) => [row.who, row.salt]));
  for (const { verifier } of results) assert.ok(!html.includes(verifier));
});

test('pages without a book show both flowers, without any days', async () => {
  await mark(her, 9);
  await showFlower(her);
  for (const path of ['/start', '/nowhere']) {
    const { html } = await open(path, her);
    assertSound(html, path);
    assert.equal(plants(html).length, 2, path);
    assert.equal(coloured(html), 0, path);
  }
});

test('each book to choose on the login page shows its flower', async () => {
  const { html } = await open('/login');
  for (const who of ['his', 'her']) {
    const [, choice] = html.match(new RegExp(`<label class="pick ${who}">([^]*?)</label>`));
    assert.deepEqual(plants(choice).map((t) => t.attrs['aria-hidden']), ['true']);
    assert.ok(choice.includes(`data-solid="${who}"`));
  }
  const ids = having(html, 'id').map((t) => t.attrs.id);
  assert.equal(new Set(ids).size, ids.length, 'its colours and shapes are there once, in the flower before it');
  for (const [, id] of html.matchAll(/(?:url\(|href=")#([\w-]+)/g)) if (id !== 'main') assert.ok(ids.includes(id), id);
});

test('before someone has used their set-up link, the login page says so', async () => {
  await api.clear();
  await api.account('her');
  const { html } = await open('/login');
  const choice = (who) => tagsOf(html).find((t) => t.attrs.name === 'who' && t.attrs.value === who).attrs;
  assert.ok('disabled' in choice('his') && !('disabled' in choice('her')));
  assert.match(textOf(html), /his180 has no password yet To choose one, open the set-up link you were sent\./);
  assert.doesNotMatch(textOf(html), /her180 has no password yet/);
});

test('while nobody has used a set-up link, the login page says how to begin and has nothing to type in', async () => {
  await api.clear();
  const { html } = await open('/login');
  assert.match(textOf(html), /First, choose your passwords Neither book has one yet\./);
  assert.deepEqual(tagsOf(html).filter((t) => t.name === 'form' || t.attrs.type === 'password'), []);
  assert.match(textOf(html), /Each has its own set-up link\. Open yours to choose a password\.$/);
});

// Every page

test('each kind of page has its title, its look, its name in the bar and its heading', async () => {
  await save(her, 'opening', 'x');
  const said = (html, part) => textOf(`<body>${part.exec(html)?.[1] ?? ''}`);
  const look = (html) => {
    const [body] = tagsOf(html).filter((t) => t.name === 'body');
    return [said(html, /<title>([^]*?)<\/title>/), body.attrs.class, body.attrs['data-who'], said(html, /<p class="crumbs">([^]*?)<\/p>/),
      said(html, /<p class="kicker">([^]*?)<\/p>/), said(html, /<h1\b[^>]*>([^]*?)<\/h1>/), said(html, /<h1\b[^>]*>[^]*?<em>([^]*?)<\/em>/)];
  };
  const last = 'her closing words, after a half-year. Take a break.';
  for (const [now, path, cookie, ...expected] of [
    ['2027-01-10', '/', null, 'Holy Glow Up', 'outside both', undefined, '', '', '180 days', 'days'],
    ['2027-01-10', '/login', null, 'Log in, Holy Glow Up', 'outside door log-in', undefined, '', '', 'Log in', ''],
    ['2027-01-10', '/start', null, 'Choose a password, Holy Glow Up', 'outside door', undefined, '', '', 'Choose a password', ''],
    ['2027-01-10', '/nope', his, 'Not found, Holy Glow Up', 'outside message', undefined, '', '', 'There’s no page here', ''],
    ['2027-01-10', '/cover', his, 'his180, Holy Glow Up', 'his inside cover', 'his', 'his180 The cover', '', 'his cover accent.', 'accent.'],
    ['2026-12-31', '/today', her, 'her few jobs, Holy Glow Up', 'her inside a-day', 'her', 'her180 Before Day 1', 'Before Day 1', '1 day to go', 'to go'],
    ['2027-01-10', '/today', her, 'Day 10, Holy Glow Up', 'her inside a-day', 'her', 'her180 Day 10', 'Week 2, 8 to 14 January', 'Day 10 her title 10', 'her title 10'],
    ['2027-06-30', '/today', her, 'The last page, Holy Glow Up', 'her inside closing', 'her', 'her180 The last page', '', last, last],
    ['2027-01-10', '/day/30', his, 'Day 30, Holy Glow Up', 'his inside a-day', 'his', 'his180 Day 30', 'Week 5, 29 January to 4 February', 'Day 30 his consideration', 'his consideration'],
    ['2027-01-10', '/week/3', her, 'Week 3, Holy Glow Up', 'her inside a-week', 'her', 'her180 Week 3', 'Week 3, 15 to 21 January', `<script>alert("week 3")</script> & 'more' week.`, 'week.'],
    ['2027-01-10', '/flower', her, 'My 180 days, Holy Glow Up', 'her inside all-days', 'her', 'her180 My 180 days', 'Friday 1 January to Tuesday 29 June', 'One day at a time.', ''],
    ['2027-01-10', '/book', his, 'All pages, Holy Glow Up', 'his inside contents', 'his', 'his180 All pages', 'his contents', 'Find something.', 'something.'],
    ['2027-01-10', '/book/how', her, 'One a day, Holy Glow Up', 'her inside a-page', 'her', 'her180 One a day.', 'her start', 'One a day.', 'a day.'],
    ['2027-01-10', '/book/second', her, 'Two of two, Holy Glow Up', 'her inside a-page', 'her', 'her180 her opening', 'her second', 'Two of two.', 'of two.'],
    ['2027-01-10', '/notes', her, 'My notes, Holy Glow Up', 'her inside all-notes', 'her', 'her180 My notes', 'Only shown to you', 'My notes', ''],
    ['2027-01-10', '/settings', his, 'Settings, Holy Glow Up', 'his inside settings', 'his', 'his180 Settings', 'Everything about his180', 'Make yourself at home.', ''],
  ]) {
    await api.setNow(at(`${now} 12:00`));
    assert.deepEqual(look((await open(path, cookie)).html), expected, path);
  }
});

test('in the browser’s tab, a title loses its full stop but not its question mark', () => {
  const tab = (title) => /<title>([^<]*)</.exec(page({ title, who: 'her', body: '' })('/files/v1'))[1];
  assert.equal(tab('One a day. Not two.'), 'One a day. Not two, Holy Glow Up');
  assert.equal(tab('Does it help?'), 'Does it help? Holy Glow Up');
});

// Each person's own book

test('every page of the book renders, says what the book says, and every link on it opens', async () => {
  for (const [who, cookie] of [['his', his], ['her', her]]) {
    const pages = await crawl((path) => api.get(path, { cookie }), '/flower');
    for (const [path, html] of pages) assertSound(html, `${who} ${path}`);
    for (const [path, texts] of bookTexts(books[who])) {
      assert.ok(pages.has(path), `${who}: nothing leads to ${path}`);
      assertSays(pages.get(path), texts, `${who} ${path}`);
    }
    for (const path of ['/', '/today', '/notes', '/settings']) assert.ok(pages.has(path), `${who}: nothing leads to ${path}`);

    const other = who === 'his' ? 'her' : 'his';
    const own = new Set(textsIn(books[who]));
    const others = textsIn(books[other]).filter((text) => text.length > 5 && !own.has(text) && text !== `${other}180`); // that name is on the page with both
    pages.delete('/'); // everyone can open that one
    const all = [...pages.values()].map(textOf).join('\n');
    for (const text of others) assert.ok(!all.includes(text), `${who} can read, from ${other}: ${text}`);
  }
});

test('the cover shows the person’s own flower, without its days, and no screen reader reads it out', async () => {
  for (const [who, cookie] of [['his', his], ['her', her]]) {
    await mark(cookie, 9);
    const { html } = await open('/cover', cookie);
    assertSound(html, '/cover');
    assert.deepEqual(plants(html).map((t) => t.attrs['aria-hidden']), ['true']);
    assert.ok(html.includes(`<span class="plant solid" data-solid="${who}">`));
    assert.equal(coloured(html), 0);
  }
});

test('before and after lead through the book in order', async () => {
  const beside = async (path, rel) => tagsOf((await open(path, her)).html).find((t) => t.attrs.rel === rel)?.attrs.href;
  const order = books.her.order.map((id) => `/book/${id}`);
  for (const walk of [order, ['/week/1', '/week/2'], ['/week/25', '/week/26'], ['/day/1', '/day/2'], ['/day/179', '/day/180']]) {
    for (let i = 1; i < walk.length; i++) {
      assert.equal(await beside(walk[i - 1], 'next'), walk[i]);
      assert.equal(await beside(walk[i], 'prev'), walk[i - 1]);
    }
  }
  assert.equal(await beside(order[0], 'prev'), '/cover');
  assert.equal(await beside(order.at(-1), 'next'), '/week/1');
  assert.equal(await beside('/day/180', 'next'), '/closing');
});

test('a link out of the book leaves the page open and doesn’t say where it came from', async () => {
  const out = tagsOf((await open('/book/opening', her)).html).filter((t) => t.name === 'a' && t.attrs.href.startsWith('http'));
  assert.deepEqual(out.map(({ attrs: { href, target, rel } }) => [href, target, rel]), [['https://example.com/?a=1&b="2"', '_blank', 'noreferrer']]);
});

test('one person cannot open the other’s pages', async () => {
  assert.equal((await open('/book/hers-only', her)).status, 200);
  const { status, html } = await open('/book/hers-only', his);
  assert.equal(status, 404);
  assert.doesNotMatch(html, /her private words/);
  assert.equal((await open('/book/his-only', her)).status, 404);
});

test('book text is escaped', async () => {
  for (const path of ['/book/opening', '/day/1', '/week/1', '/book']) {
    const { html } = await open(path, her);
    assert.ok(html.includes('&lt;script&gt;alert(&quot;'), `${path} has none of the test text`);
    assert.doesNotMatch(html, /<script>/);
  }
});

test('no line ends between a number and its unit, or inside a date or the name of a day', async () => {
  const told = inline(['A gap of 3 mm beside Day 1, ', { b: 'about 6 cm' }, ' in ', { to: 'week-5', x: 'Week 5' }, ', 5 February. 25 miles, 10 grapes.']).join('');
  assert.equal(told, 'A gap of 3\u00a0mm beside Day\u00a01, <b>about 6\u00a0cm</b> in <a href="/week/5">Week\u00a05</a>, 5\u00a0February. 25 miles, 10 grapes.');
  assert.match(String(blocksOf([{ t: 'prices', items: [['Blue paint, 50 ml', '৳1,200']] }])), /50\u00a0ml/);
  assert.match((await open('/day/11', her)).html, /write a note from Monday 11\u00a0January\./);
  await api.setNow(at('2026-12-20 12:00'));
  assert.match((await open('/', her)).html, /Day\u00a01 is Friday 1\u00a0January\./);
  assert.match((await open('/today', her)).html, /Day\u00a01 opens here on Friday 1\u00a0January\./);
  // Titles are large, so they break most often: from before Day 1 until after Day 180.
  for (const [time, onOpen, onToday] of [['2026-12-30 12:00', '2 days <em>to go', '>Wednesday 30\u00a0December<'],
    ['2027-01-20 12:00', '>Wednesday 20\u00a0January<', '>Wednesday 20\u00a0January<'], ['2027-07-01 12:00', 'was Tuesday 29\u00a0June.<', '']]) {
    await api.setNow(at(time));
    assert.ok((await open('/', her)).html.includes(onOpen), `/ on ${time}`);
    assert.ok((await open('/today', her)).html.includes(onToday), `/today on ${time}`);
  }
});

test('drawings, swatches and the skin nights come out as the book has them', async () => {
  const { html } = await open('/book/opening', her);
  const book = books.her;
  const blocks = book.pages.opening.blocks;

  const drawn = [...html.matchAll(/<svg class="drawing"[^]*?<\/svg>/g)].map(([svg]) => tagsOf(svg));
  const figures = blocks.filter((b) => b.t === 'fig').map((b) => b.svg);
  assert.equal(drawn.length, figures.length);
  figures.forEach((figure, i) => {
    assert.equal(drawn[i][0].attrs.viewBox, `0 0 ${figure.w} ${figure.h}`);
    const shapes = drawn[i].filter((t) => t.name === 'path' || t.name === 'circle').map((t) => t.attrs);
    assert.deepEqual(shapes.map((a) => [a.d ?? [a.cx, a.cy, a.r].map(Number), a.stroke ?? null, a.fill]),
      figure.shapes.map((s) => [s.d ?? s.c, s.s ?? null, s.f ?? 'none']));
    assert.equal(shapes[2]['stroke-dasharray'], '1 3');
    assert.equal(shapes[2].opacity, '0.5');
  });

  const colours = having(html.slice(html.indexOf('<main')), 'fill').filter((t) => t.name === 'rect').map((t) => t.attrs.fill);
  assert.deepEqual(colours, blocks.filter((b) => b.t === 'swatches').flatMap((b) => b.items.map(([, colour]) => colour)));

  const { legend } = blocks.find((b) => b.t === 'nights');
  const names = { full: legend[0], ring: legend[1], small: legend[2] };
  const cells = [...html.matchAll(/<td class="night (\w+)">([^]*?)<\/td>/g)].map(([, kind, inside]) => [kind, textOf(`<body>${inside}`)]);
  assert.deepEqual(cells, book.days.map((day) => [day.night, names[day.night]]));
});

test('today moves through before, the days and after', async () => {
  const says = async (moment) => { await api.setNow(at(moment)); return (await open('/today', her)).html; };
  assertSays(await says('2026-12-25 12:00'), ['7 days to go', 'her before text'], 'a week before');
  const evening = await says('2026-12-31 23:59');
  assertSays(evening, ['1 day to go', 'her before text'], 'the evening before');
  const ways = linksOf(mainOf(evening));
  assert.ok(ways.includes('/book') && ways.includes('/day/1') && !ways.includes('/today'), 'it leads to the pages that can be read, and not to itself');
  assertSays(await says('2027-01-01 00:00'), ['Friday 1 January', 'Day 1', 'her body 1'], 'midnight');
  assertSays(await says('2027-02-11 09:00'), ['Thursday 11 February', 'Day 42', 'her title 42'], 'Day 42');
  assertSays(await says('2027-06-29 23:59'), ['Day 180', 'her title 180'], 'the last evening');
  assertSays(await says('2027-06-30 00:00'), ['her closing words'], 'the day after');
});

test('today is marked in the flower and in the calendars, and every other day’s page leads back to it', async () => {
  const marked = (html, what) => having(html, 'class').filter((t) => new RegExp(`^${what}\\b.* now\\b`).test(t.attrs.class)).map((t) => [t.attrs.href, nameOf(html, t.attrs.href)]);
  const { html } = await open('/flower', her);
  for (const what of ['dot', 'cell']) assert.deepEqual(marked(html, what), [['/day/10', 'Day 10, today']], what);
  assert.deepEqual(marked((await open('/week/2', her)).html, 'cell'), [['/day/10', '10 Jan her title 10 Sunday, Day 10, today']]);
  assert.ok(linksOf(mainOf((await open('/day/9', her)).html)).includes('/today'));
  assert.ok(!linksOf(mainOf((await open('/day/10', her)).html)).includes('/today'));
});

test('the flower page explains today’s ring only while there is a today', async () => {
  for (const [moment, today] of [['2026-12-31 23:59', false], ['2027-01-01 00:00', true], ['2027-06-29 23:59', true], ['2027-06-30 00:00', false]]) {
    await api.setNow(at(moment));
    const { html } = await open('/flower', her);
    assert.equal(textOf(html).match(/A photo day [^.]*\./)[0], `A photo day has a ring around it${today ? ', and today’s ring is thicker' : ''}.`, moment);
    assert.equal(daysThatAre('now', html).length > 0, today, moment);
  }
});

test('all days are there twice, in the flower and in six calendars of thirty, and both say the same', async () => {
  await api.setNow(at('2027-01-30 12:00'));
  await mark(her, 9);
  await mark(her, 30);
  await api.setNow(DAY_TEN);
  const { html } = await open('/flower', her);
  const links = (part) => tagsOf(part).filter((t) => /^(dot|cell)\b/.test(t.attrs.class) && t.name === 'a').map(({ attrs }) => [attrs.href, attrs['aria-label']]);
  const parts = [...html.matchAll(/<section class="card (chapter[^"]*)">([^]*?)<\/section>/g)];
  assert.deepEqual(parts.map(([, look, inside]) => [look, textOf(`<body>${inside.slice(0, inside.indexOf('<ol'))}`)]), [
    ['chapter now', 'Days 1 to 30 1 to 30 January The stem', 'Petals 1 to 30'],
    ['chapter', 'Days 31 to 60 31 January to 1 March The leaves', 'Petals 31 to 60'],
    ['chapter', 'Days 61 to 90 2 to 31 March The first petal', 'Petals 61 to 90'],
    ['chapter', 'Days 91 to 120 1 to 30 April The second petal', 'Petals 91 to 120'],
    ['chapter', 'Days 121 to 150 1 to 30 May The third petal', 'Petals 121 to 150'],
    ['chapter', 'Days 151 to 180 31 May to 29 June The fourth petal', 'Petals 151 to 180'],
  ].map(([look, says, petals]) => [look, DAY_IS === 'dot' ? says : says.replace(/The .*$/, petals)]));
  const inFlower = links(/<span class="flower solid"[^]*?<\/svg><\/span>/.exec(html)[0]);
  assert.equal(inFlower.length, 180);
  assert.deepEqual(parts.flatMap(([, , inside]) => links(inside)), inFlower);
  assert.deepEqual([9, 10, 30, 60].map((day) => inFlower[day - 1][1]), ['Day 9, coloured in', 'Day 10, today', 'Day 30, photo day, coloured in', 'Day 60, photo day']);
  assert.match(textOf(html), /2 days coloured in/);

  // Nothing is marked as the part that it is now before Day 1 and after Day 180.
  for (const moment of ['2026-12-31 23:59', '2027-06-30 00:00']) {
    await api.setNow(at(moment));
    assert.doesNotMatch((await open('/flower', her)).html, /class="card chapter now"/, moment);
  }
});

test('a day’s page shows its week, its thirty days and the next photo day', async () => {
  await api.setNow(at('2027-01-31 12:00')); // Day 31
  await mark(her, 29);
  const { html } = await open('/day/29', her);
  const cells = (part) => tagsOf(part).filter((t) => t.name === 'a' && /^cell\b/.test(t.attrs.class)).map(({ attrs }) => [Number(attrs.href.slice(5)), attrs.class, attrs['aria-label']]);
  const [seven, thirty] = [cells(/<ol class="seven">[^]*?<\/ol>/.exec(html)[0]), cells(/<ol class="days">[^]*?<\/ol>/.exec(html)[0])];
  assert.deepEqual(seven, [[29, 'cell here on', 'Day 29, coloured in'], [30, 'cell photo', 'Day 30, photo day'], [31, 'cell now', 'Day 31, today'],
    ...[32, 33, 34, 35].map((day) => [day, 'cell later', `Day ${day}`])]);
  assert.deepEqual(thirty.map(([day]) => day), Array.from({ length: 30 }, (_, i) => i + 1));
  assert.deepEqual(thirty.slice(27), [[28, 'cell', 'Day 28'], ...seven.slice(0, 2)]);
  assert.match(textOf(html), /Coloured in 1 day /);

  const photo = async (day) => /<h2>((?:Next p|P)hoto day)<\/h2>[^]*?<p class="big">([^<]*)</.exec((await open(`/day/${day}`, her)).html).slice(1);
  assert.deepEqual(await photo(2), ['Next photo day', 'Day 30']);
  assert.deepEqual(await photo(30), ['Photo day', 'Day 30']);
  assert.deepEqual(await photo(151), ['Next photo day', 'Day 180']);
});

test('the list of all pages marks the week it is now, and none before Day 1 or after Day 180', async () => {
  for (const [moment, week] of [['2026-12-31 23:59', []], ['2027-01-01 00:00', ['/week/1']], ['2027-01-08 00:00', ['/week/2']],
    ['2027-06-29 23:59', ['/week/26']], ['2027-06-30 00:00', []], ['2027-07-01 00:00', []], ['2027-07-02 00:00', []]]) {
    await api.setNow(at(moment));
    const { html } = await open('/book', her);
    assert.deepEqual(having(html, 'class').filter((t) => t.name === 'a' && t.attrs.class === 'now').map((t) => t.attrs.href), week, moment);
  }
});

test('beside a page of the book are the pages it belongs with, and the way back to today', async () => {
  const list = async (path) => {
    const [, title, items] = /<h2>([^<]*)<\/h2>\s*<ol class="entries plain">([^]*?)<\/ol>/.exec((await open(path, her)).html);
    return [title, tagsOf(items).filter((t) => t.name === 'a').map((t) => [t.attrs.href, t.attrs['aria-current']])];
  };
  // The second page belongs to the one before it, which the book's list has.
  assert.deepEqual(await list('/book/second'), ['her opening', [['/book/opening', undefined], ['/book/second', 'page']]]);
  assert.deepEqual(await list('/book/hers-only'), ['Around this page', [['/book/second', undefined], ['/book/hers-only', 'page']]]);
  for (const [moment, says] of [['2026-12-31 23:59', 'Before Day 1 1 day to go'], ['2027-01-10 12:00', 'Today, Day 10 her title 10'], ['2027-06-30 00:00', 'After Day 180 The last page']]) {
    await api.setNow(at(moment));
    assert.equal(textOf(`<body>${/<section class="quote">([^]*?)<\/section>/.exec((await open('/book/how', her)).html)[1]}`), says);
  }
});

// What was recorded

const pressed = (html) => Object.fromEntries(having(html, 'data-mark').map((t) => [t.attrs['data-mark'], t.attrs['aria-pressed'] === 'true']));

test('a day’s page shows what was recorded', async () => {
  await mark(her, 9);
  await mark(her, 9, 'skin');
  await save(her, 'day-9', '\n\nLine </textarea><b>"three"</b>\n');
  const { html } = await open('/day/9', her);
  assertSound(html, '/day/9');
  assert.deepEqual(pressed(html), { skin: true, move: false, mind: false, done: true });
  assert.ok(having(html, 'data-mark').every((t) => t.attrs['data-day'] === '9'));
  const [box] = having(html, 'data-note');
  assert.deepEqual([box.attrs['data-note'], box.attrs['data-rev']], ['day-9', '1']);
  assert.equal(typedNote(html), '\n\nLine </textarea><b>"three"</b>\n');

  assert.deepEqual(pressed((await open('/day/10', her)).html), { skin: false, move: false, mind: false, done: false });
  assert.equal(having((await open('/day/10', her)).html, 'data-note')[0].attrs['data-rev'], '0');
});

test('a person’s pages show only their own days and notes', async () => {
  await mark(her, 9);
  await save(her, 'day-9', 'her own thought');
  assert.equal(coloured((await open('/flower', her)).html), 1);
  for (const path of ['/flower', '/day/9', '/week/2', '/notes', '/notes/january']) {
    const { html } = await open(path, his);
    assert.equal(coloured(html), 0, path);
    assert.doesNotMatch(html, /her own thought/);
  }
  assert.equal(pressed((await open('/day/9', his)).html).done, false);
});

test('a future day can be read, and says when it opens instead of taking anything', async () => {
  const { status, html } = await open('/day/11', her);
  assert.equal(status, 200);
  assertSays(html, ['Day 11', 'her body 11', 'Monday 11 January'], '/day/11');
  assert.equal(having(html, 'data-mark').length + having(html, 'data-note').length, 0);

  await api.setNow(at('2026-12-31 23:59'));
  assert.equal(having((await open('/day/1', her)).html, 'data-mark').length, 0);
});

test('the week’s page shows which of its days are coloured in', async () => {
  await mark(her, 8);
  await mark(her, 10);
  const { html } = await open('/week/2', her);
  const days = tagsOf(html).filter((t) => t.name === 'a' && /^cell\b/.test(t.attrs.class));
  assert.deepEqual(days.map((t) => [t.attrs.href, nameOf(html, t.attrs.href)]), [
    ['/day/8', '8 Jan her title 8 Friday, Day 8, coloured in'],
    ['/day/9', '9 Jan her title 9 Saturday, Day 9'],
    ['/day/10', '10 Jan her title 10 Sunday, Day 10, today, coloured in'],
    ['/day/11', '11 Jan her title 11 Monday, Day 11'],
    ['/day/12', '12 Jan her title 12 Tuesday, Day 12'],
    ['/day/13', '13 Jan her title 13 Wednesday, Day 13'],
    ['/day/14', '14 Jan her title 14 Thursday, Day 14']]);
  assert.deepEqual(days.filter((t) => / on\b/.test(t.attrs.class)).map((t) => t.attrs.href), ['/day/8', '/day/10']);
});

test('the week’s page shows where its days are in the flower', async () => {
  await mark(her, 3);
  await mark(her, 9);
  const { html } = await open('/week/2', her);
  // Where the dot of a day is, or its petal: in which row, and how far round.
  const placeOf = ({ attrs }) => (DAY_IS === 'dot' ? [attrs.cx, attrs.cy] : [/\d+$/.exec(attrs.href)[0], /[\d.]+/.exec(attrs.transform)[0]]).map(Number);
  const places = DAY_IS === 'dot' ? DOTS : PLACES.map(({ row, turn }) => [row, turn]);
  const marked = (what) => daysThatAre(what, html).map((t) => places.findIndex((place) => String(place) === String(placeOf(t))) + 1).toSorted((a, b) => a - b);
  assert.deepEqual(marked('here'), [8, 9, 10, 11, 12, 13, 14]);
  assert.deepEqual(marked('on'), [3, 9]);
  assert.equal(having(html, 'class').filter((t) => t.attrs.class.split(' ')[0] === DAY_IS).length, 180);
  assert.equal(coloured(html), 2);
});

test('the last page shows the flower as it has become', async () => {
  await mark(her, 1);
  await mark(her, 9);
  const { html } = await open('/closing', her);
  assert.equal(coloured(html), 2);
  assert.equal(flowerNamed(html, 'Your'), 'Your flower');
  assert.equal(coloured((await open('/closing', his)).html), 0);
});

test('a table to fill in shows what was saved in it', async () => {
  assert.deepEqual(typedCells((await open('/book/opening', her)).html), Array(9).fill(''));
  await save(her, 'opening', '1 Jan\t"5" Jan\t<fine>\n\t\tlater');
  const { html } = await open('/book/opening', her);
  assertSound(html, '/book/opening');
  assert.deepEqual(typedCells(html), ['1 Jan', '"5" Jan', '<fine>', '', '', 'later', '', '', '']);
  const [table] = having(html, 'data-note');
  assert.deepEqual([table.attrs['data-note'], table.attrs['data-rev']], ['opening', '1']);
  const longest = having(html, 'data-cell').reduce((sum, t) => sum + Number(t.attrs.maxlength) + 1, 0);
  assert.ok(longest > 3900 && longest <= 4000, 'full cells fit in one note');
});

/** A notes page: what is listed on it, and where it leads to. */
async function noteList(path, cookie) {
  const { status, html } = await open(path, cookie);
  assert.equal(status, 200, path);
  assertSound(html, path);
  const links = tagsOf(mainOf(html)).filter((t) => t.name === 'a').map((t) => t.attrs);
  const toNotes = links.filter((a) => a.href.startsWith('/notes'));
  return {
    html,
    pages: linksOf(mainOf(html)).filter((to) => /^\/(day|book)\/./.test(to)),
    parts: toNotes.filter((a) => !a.rel).map((a) => a.href),
    here: toNotes.filter((a) => a['aria-current'] === 'page').map((a) => a.href),
    before: toNotes.find((a) => a.rel === 'prev')?.href,
    after: toNotes.find((a) => a.rel === 'next')?.href,
  };
}

test('notes are listed a month at a time, in the order of the book', async () => {
  await api.setNow(at('2027-06-29 12:00'));
  for (const [page, text] of [['day-180', 'the last'], ['day-32', 'in February'], ['day-31', 'thirty-first'], ['day-10', 'tenth <i>day</i>'],
    ['day-9', 'ninth\nday'], ['opening', '1 Jan\t\tfine']]) await save(her, page, text);
  const parts = ['/notes/filled-in-pages', '/notes/january', '/notes/february', '/notes/june'];

  const filledIn = await noteList('/notes/filled-in-pages', her);
  assertSays(filledIn.html, ['Filled-in pages', 'January', 'February', 'June', '1 Jan', 'fine'], 'filled-in pages');
  assert.deepEqual([filledIn.pages, filledIn.parts, filledIn.here], [['/book/opening'], parts, parts.slice(0, 1)]);
  assert.deepEqual([filledIn.before, filledIn.after], [undefined, '/notes/january']);

  const january = await noteList('/notes/january', her);
  assertSays(january.html, ['Day 9', 'Saturday 9 January', 'ninth day', 'Day 10', 'tenth <i>day</i>', 'Day 31', 'thirty-first'], 'January');
  assert.deepEqual([january.pages, january.parts, january.here], [['/day/9', '/day/10', '/day/31'], parts, ['/notes/january']]);
  assert.deepEqual([january.before, january.after], ['/notes/filled-in-pages', '/notes/february']);

  assert.deepEqual((await noteList('/notes/february', her)).pages, ['/day/32']);
  assert.match(textOf((await noteList('/notes/march', her)).html), /Nothing written here yet/);
  for (const path of ['/notes/december', '/notes/july', '/notes/January', '/notes/day-9', '/notes/']) assert.equal((await open(path, her)).status, 404, path);
});

test('“your notes” opens the newest month, and leads elsewhere only if there is more', async () => {
  assert.match(textOf((await open('/notes', her)).html), /Nothing written here yet/);
  await save(her, 'day-9', 'ninth');
  const only = await noteList('/notes', her);
  assert.deepEqual([only.pages, only.parts, only.before, only.after], [['/day/9'], [], undefined, undefined]);

  await api.setNow(at('2027-03-01 08:00'));
  await save(her, 'day-32', 'in February');
  await save(her, 'day-60', 'in March');
  const newest = await noteList('/notes', her);
  assert.deepEqual([newest.pages, newest.here, newest.before, newest.after], [['/day/60'], ['/notes/march'], '/notes/february', undefined]);

  // A month in which every note has been emptied again is gone. Its own address still leads to the others.
  const empty = (page) => ok(api.post('/api/note', { page, text: '', rev: 1 }, { cookie: her }));
  await empty('day-32');
  assert.deepEqual((await noteList('/notes', her)).parts, ['/notes/january', '/notes/march']);
  await empty('day-60');
  const february = await noteList('/notes/february', her);
  assert.deepEqual([february.pages, february.parts, february.before, february.after], [[], ['/notes/january'], undefined, undefined]);
  assert.match(textOf((await open('/notes', his)).html), /Nothing written here yet/);
});

test('an e-mail address in a note isn’t touched by Cloudflare, which rewrites those in pages unless it’s told not to', async () => {
  const address = 'someone@example.com';
  await save(her, 'day-9', `Wrote to ${address}`);
  await save(her, 'opening', `1 Jan\t${address}`);
  for (const path of ['/notes/january', '/notes/filled-in-pages', '/day/9', '/book/opening']) {
    const { html } = await open(path, her);
    assert.ok(html.includes(address), path);
    // It leaves alone what stands between these comments, in a box to type in or inside a tag.
    assert.doesNotMatch(html.replace(/<!--email_off-->.*?<!--\/email_off-->|<textarea.*?<\/textarea>|<[^>]*>/gs, ''), /@/, path);
  }
});

test('a filled-in table keeps its columns, also where lines are shorter than others', async () => {
  await save(her, 'opening', 'Monday\n\nTuesday\t3 miles\tfine\nFriday\t2 miles');
  const { html } = await open('/notes/filled-in-pages', her);
  const lines = [...html.matchAll(/<tr>([^]*?)<\/tr>/g)].map(([, line]) => [...line.matchAll(/<td>([^<]*)<\/td>/g)].map(([, cell]) => cell));
  assert.deepEqual(lines, [['Monday', '', ''], ['Tuesday', '3 miles', 'fine'], ['Friday', '2 miles', '']]);
  assertSound(html, 'filled-in pages');
});

test('beside each note is its date, which has a colour if the day is coloured in', async () => {
  await save(her, 'day-8', 'eighth');
  await save(her, 'day-9', 'ninth');
  await save(her, 'opening', 'filled in');
  await mark(her, 9);
  const entries = async (path) => [...(await open(path, her)).html.matchAll(/<article([^>]*)>([^]*?)<\/article>/g)]
    .map(([, attrs, inside]) => [attrs.trim(), textOf(`<body>${inside}`)]);
  assert.deepEqual(await entries('/notes/january'), [
    ['', '8 Jan Day 8 Friday 8 January eighth'],
    ['class="on"', '9 Jan Day 9 Saturday 9 January, coloured in ninth'],
  ]);
  assert.deepEqual(await entries('/notes/filled-in-pages'), [['', `${books.her.contents.items.find(([, id]) => id === 'opening')[0]} filled in`]]);
});

test('a note that can’t be opened says so, and can’t be typed over', async () => {
  await save(her, 'day-9', 'text');
  await save(her, 'opening', 'text');
  await api.db.prepare("UPDATE notes SET sealed = 'AAAA'").run();
  for (const path of ['/day/9', '/book/opening']) {
    const { html } = await open(path, her);
    assert.match(textOf(html), /can’t be opened/, path);
    assert.equal(having(html, 'data-note').length + having(html, 'data-cell').length, 0, path);
  }
  for (const path of ['/notes/january', '/notes/filled-in-pages']) assert.equal(textOf((await open(path, her)).html).match(/can’t be opened/g).length, 1, path);
});

test('settings and the cover show whether the flower is on the open page', async () => {
  for (const path of ['/settings', '/cover']) {
    const isOn = async () => having((await open(path, her)).html, 'data-act').find((t) => t.attrs['data-act'] === 'flower').attrs['aria-checked'];
    await showFlower(her, false);
    assert.equal(await isOn(), 'false');
    await showFlower(her);
    assert.equal(await isOn(), 'true');
  }
});

test('settings are as true on a computer as on a phone, and for both books', async () => {
  for (const cookie of [his, her]) {
    // Only one of the books has something to fill in.
    assertSays((await open('/settings', cookie)).html, ['One file with everything you’ve recorded and written.',
      'This device stays logged in for a year.'], '/settings');
  }
});

test('the ring around today is no outline: Safari before 16.4 draws those with square corners, also around a round day', () => {
  const style = readFileSync(new URL('../public/app.css', import.meta.url), 'utf8').replace(/^@media \(forced-colors: active\) \{[\s\S]*?^\}$/gm, '');
  const drawn = [...style.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, , rules]) => /outline: *[1-9]/.test(rules)).map(([, names]) => names.trim().split('\n').at(-1));
  assert.ok(drawn.length > 2);
  assert.deepEqual(drawn.filter((names) => !names.split(/, */).every((name) => /:focus/.test(name))), [], 'only what has the focus gets an outline');
  assert.match(style, /\.here::before[^{}]*\{[^}]*border: 2px solid var\(--accent\)/);
});

test('“Whose book?” never breaks: Safari 16.4 to 17 can put it on two lines however much room there is', () => {
  const style = readFileSync(new URL('../public/app.css', import.meta.url), 'utf8');
  assert.match(style, /\nlegend \{[^}]*white-space: nowrap;/);
});

/** The addresses of the style and the scripts that a page loads. */
const filesOf = (html) => tagsOf(html).map(({ name, attrs }) => (name === 'script' ? attrs.src : attrs.rel === 'stylesheet' && attrs.href)).filter(Boolean);

test('the style and the scripts have an address that changes when they do, so a browser can keep them', async () => {
  const files = filesOf((await open('/settings', her)).html);
  assert.deepEqual(files, [...STYLES.map((name) => `/files/v1/${name}`), '/files/v1/frame.js', '/files/v1/record.js', '/files/v1/daily.js', '/files/v1/account.js', '/files/v1/solid.js']);
  for (const path of files) {
    const response = await api.get(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable', path);
    assert.match(response.headers.get('Content-Type'), path.endsWith('.css') ? /^text\/css/ : /^text\/javascript/);
    assert.equal(await response.text(), readFileSync(new URL(`../public/${path.split('/').at(-1)}`, import.meta.url), 'utf8'), path);
  }
  // A page from before an update still asks for its own files. It gets the new ones, which may not be kept at that address.
  const late = await api.get('/files/v0/app.css');
  assert.deepEqual([late.status, late.headers.get('Cache-Control')], [200, 'no-store']);
  await late.text();
  assert.equal(folderOf({}), '', 'without a name for the folder, the files are where they are');
  for (const path of ['/files/v1/sw.js', '/files/v1/', '/files/v1/app.css/x', '/x/files/v1/app.css', '/files/app.css']) assert.equal((await api.get(path)).status, 404, path);
});

test('an answer that isn’t the file is never kept', async () => {
  const env = { FILES: 'v1', ASSETS: { fetch: async () => new Response('out of order', { status: 503 }) } };
  const response = await fileAt(env, new URL('/files/v1/app.css', SITE));
  assert.deepEqual([response.status, response.headers.get('Cache-Control')], [503, 'no-store']);
});

test('no file has the address of one from the app that was here before, because phones keep those for hours', async () => {
  const before = ['/app.css', '/app.js', '/theme.js', '/favicon.svg', '/icons/apple-touch-icon.png', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/badge-96.png'];
  const { icons, ...manifest } = JSON.parse(readFileSync(new URL('../public/manifest.json', import.meta.url), 'utf8'));
  const used = icons.map(({ src }) => src);
  for (const [path, cookie] of [['/'], ...WAYS_IN.map((path) => [path]), ['/start'], ['/today', her], ['/settings', his], ['/nope']]) {
    const { html } = await open(path, cookie);
    used.push(...tagsOf(html).filter(({ name }) => name === 'link' || name === 'script').map(({ attrs }) => attrs.href ?? attrs.src));
  }
  assert.ok(used.length > 20);
  assert.deepEqual(used.filter((address) => before.includes(address)), []);
  for (const address of new Set(used)) {
    if (address.startsWith('/icons/')) assert.match((await api.get(address)).headers.get('Content-Type'), /^image\//, address);
  }
  // Chrome then sees that an icon from before on the home screen is the same app with a new name and picture.
  assert.equal(manifest.id, '/');
});

test('the script for passwords is loaded where there is one to type, and nowhere else', async () => {
  for (const [path, cookie] of [['/', null], ['/login', null], ['/start', null], ['/settings', her], ['/today', her], ['/flower', her], ['/nowhere', null]]) {
    const { html } = await open(path, cookie);
    assert.equal(filesOf(html).includes('/files/v1/account.js'), having(html, 'data-form').length > 0, path);
  }
});

test('the forms with a password have all that a password manager, a keyboard and the script look for', async () => {
  const fields = async (path, cookie) => tagsOf((await open(path, cookie)).html).filter((t) => t.name === 'input')
    .map(({ attrs }) => [attrs.type, attrs.name ?? attrs['data-act'], attrs.autocomplete, attrs.minlength, attrs.tabindex]);
  const [name, reveal] = [[undefined, 'username', 'username', undefined, '-1'], ['checkbox', 'reveal', undefined, undefined, undefined]];
  const which = ['radio', 'who', undefined, undefined, undefined];
  assert.deepEqual(await fields('/login'), [which, which, name, ['password', 'password', 'current-password', undefined, undefined], reveal]);
  assert.deepEqual(await fields('/start'), [name, ['password', 'new', 'new-password', '10', undefined], reveal]);
  assert.deepEqual(await fields('/settings', her), [name, ['password', 'password', 'current-password', undefined, undefined],
    ['password', 'new', 'new-password', '10', undefined], reveal]);

  const labels = async (path, cookie) => [...(await open(path, cookie)).html.matchAll(/<label\b[^>]*>([^]*?)<\/label>/g)].map(([label]) => textOf(`<body>${label}`));
  assert.deepEqual(await labels('/login'), ['his180', 'her180', 'Password', 'Show password']);
  assert.deepEqual(await labels('/start'), ['New password', 'Show password']);
  assert.deepEqual(await labels('/settings', her), ['Current password', 'New password, at least 10 characters', 'Show passwords']);
});

test('settings have a button for each thing the script can do, and the page of a set-up link a part for each case', async () => {
  const { html } = await open('/settings', her);
  const buttons = [...mainOf(html).matchAll(/<button\b[^>]*>([^]*?)<\/button>/g)].map(([tag, inside]) => [tagsOf(tag)[0].attrs, textOf(`<body>${inside}`)]);
  assert.deepEqual(buttons.map(([attrs, says]) => [attrs['data-act'], attrs.type, says]), [
    ...['Pine', 'Garden', 'Dahlia', 'Coffee', 'Light', 'Dark'].map((name) => [undefined, 'button', name]), ['flower', 'button', ''], ['together', 'button', ''], ['cycle', 'button', ''], ['copy', 'button', 'Save a copy'],
    [undefined, undefined, 'Change password'], ['logout', 'button', 'Log out'], ['logout-others', 'button', 'Log out everywhere else']]);
  for (const [{ role }] of buttons.slice(6, 9)) assert.equal(role, 'switch');
  assert.deepEqual(having((await open('/start')).html, 'data-when').map(({ attrs }) => [attrs['data-when'], 'hidden' in attrs]),
    [['checking', false], ['none', true], ['gone', true], ['failed', true], ['ready', true]]);
});

test('the head of a page has all that nobody sees', async () => {
  const { html } = await open('/settings', her);
  assert.equal(html.slice(0, html.indexOf('<body')), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Settings, Holy Glow Up</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="${{ garden: '#f7f7f3', pine: '#f3f5ff', dahlia: '#fff6fa' }[LOOK]}">
<link rel="manifest" href="/manifest.json">
<link rel="icon" href="/icons/glow-96.png" type="image/png">
<link rel="apple-touch-icon" href="/icons/glow-apple-180.png">
${STYLES.map((name) => `<link rel="stylesheet" href="/files/v1/${name}">`).join('\n')}
<script type="module" src="/files/v1/frame.js"></script>
<script type="module" src="/files/v1/record.js"></script>
<script type="module" src="/files/v1/daily.js"></script>
<script type="module" src="/files/v1/account.js"></script>
<script type="module" src="/files/v1/solid.js"></script>
<link rel="preload" href="/fonts/${LOOK === 'dahlia' ? 'anek-latin' : 'dm-sans'}.woff2" as="font" type="font/woff2" crossorigin>
</head>
`);
});

test('what a page shows first, it asks for first', async () => {
  const { html } = await open('/today', her);
  assert.ok(html.indexOf('rel="stylesheet"') < html.indexOf('rel="preload"'), 'nothing shows without the style, and the font is nine times as big');
});

test('your notes lead to the button that saves them as a file', async () => {
  for (const text of ['', 'a note']) {
    await save(her, 'day-9', text);
    const { html } = await open('/notes', her);
    assert.equal(linksOf(html).includes('/settings#copy'), text !== '', `with "${text}"`);
    await api.db.prepare('DELETE FROM notes').run();
  }
  assert.ok(having((await open('/settings', her)).html, 'id').some((t) => t.attrs.id === 'copy'));
});

test('settings carry what a phone needs to work out this person’s own password', async () => {
  for (const [who, cookie] of [['his', his], ['her', her]]) {
    const salt = await api.db.prepare('SELECT salt FROM accounts WHERE who = ?').bind(who).first('salt');
    const { html } = await open('/settings', cookie);
    assert.deepEqual(having(html, 'data-salt').map((t) => t.attrs['data-salt']), [salt]);
    assert.equal(tagsOf(html).find((t) => t.attrs.name === 'username').attrs.value, `${who}180`);
  }
});

test('no browser translates the names his180 and her180: Bangla has one word for “his” and “her”', async () => {
  const check = async (path, cookie) => {
    const { html } = await open(path, cookie);
    const names = /\b(his|her) ?180\b|Holy Glow Up/;
    assert.match(textOf(html), names, path);
    // What is marked like this is left alone.
    assert.doesNotMatch(textOf(html.replace(/<(\w+)[^>]* translate="no"[^>]*>.*?<\/\1>/gs, '')), names, path);
    return html;
  };
  for (const [path, cookie] of [['/'], ['/login'], ['/cover', her], ['/settings', her]]) await check(path, cookie);
  assert.match(await check('/start'), /<b translate="no" data-name>/);

  await api.clear();
  await api.account('her');
  await check('/login'); // says that his180 isn’t set up yet
});

test('a password can’t end up in the address, a spelling check or a changed form', async () => {
  for (const [path, cookie] of [['/login'], ['/start'], ['/settings', her]]) {
    const tags = tagsOf((await open(path, cookie)).html);
    // Before the script has loaded, a form without this would put what was typed in the address.
    for (const form of tags.filter((t) => t.name === 'form')) assert.equal(form.attrs.method, 'post', path);
    const passwords = tags.filter((t) => t.attrs.type === 'password');
    assert.ok(passwords.length > 0, path);
    for (const { attrs } of passwords) {
      // It can be shown as plain text, and then keyboards correct it and browsers may send it off to be checked.
      assert.deepEqual([attrs.autocapitalize, attrs.autocorrect, attrs.spellcheck], ['none', 'off', 'false'], `${path} #${attrs.id}`);
    }
  }
});

// Every response

test('every response has the security headers and is never kept', async () => {
  const get = async (path, cookie) => [path, await api.get(path, { cookie })];
  const responses = [
    ...await Promise.all(['/', '/login', '/start', '/today', '/nope', '/api/nope'].map((path) => get(path))),
    ...await Promise.all([...PRIVATE, '/nope', '/book/nope', '/login'].map((path) => get(path, her))),
    ['/api/mark', await api.post('/api/mark', { day: 1, what: 'done', on: true }, { cookie: her })],
    ['/api/mark', await api.post('/api/mark', {})],
  ];
  for (const [path, { headers, status }] of responses) {
    const where = `${path} ${status}`;
    assert.deepEqual(headers.get('Content-Security-Policy')?.split('; ').sort(), [
      "base-uri 'none'", "connect-src 'self'", "default-src 'none'", "font-src 'self'", "form-action 'self'",
      "frame-ancestors 'none'", "img-src 'self'", "manifest-src 'self'", "script-src 'self'", "style-src 'self'",
    ], where);
    assert.equal(headers.get('X-Content-Type-Options'), 'nosniff', where);
    assert.equal(headers.get('Referrer-Policy'), 'same-origin', where);
    assert.match(headers.get('Strict-Transport-Security'), /^max-age=\d{8}$/, where);
    assert.equal(headers.get('X-Frame-Options'), 'DENY', where);
    assert.equal(headers.get('Cross-Origin-Opener-Policy'), 'same-origin', where);
    assert.equal(headers.get('Cross-Origin-Resource-Policy'), 'same-origin', where);
    for (const what of ['camera', 'microphone', 'geolocation']) {
      assert.ok(headers.get('Permissions-Policy')?.split(', ').includes(`${what}=()`), `${where}: ${what}`);
    }
    assert.equal(headers.get('Cache-Control'), 'no-store', where);
    if (status !== 303) {
      assert.equal(headers.get('Content-Type'), path.startsWith('/api/') ? 'application/json' : 'text/html; charset=utf-8', where);
    }
  }
});

test('unknown pages get a plain 404', async () => {
  for (const path of ['/nope', '/index.html', '/%E0%A4%A', '/today/', '/day', '/day/x', '/constructor']) {
    const { status, html } = await open(path);
    assert.equal(status, 404, path);
    assertSound(html, path);
    assert.match(textOf(html), /no page here/i);
  }
  for (const path of ['/day/0', '/day/181', '/day/01', '/day/1x', '/week/0', '/week/27', '/book/nope', '/book/constructor', '/book/__proto__', '/book/']) {
    assert.equal((await open(path, her)).status, 404, path);
  }
});

test('an address typed without https goes to https', async () => {
  const response = await api.get('/day/3?x=1', { site: SITE.replace('https', 'http') });
  assert.deepEqual([response.status, response.headers.get('Location')], [308, `${SITE}/day/3?x=1`]);
});

test('if the records can’t be reached the page says so', async () => {
  await api.db.prepare('ALTER TABLE days RENAME TO elsewhere').run();
  try {
    const { status, html, headers } = await open('/day/1', her);
    assert.equal(status, 500);
    assertSound(html, '500');
    assert.ok(textOf(html).startsWith(`Holy Glow Up ${SWITCH} This page can’t be opened right now `));
    assert.match(textOf(html), / Try again in a few minutes\./);
    assert.match(html, /<title>Try again, Holy Glow Up<\/title>[^]*<body class="outside message">/);
    assert.equal(headers.get('Cache-Control'), 'no-store');
    const mark = await api.post('/api/mark', { day: 1, what: 'done', on: true }, { cookie: her });
    assert.deepEqual([mark.status, await mark.json()], [500, {}]);
  } finally {
    await api.db.prepare('ALTER TABLE elsewhere RENAME TO days').run();
  }
});

test('the worker that takes the place of the old app’s ends its reminders and removes itself', async () => {
  const code = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  const run = async (pushManager) => {
    const did = [];
    const on = {};
    runInNewContext(code, {
      addEventListener: (name, listener) => { on[name] = listener; },
      skipWaiting: () => did.push('starts at once'),
      registration: { pushManager: pushManager?.(did), unregister: async () => did.push('removes itself') },
    });
    on.install();
    let work;
    on.activate({ waitUntil: (promise) => { work = promise; } });
    await work;
    return did;
  };
  const subscribed = (did) => ({ getSubscription: async () => ({ unsubscribe: async () => did.push('ends the reminders') }) });
  assert.deepEqual(await run(subscribed), ['starts at once', 'ends the reminders', 'removes itself']);
  const without = ['starts at once', 'removes itself'];
  assert.deepEqual(await run(() => ({ getSubscription: async () => null })), without, 'never subscribed');
  assert.deepEqual(await run(() => ({ getSubscription: async () => { throw new Error('no'); } })), without, 'the browser refuses');
  assert.deepEqual(await run(), without, 'a browser without reminders');
});
