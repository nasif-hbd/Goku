// The flower of Dahlia, which has 180 petals, and all of pages.test.js and frame.test.js again in Dahlia.

import test from 'node:test';
import assert from 'node:assert/strict';
import { DAYS, PHOTO_DAYS } from '../src/calendar.js';
import { flower, garden, miniFlower, partOfFlower, PLACES, plant, ROWS } from '../src/dahlia.js';
import { linksOf, tagsOf } from './html.js';

process.env.LOOK = 'dahlia';
await import('./frame.test.js');
await import('./pages.test.js');

const has = (tag, name) => (tag.attrs.class ?? '').split(' ').includes(name);
const petalsOf = (svg) => tagsOf(String(svg)).filter((t) => t.name === 'use');
const COURSE = { who: 'her', done: new Set([1, 2, 40]), current: 40 };
/** The day that a petal stands for, from where it is. */
const dayOf = ({ attrs }) => PLACES.findIndex(({ row, turn }) => attrs.href === `#petal-${row}` && attrs.transform === `rotate(${turn})`) + 1;

test('there is a petal for each of the 180 days, in rows that open from the middle', () => {
  assert.equal(PLACES.length, DAYS);
  assert.deepEqual(ROWS.map(({ count }, row) => [count, PLACES.filter((place) => place.row === row).length]), ROWS.map(({ count }) => [count, count]));
  const out = PLACES.map(({ x, y }) => Math.hypot(x, y));
  for (let i = 1; i < DAYS; i++) {
    const [before, place] = [PLACES[i - 1], PLACES[i]];
    if (place.row === before.row) assert.ok(place.turn > before.turn && Math.abs(out[i] - out[i - 1]) < 0.1, `Day ${i + 1} is the next one round`);
    else assert.ok(place.turn === 0 && out[i] > out[i - 1] + 5, `Day ${i + 1} begins the next row, at the top`);
  }
});

test('a day has room for its number everywhere in the flower', () => {
  const near = PLACES.map((a) => Math.min(...PLACES.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
  assert.ok(Math.min(...near) > 10.4, `two days are only ${Math.min(...near)} apart`);
  assert.ok(Math.max(...near) < 16, `a day is ${Math.max(...near)} away from all others`);
});

test('every petal leads to its day and says what is special about it, in the order of the days', () => {
  const svg = String(flower({ ...COURSE, link: true, numbers: true }));
  assert.deepEqual(linksOf(svg), Array.from({ length: DAYS }, (_, i) => `/day/${i + 1}`));
  const says = tagsOf(svg).filter((t) => t.name === 'a').map((t) => t.attrs['aria-label']);
  assert.deepEqual([1, 2, 3, 30, 40, 180].map((day) => says[day - 1]),
    ['Day 1, photo day, coloured in', 'Day 2, coloured in', 'Day 3', 'Day 30, photo day', 'Day 40, today, coloured in', 'Day 180, photo day']);
  assert.match(svg, /<svg [^>]*role="group" aria-label="The 180 days"/);
  // Each number stands on its own petal.
  assert.deepEqual([...svg.matchAll(/<text x="([-\d.]+)" y="[-\d.]+">(\d+)</g)].map(([, x, day]) => [Number(x), Number(day)]), PLACES.map(({ x }, i) => [x, i + 1]));
});

test('a petal shows if its day is coloured in, today or a photo day, with and without links', () => {
  for (const link of [false, true]) {
    const svg = flower({ ...COURSE, link, label: 'Her flower' });
    const petals = petalsOf(svg);
    const days = (name) => petals.filter((t) => has(t, name)).map(dayOf).toSorted((a, b) => a - b);
    assert.deepEqual(petals.map(dayOf).toSorted((a, b) => a - b), Array.from({ length: DAYS }, (_, i) => i + 1), 'one for each day');
    assert.deepEqual([days('on'), days('now'), days('photo')], [[1, 2, 40], [40], PHOTO_DAYS]);
    if (link) for (const a of tagsOf(String(svg)).filter((t) => t.name === 'a')) assert.equal(has(a, 'on'), a.attrs['aria-label'].endsWith('coloured in'), a.attrs.href);
    else assert.match(String(svg), /<svg [^>]*role="img" aria-label="Her flower"/);
  }
});

test('a private flower shows not a single day', () => {
  const petals = petalsOf(flower({ who: 'his', done: null, label: 'his180, kept private' }));
  assert.equal(petals.length, DAYS);
  assert.ok(petals.every((t) => t.attrs.class === 'petal quiet'));
});

test('the small flower shows coloured days and where you are, and is hidden from screen readers', () => {
  const svg = miniFlower({ who: 'her', done: new Set([1, 9]), days: [8, 9, 10] });
  const days = (name) => petalsOf(svg).filter((t) => has(t, name)).map(dayOf).toSorted((a, b) => a - b);
  assert.deepEqual([days('on'), days('here')], [[1, 9], [8, 9, 10]]);
  assert.match(String(svg), /<svg [^>]*aria-hidden="true"/);
  assert.match(String(plant('his')), /<svg [^>]*aria-hidden="true"/);
});

test('each of the six parts is a ring of its own, further out every time', () => {
  const ringOf = (first) => tagsOf(String(partOfFlower('her', first))).filter((t) => t.attrs.class === 'is').map((t) => Number(t.attrs.r));
  const rings = [1, 31, 61, 91, 121, 151].map(ringOf);
  assert.ok(rings.every((ring) => ring.length === 1));
  assert.deepEqual(rings.flat(), rings.flat().toSorted((a, b) => a - b));
});

test('every shape that two flowers on a page use is there, once', () => {
  const both = ['his', 'her'].map((who) => flower({ who, done: new Set(), label: who, again: who === 'her' }));
  for (const drawing of [both.join(''), String(garden), plant('his') + plant('her', true)]) {
    const ids = tagsOf(drawing).map((t) => t.attrs.id).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length, 'an id is there twice');
    const petals = petalsOf(drawing);
    assert.equal(petals.length, 2 * DAYS);
    for (const { attrs } of petals) assert.ok(ids.includes(attrs.href.slice(1)), `${attrs.href} is missing`);
  }
});
