// What only Pine has, the look that this site began with: a band of night above each page with a flower standing in it,
// a day that is coloured in from its dot, and the flower as the way to everything. same.test.js has what is the same in
// every look, and flower.test.js the drawings.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { garden, miniFlower, plant } from '../src/flower.js';
import { books } from './fixture.js';
import { at, startApi, WAYS_IN } from './helpers.js';
import { assertSays, linksOf, SWITCH, tagsOf, textOf } from './html.js';

let api;
let his;
let her;
const DAY_TEN = at('2027-01-10 12:00');
const style = readFileSync(new URL('../public/pine.css', import.meta.url), 'utf8');

before(async () => { api = await startApi({ now: DAY_TEN }); });
beforeEach(async () => {
  await api.clear();
  await api.setNow(DAY_TEN);
  [his, her] = await Promise.all([api.account('his'), api.account('her')]);
});
after(() => api.stop());

const open = async (path, ...cookies) => (await api.get(path, { cookie: cookies.filter(Boolean).join('; ') })).text();
const ok = async (request) => assert.equal((await request).status, 200);
const mark = (cookie, day, what = 'done') => ok(api.post('/api/mark', { day, what, on: true }, { cookie }));
const showFlower = (cookie, on = true) => ok(api.post('/api/flower', { on }, { cookie }));

const has = (tag, name) => (tag.attrs.class ?? '').split(' ').includes(name);
const part = (html, tag) => new RegExp(`<${tag}\\b[^>]*>[^]*?</${tag}>`).exec(html)?.[0] ?? '';
const bandOf = (html) => /<div class="top\b[^]*?<\/svg>(?:<\/a>)?\s*<\/div><\/div>/.exec(html)?.[0] ?? '';
const says = (markup) => textOf(`<body>${markup}`);

const BANDS = ['/today', '/day/3', '/day/30', '/day/99', '/book', '/book/how', '/book/opening', '/notes', '/settings', '/water', '/together', '/plan', '/notebook', '/notebook/new', '/companion'];
const NIGHTS = ['/week/2', '/flower', '/cover', '/closing'];
const FOR_ALL = ['/', ...WAYS_IN, '/start', '/nope'];

// Around every page

test('a page of a book has the way to its cover at the top, and the ways of the flower at the foot', async () => {
  for (const [who, cookie] of [['his', his], ['her', her]]) {
    for (const path of [...BANDS, ...NIGHTS]) {
      const html = await open(path, cookie);
      assert.deepEqual(linksOf(html).slice(0, 2), path === '/cover' ? ['#main', '/flower#more'].slice(0, 1).concat(linksOf(html)[1]) : ['#main', '/cover'], path);
      assert.equal(says(part(html, 'header')), path === '/cover' ? SWITCH : `${who}180 ${SWITCH}`, path);
      const foot = linksOf(part(html, 'footer'));
      if (path !== '/flower') assert.ok(foot.includes('/flower') && foot.includes('/flower#more'), `${path}: ${foot}`);
      assert.ok(foot.includes('/today') || ['/today', '/cover', '/closing'].includes(path), `${path}: ${foot}`);
    }
  }
});

test('the flower leads to everything there is', async () => {
  const listed = async (cookie) => {
    const [, list] = /<ul class="list"[^>]*>([^]*?)<\/ul>/.exec(await open('/flower', cookie));
    return tagsOf(list).filter((t) => t.name === 'a').map((t) => t.attrs.href);
  };
  const ways = ['/', '/book', '/book#weeks', '/notes', '/together', '/water', '/notebook', '/companion', '/plan', '/settings'];
  assert.deepEqual(await listed(his), ways);
  assert.deepEqual(await listed(her), ways.toSpliced(5, 0, '/cycle'), 'only her book has a page about a cycle');
  assert.match(await open('/flower', her), /<ul class="list" id="more">/);
});

test('the phone’s own bar at the top has the colour that a page begins with', async () => {
  const [, ground] = /\n:root \{[^}]*--ground: (#\w{6});/.exec(style);
  const barOf = async (path, cookie, dark) => tagsOf(await open(path, cookie, dark && 'hh180-look=dark')).find((t) => t.attrs.name === 'theme-color').attrs.content;
  for (const dark of [false, true]) {
    for (const path of FOR_ALL) assert.equal(await barOf(path, undefined, dark), ground, path);
    for (const path of [...BANDS, ...NIGHTS]) if (path !== '/day/30') assert.equal(await barOf(path, her, dark), ground, path);
    // A photo day begins with the colour of its book.
    for (const [who, cookie] of [['his', his], ['her', her]]) {
      const [, photo] = new RegExp(`\\n\\.${who}\\.photo-day \\{ --ground: (#\\w{6});`).exec(style);
      assert.equal(await barOf('/day/30', cookie, dark), photo, who);
      assert.equal(await barOf('/day/180', cookie, dark), photo, who);
    }
  }
});

test('a band has a small line, the title with its accent, and the flower of the person whose page it is', async () => {
  for (const [who, cookie] of [['his', his], ['her', her]]) {
    for (const path of BANDS.filter((path) => !/^\/(?:today|day)/.test(path))) {
      const band = bandOf(await open(path, cookie));
      assert.match(band, /<p class="kicker">[^<]*(?:<(?:bdi|b|span)[^>]*>[^<]*<\/(?:bdi|b|span)>[^<]*)*<\/p>\s*<h1>[^<]*(?: <em>[^<]*<\/em>)?<\/h1>/, path);
      assert.ok(band.includes(String(plant(who, path === '/together'))), path);
    }
  }
  const book = await open('/book', her);
  assertSays(book, [books.her.contents.kicker, ...books.her.contents.title, 'The cover', books.her.weekList.kicker, ...books.her.weekList.title], 'the list of pages');
});

// The open page and the login

test('the open page says for whoever is logged in which day it is, or when Day 1 is', async () => {
  for (const [moment, own] of [
    ['2026-12-25 12:00', '7 days to go Day 1 is Friday 1 January.'],
    ['2026-12-31 23:59', '1 day to go Day 1 is Friday 1 January.'],
    ['2027-01-01 00:00', 'Day 1 Friday 1 January'],
    ['2027-02-11 09:00', 'Day 42 Thursday 11 February'],
    ['2027-06-29 23:59', 'Day 180 Tuesday 29 June'],
    ['2027-06-30 00:00', 'Day 180 The last day was Tuesday 29 June.'],
  ]) {
    await api.setNow(at(moment));
    const people = 'his180 Kept private her180 Kept private';
    assert.equal(textOf(await open('/', her)), `his & her 180 ${SWITCH} ${own} Open today’s page ${people}`, moment);
    assert.equal(textOf(await open('/')), `his & her 180 ${SWITCH} 180 days Side by side, each at their own pace. Log in ${people}`, moment);
  }
});

test('the open page marks each person’s own day in their flower, and none in one that is kept private', async () => {
  const rings = async () => [...(await open('/')).matchAll(/<figure class="(his|her)">([^]*?)<\/figure>/g)]
    .map(([, who, figure]) => [who, tagsOf(figure).filter((t) => has(t, 'now')).length, tagsOf(figure).filter((t) => has(t, 'on')).length]);
  await mark(her, 3);
  assert.deepEqual(await rings(), [['his', 0, 0], ['her', 0, 0]]);
  await showFlower(her);
  assert.deepEqual(await rings(), [['his', 0, 0], ['her', 1, 1]]);
});

test('on the login page the two books are flowers to choose', async () => {
  const html = await open('/login');
  const picks = [...html.matchAll(/<label class="pick (his|her)"[^>]*>[^]*?<\/label>/g)];
  assert.deepEqual(picks.map(([, who]) => who), ['his', 'her']);
  for (const [label, who] of picks) {
    assert.ok(label.includes(String(plant(who))), who);
    assert.equal(tagsOf(label).find((t) => t.name === 'input').attrs.value, who);
    assert.equal(says(label), `${who}180`);
  }
  assertSays(html, ['Log in', 'Whose book?', 'Password', 'Show password', 'Log in'], '/login');
  await api.clear();
  await api.account('her');
  const one = await open('/login');
  assert.deepEqual(tagsOf(one).filter((t) => t.attrs.type === 'radio').map((t) => 'disabled' in t.attrs), [true, false]);
  assert.match(textOf(one), /his180 has no password yet/);
});

test('what belongs to nobody has both flowers', async () => {
  for (const path of ['/start', '/nope']) assert.ok((await open(path)).includes(String(garden)), path);
});

// A day

test('a day begins with its date, its number and its title, and the flower that shows where it is', async () => {
  for (const day of [3, 9]) await mark(her, day);
  const html = await open('/day/10', her);
  const band = bandOf(html);
  assert.equal(says(band), 'Sunday 10 January Day 10 her title 10');
  assert.ok(band.includes(`<a class="where" href="/flower" aria-label="Your flower">${miniFlower({ who: 'her', done: new Set([3, 9]), days: [10] })}</a>`));
  assertSays(html, ['her body 10', 'Colour in Day 10', 'Coloured in', 'Undo', 'Your note', 'Only shown to you'], '/day/10');
  const badges = html.match(/<span class="badge">/g);
  assert.equal(badges.length >= 3, true, 'one for skin, movement and mind each');
  assert.match(html, /<button type="button" class="colour" data-mark="done" data-day="10" aria-pressed="false"><span class="spot">10<\/span>/);
});

test('a photo day has a band in the colour of its book', async () => {
  for (const [day, isPhoto] of [[1, true], [10, false], [30, true], [31, false]]) {
    const html = await open(`/day/${day}`, his);
    assert.equal(has(tagsOf(html).find((t) => t.name === 'body'), 'photo-day'), isPhoto, `Day ${day}`);
    assert.equal(/Photo day/.test(says(bandOf(html))), isPhoto, `Day ${day}`);
  }
});

// The flower, the weeks, the cover and the last page

test('under the flower it says how to find photo days and today', async () => {
  const caption = async (cookie) => says(/<p class="caption">[^]*?<\/p>/.exec(await open('/flower', cookie))[0]);
  assert.equal(await caption(her), `${books.her.flower.slice(0, 2).join(' ')} Photo days have a pink ring, today has a white one.`);
  assert.equal(await caption(his), `${books.his.flower.slice(0, 2).join(' ')} Photo days have a yellow ring, today has a white one.`);
  await api.setNow(at('2027-06-30 12:00'));
  assert.equal(await caption(her), `${books.her.flower.slice(0, 2).join(' ')} Photo days have a pink ring.`, 'no today any more');
});

test('a week shows its seven days in a row, and where they are in the flower', async () => {
  for (const day of [8, 10]) await mark(her, day);
  const html = await open('/week/2', her);
  const [row] = /<ol class="circles">[^]*?<\/ol>/.exec(html);
  assert.deepEqual(tagsOf(row).filter((t) => t.name === 'a').map((t) => [t.attrs.href, t.attrs['aria-label'], t.attrs.class]), [
    ['/day/8', 'Day 8, Friday 8 January, coloured in', 'off on'], ['/day/9', 'Day 9, Saturday 9 January', 'off'], ['/day/10', 'Day 10, Sunday 10 January, today, coloured in', 'off now on'],
    ['/day/11', 'Day 11, Monday 11 January', 'later'], ['/day/12', 'Day 12, Tuesday 12 January', 'later'], ['/day/13', 'Day 13, Wednesday 13 January', 'later'], ['/day/14', 'Day 14, Thursday 14 January', 'later'],
  ]);
  assert.ok(html.includes(String(miniFlower({ who: 'her', done: new Set([8, 10]), days: [8, 9, 10, 11, 12, 13, 14] }))));
  assertSays(html, ['Week 2', '8 to 14 January', ...books.her.weeks[1].title, 'Together', 'her question 2?', 'Week 1', 'Week 3'], '/week/2');
  assert.equal(tagsOf(/<ol class="circles">[^]*?<\/ol>/.exec(await open('/week/26', her))[0]).filter((t) => t.name === 'a').length, 5);
});

test('the cover has the flower behind the way in, and the last page has what became of it', async () => {
  const cover = await open('/cover', her);
  assertSays(cover, [`her180 ${books.her.cover.tag}`, books.her.cover.kicker, ...books.her.cover.title, ...books.her.cover.lines, 'Open today’s page', 'Show your flower on the open page', books.her.cover.foot], '/cover');
  assert.ok(cover.includes(String(plant('her'))));
  await mark(his, 2);
  const last = await open('/closing', his);
  assert.equal(tagsOf(last).filter((t) => has(t, 'dot') && has(t, 'on')).length, 1);
  assertSays(last, ['his closing words'], '/closing');
});
