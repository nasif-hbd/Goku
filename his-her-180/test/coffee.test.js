// What only the third look has, Coffee: a day's number that fills when the day is coloured in, the number 180 with a
// tile for every day, and its colours. same.test.js has what is the same in every look, and numbers.test.js the drawings.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DAYS } from '../src/calendar.js';
import { cup, number, sign, tiles } from '../src/coffee/numbers.js';
import { at, startApi, WAYS_IN } from './helpers.js';
import { linksOf, SWITCH, tagsOf, textOf } from './html.js';

let api;
let his;
let her;
const DAY_TEN = at('2027-01-10 12:00');
const CHOSEN = 'hh180-style=coffee';
const style = readFileSync(new URL('../public/coffee.css', import.meta.url), 'utf8');

before(async () => { api = await startApi({ now: DAY_TEN }); });
beforeEach(async () => {
  await api.clear();
  await api.setNow(DAY_TEN);
  [his, her] = await Promise.all([api.account('his'), api.account('her')]);
});
after(() => api.stop());

const all = (...cookies) => cookies.filter(Boolean).join('; ');
const open = async (path, ...cookies) => (await api.get(path, { cookie: all(CHOSEN, ...cookies) })).text();

const ok = async (request) => assert.equal((await request).status, 200);
const mark = (cookie, day, what = 'done') => ok(api.post('/api/mark', { day, what, on: true }, { cookie }));
const showDays = (cookie, on = true) => ok(api.post('/api/flower', { on }, { cookie }));

const has = (tag, name) => (tag.attrs.class ?? '').split(' ').includes(name);
/** The tiles that are coloured in, in a drawing or a whole page. */
const coloured = (html) => tagsOf(html).filter((t) => has(t, 'tile') && has(t, 'on')).length;
const drawings = (html, name) => html.match(new RegExp(`<svg class="${name}"[^]*?</svg>`, 'g')) ?? [];
/** The 180 on a page that can be turned, as public/solid.js finds it. */
const solids = (html) => html.match(/<span class="tiles solid"[^]*?<\/svg><\/span>/g) ?? [];

const INSIDE = ['/today', '/day/3', '/day/30', '/day/99', '/week/2', '/week/5', '/flower', '/book', '/book/how', '/book/opening', '/cover', '/closing', '/notes', '/settings'];
const FOR_ALL = ['/', ...WAYS_IN, '/start', '/nope'];

// The open page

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
    assert.equal(textOf(await open('/', her)), `his & her 180 ${SWITCH} his180 Kept private her180 Kept private ${own} Open today’s page`, moment);
    assert.equal(textOf(await open('/')), `his & her 180 ${SWITCH} his180 Kept private her180 Kept private 180 days Side by side, each at their own pace. Log in`, moment);
  }
});

test('the open page shows the days of those who show them, and full numbers while nobody does', async () => {
  for (const day of [3, 5]) await mark(his, day);
  await mark(her, 3);
  assert.equal(coloured(await open('/')), 2 * DAYS);
  await showDays(his);
  const one = await open('/');
  assert.equal(coloured(one), 2);
  // Nothing about hers, not even which days are over.
  assert.deepEqual([...new Set(tagsOf(solids(one)[1]).filter((t) => has(t, 'tile')).map((t) => t.attrs.class))], ['tile shut']);
  await showDays(her);
  assert.equal(coloured(await open('/')), 3);
});

test('on the login page a square and a circle are the two books to choose', async () => {
  const html = await open('/login');
  const [form] = /<form[^]*?<\/form>/.exec(html);
  const radios = tagsOf(form).filter((t) => t.attrs.type === 'radio').map((t) => t.attrs);
  const labels = tagsOf(form).filter((t) => t.name === 'label' && has(t, 'pick')).map((t) => [t.attrs.for, t.attrs.class]);
  assert.deepEqual(labels, radios.map(({ id, value }) => [id, `pick ${value}`]));
  assert.deepEqual(radios.map(({ value, disabled }) => [value, disabled]), [['his', undefined], ['her', undefined]]);
  // The style fills the one that is chosen, and that works only for what comes after the choice.
  assert.ok(form.lastIndexOf('type="radio"') < form.indexOf('class="pick'));
  assert.equal(tagsOf(form).find((t) => t.name === 'fieldset').attrs['aria-labelledby'], tagsOf(html).find((t) => t.name === 'h1').attrs.id);

  await api.clear();
  await api.account('her');
  const one = await open('/login');
  assert.deepEqual(tagsOf(one).filter((t) => t.attrs.type === 'radio').map((t) => 'disabled' in t.attrs), [true, false]);
  assert.match(textOf(one), /his180 has no password yet/);
});

test('what belongs to both has the sign with his tiles on the left and hers on the right', async () => {
  await api.clear();
  for (const path of ['/login', '/start', '/nope']) assert.ok((await open(path)).includes(sign()), path);
});

test('the phone’s own bar at the top has the colour that every page begins with', async () => {
  const groundOf = (selector) => new RegExp(`\\n${selector} \\{[^}]*--ground: (#\\w{6});`).exec(style)[1];
  for (const [dark, ground] of [[false, groundOf(':root')], [true, groundOf('\\.dark')]]) {
    for (const path of [...FOR_ALL, ...INSIDE]) {
      const html = await open(path, FOR_ALL.includes(path) ? undefined : her, dark && 'hh180-look=dark');
      assert.equal(tagsOf(html).find((t) => t.attrs.name === 'theme-color').attrs.content, ground, path);
    }
  }
});

// A day

test('a day’s number is the button that colours it in', async () => {
  for (const [who, cookie] of [['his', his], ['her', her]]) {
    const html = await open('/day/10', cookie);
    const [button] = /<button\b[^>]*data-mark="done"[^]*?<\/button>/.exec(html);
    assert.ok(button.includes(cup(10, who)), who);
    assert.match(textOf(`<body>${button}`), /^Colour in Day 10 Coloured in Undo$/);
    assert.equal(drawings(html, 'cup').length, 1);
  }
});

test('beside it are all days, small, and the one that is open has a ring', async () => {
  for (const day of [3, 9]) await mark(her, day);
  const picture = async (path) => drawings(await open(path, her), 'tiles');
  assert.deepEqual(await picture('/day/10'), [String(tiles('her', { reached: 10, current: 10, done: new Set([3, 9]), here: 10, flat: true }))]);
  assert.deepEqual(await picture('/day/3'), [String(tiles('her', { reached: 10, current: 10, done: new Set([3, 9]), here: 3, flat: true }))]);
  // public/record.js colours in the one that is "here".
  assert.equal(tagsOf(await open('/day/10', her)).filter((t) => has(t, 'here')).length, 1);
});

test('the number of a day to come can’t be tapped', async () => {
  const html = await open('/day/11', her);
  assert.equal(drawings(html, 'cup').length, 0);
  const [closed] = /<p class="pour closed">[^]*?<\/p>/.exec(html);
  assert.ok(closed.includes(number(11, 'her')));
  assert.equal(textOf(`<body>${closed}`), 'Colour it in from 11 January');
});

test('before Day 1 the number is that of the days that are left', async () => {
  for (const [moment, left] of [['2026-12-14 12:00', 18], ['2026-12-31 23:59', 1]]) {
    await api.setNow(at(moment));
    const html = await open('/today', his);
    const [way] = /<a class="pour"[^]*?<\/a>/.exec(html);
    assert.ok(way.includes(number(left, 'his')), moment);
    assert.deepEqual([linksOf(way), textOf(`<body>${way}`)], [['/day/1'], 'Read Day 1']);
    assert.equal(coloured(html), 0);
  }
});

// Weeks, all days, and the ends of the book

test('a week has the numbers of its days, which a screen reader finds only once', async () => {
  for (const day of [8, 10]) await mark(her, day);
  const html = await open('/week/2', her);
  const [seven] = /<ol class="seven"[^]*?<\/ol>/.exec(html);
  assert.equal(tagsOf(seven)[0].attrs['aria-hidden'], 'true');
  const ways = tagsOf(seven).filter((t) => t.name === 'a');
  assert.deepEqual(ways.map(({ attrs }) => [attrs.href, attrs.class, attrs.tabindex]), [
    ['/day/8', 'off on', '-1'], ['/day/9', 'off', '-1'], ['/day/10', 'off now on', '-1'], ['/day/11', 'later', '-1'], ['/day/12', 'later', '-1'], ['/day/13', 'later', '-1'], ['/day/14', 'later', '-1']]);
  for (const day of [8, 9, 10, 11, 12, 13, 14]) assert.ok(seven.includes(number(day, 'her', { day })), `Day ${day}`);
  assert.equal(textOf(`<body>${seven}`), 'Fri Sat Today Mon Tue Wed Thu');
});

test('the 180 is there as it is now, full on the cover, and at the end as it has become', async () => {
  for (const day of [1, 9]) await mark(her, day);
  const picture = async (path, cookie) => solids(await open(path, cookie));
  const now = { reached: 10, current: 10, done: new Set([1, 9]) };
  assert.deepEqual(await picture('/flower', her), [String(tiles('her', { ...now, links: true }))]);
  assert.deepEqual(await picture('/closing', her), [String(tiles('her', now))]);
  assert.deepEqual(await picture('/closing', his), [String(tiles('his', { reached: 10, current: 10, done: new Set() }))]);
  assert.deepEqual(await picture('/cover', her), [String(tiles('her'))]);
});

test('every note has the number of its day', async () => {
  await ok(api.post('/api/note', { page: 'day-9', text: 'ninth', rev: 0 }, { cookie: his }));
  await ok(api.post('/api/note', { page: 'day-10', text: 'tenth', rev: 0 }, { cookie: his }));
  await mark(his, 9);
  const notes = (await open('/notes/january', his)).match(/<article[^]*?<\/article>/g);
  assert.deepEqual(notes.map((note) => [drawings(note, 'number')[0], /^<article class="on"/.test(note)]),
    [[String(number(9, 'his', { day: 9 })), true], [String(number(10, 'his', { day: 10 })), false]]);
});

test('the settings speak of days, not of a flower', async () => {
  const html = await open('/settings', her);
  assert.match(textOf(html), /Show your 180 days on the open page/);
  assert.doesNotMatch(textOf(html), /flower/);
});

test('the drawings of the books, which are green on paper, are drawn in coffee', async () => {
  const pages = await Promise.all(['how', 'opening'].map((id) => open(`/book/${id}`, his)));
  const green = new Set(pages.join('').match(/<svg class="drawing"[^]*?<\/svg>/g).join('').match(/(?:fill|stroke)="#\w{6}"/g));
  assert.ok(green.size > 2);
  for (const colour of green) assert.match(style, new RegExp(`\\.drawing \\[${colour}\\]`), colour);
});
