// What only the second look has, Dahlia: the flower that a person's days are petals of, and its colours.
// same.test.js has what is the same in every look.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DAYS, PHOTO_DAYS } from '../src/calendar.js';
import { at, startApi, WAYS_IN } from './helpers.js';
import { linksOf, nameOf, SWITCH, tagsOf, textOf } from './html.js';

let api;
let his;
let her;
const DAY_TEN = at('2027-01-10 12:00');
const CHOSEN = 'hh180-style=dahlia';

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
const showFlower = (cookie, on = true) => ok(api.post('/api/flower', { on }, { cookie }));

const has = (tag, name) => (tag.attrs.class ?? '').split(' ').includes(name);
/** The petals that are coloured in, in a drawing or a whole page. */
const coloured = (html) => tagsOf(html).filter((t) => t.name === 'use' && has(t, 'on')).length;
const drawing = (html, name) => new RegExp(`<svg class="${name}"[^]*?</svg>`).exec(html)?.[0] ?? '';

const INSIDE = ['/today', '/day/3', '/day/30', '/day/99', '/week/2', '/week/5', '/flower', '/book', '/book/how', '/book/opening', '/cover', '/closing', '/notes', '/settings'];
const FOR_ALL = ['/', ...WAYS_IN, '/start', '/nope'];

const style = readFileSync(new URL('../public/dahlia.css', import.meta.url), 'utf8').replace(/\/\*[^]*?\*\//g, '');

// The open page

test('the open page says for whoever is logged in which day it is, or when Day 1 is', async () => {
  for (const [moment, first, then] of [
    ['2026-12-25 12:00', '7 days to go', 'Day 1 is Friday 1 January.'],
    ['2026-12-31 23:59', '1 day to go', 'Day 1 is Friday 1 January.'],
    ['2027-01-01 00:00', 'Day 1', 'Friday 1 January'],
    ['2027-02-11 09:00', 'Day 42', 'Thursday 11 February'],
    ['2027-06-29 23:59', 'Day 180', 'Tuesday 29 June'],
    ['2027-06-30 00:00', 'Day 180', 'The last day was Tuesday 29 June.'],
  ]) {
    await api.setNow(at(moment));
    assert.equal(textOf(await open('/', her)), `his & her 180 ${SWITCH} ${first} his180 Kept private her180 Kept private ${then} Open today’s page`, moment);
    assert.equal(textOf(await open('/')), `his & her 180 ${SWITCH} 180 days his180 Kept private her180 Kept private Side by side, each at their own pace. Log in`, moment);
  }
});

test('the flower on the open page has the coloured days of those who show them, and is in bloom while nobody does', async () => {
  for (const day of [3, 5]) await mark(his, day);
  await mark(her, 3);
  assert.equal(coloured(await open('/')), 2 * DAYS);
  await showFlower(his);
  assert.equal(coloured(await open('/')), 2);
  await showFlower(her);
  assert.equal(coloured(await open('/')), 3);
});

test('on the login page each half of the flower is a book to choose', async () => {
  const html = await open('/login');
  const [form] = /<form[^]*?<\/form>/.exec(html);
  const radios = tagsOf(form).filter((t) => t.attrs.type === 'radio').map((t) => t.attrs);
  const labels = tagsOf(form).filter((t) => t.name === 'label' && has(t, 'pick')).map((t) => [t.attrs.for, t.attrs.class]);
  assert.deepEqual(labels, radios.map(({ id, value }) => [id, `pick ${value}`]));
  assert.deepEqual(radios.map(({ value, disabled }) => [value, disabled]), [['his', undefined], ['her', undefined]]);
  assert.equal(coloured(drawing(form, 'flower')), 360);
  // The style turns the other half green, and that works only for what comes after the choice.
  assert.ok(form.lastIndexOf('type="radio"') < form.indexOf('<svg'));
  assert.equal(tagsOf(form).find((t) => t.name === 'fieldset').attrs['aria-labelledby'], tagsOf(html).find((t) => t.name === 'h1').attrs.id);

  await api.clear();
  await api.account('her');
  const one = await open('/login');
  assert.deepEqual(tagsOf(one).filter((t) => t.attrs.type === 'radio').map((t) => 'disabled' in t.attrs), [true, false]);
  assert.match(textOf(one), /his180 has no password yet/);
});

test('the phone’s own bar at the top has the colour that a page begins with', async () => {
  const theme = async (path, ...cookies) => tagsOf(await open(path, ...cookies)).find((t) => t.attrs.name === 'theme-color').attrs.content;
  const inStyle = (selector, name) => new RegExp(`[\\n}] ?${selector.replaceAll('.', '\\.')}(?:, [^{]*)? \\{[^}]*${name}: ([^;]+);`).exec(style)?.[1];
  assert.equal(inStyle('.photo-day.photo-day', '--ground'), 'var(--on)');
  for (const dark of [false, true]) {
    for (const [who, cookie] of [['his', his], ['her', her]]) {
      const look = dark && 'hh180-look=dark';
      for (const path of [...FOR_ALL, ...INSIDE]) {
        const photo = path === '/day/30';
        const expected = photo ? (dark ? inStyle(`.dark .${who}.photo-day`, '--ground') : inStyle(`.${who}`, '--on'))
          : inStyle(dark && FOR_ALL.includes(path) ? '.dark .outside' : ':root', '--ground');
        assert.match(expected, /^#\w{6}$/);
        assert.equal(await theme(path, FOR_ALL.includes(path) ? undefined : cookie, look), expected, `${who} ${path} ${dark ? 'at night' : 'by day'}`);
      }
    }
  }
});

// A day

test('a day’s own petal is the button that colours it in, between the days before and after', async () => {
  for (const day of [3, 9]) await mark(her, day);
  const html = await open('/day/10', her);
  const wheel = drawing(html, 'wheel');
  assert.deepEqual(linksOf(wheel), [3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17].map((day) => `/day/${day}`));
  assert.deepEqual([nameOf(html, '/day/9'), nameOf(html, '/day/8'), nameOf(html, '/day/11')], ['Day 9, coloured in', 'Day 8', 'Day 11']);
  assert.ok(tagsOf(html).find((t) => 'data-mark' in t.attrs && has(t, 'petal')).attrs['data-mark'] === 'done');
  assert.match(textOf(html), /Colour in Day 10/);

  // The small flower in the middle has all days, and public/record.js colours in the one that is "here".
  const heart = drawing(html, 'half');
  assert.equal(coloured(heart), 2);
  assert.equal(tagsOf(heart).filter((t) => t.name === 'use').length, DAYS);
  assert.equal(tagsOf(html).filter((t) => has(t, 'here')).length, 1);
  const own = /<use class="[^"]*\bhere\b[^"]*"[^>]*>/;
  assert.doesNotMatch(own.exec(heart)[0], /\bon\b/);
  await mark(her, 10);
  assert.match(own.exec(await open('/day/10', her))[0], /\bon\b/);
});

test('a day to come has a petal that can’t be tapped', async () => {
  const petals = tagsOf(await open('/day/11', her)).filter((t) => has(t, 'petal'));
  assert.deepEqual(petals.map((t) => [t.name, has(t, 'closed')]), [['p', true]]);
});

test('the page of a photo day has the colour of the flower', async () => {
  await api.setNow(at('2027-02-01 12:00'));
  for (const day of [1, 2, 29, 30, 31, 60]) {
    assert.equal(has(tagsOf(await open(`/day/${day}`, her)).find((t) => t.name === 'body'), 'photo-day'), PHOTO_DAYS.includes(day), `Day ${day}`);
  }
});

test('before Day 1 its petal stands among the first days', async () => {
  await api.setNow(at('2026-12-25 12:00'));
  assert.deepEqual(linksOf(drawing(await open('/today', her), 'wheel')), [2, 3, 4, 5, 6, 7, 8].map((day) => `/day/${day}`));
});

test('the cover shows the person’s half in bloom, and the last page shows it as it has become', async () => {
  for (const day of [1, 9]) await mark(her, day);
  assert.equal(coloured(drawing(await open('/cover', her), 'half')), DAYS);
  assert.equal(coloured(drawing(await open('/closing', her), 'half')), 2);
  assert.equal(coloured(drawing(await open('/closing', his), 'half')), 0);
});
