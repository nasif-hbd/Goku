import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAYS, PHOTO_DAYS } from '../src/calendar.js';
import { dahlia, emblem, half, wheel } from '../src/dahlia/petals.js';
import { linksOf, tagsOf } from './html.js';

const NONE = { reached: 0, current: null, done: new Set() };
/** What a drawing needs to know in the middle of the 180 days. */
const on = (day) => ({ reached: day, current: day });
const numbered = (who, now = NONE) => String(half(who, { ...now, links: true }));

/** Where the days stand in a drawing, seen from the middle of the flower: how far out, and how far round from the top. */
const placesIn = (svg) => new Map([...svg.matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)"[^>]*>(\d+)<\/text>/g)]
  .map(([, x, y, day]) => [Number(day), { x: Number(x), out: Math.hypot(x, y), round: Math.atan2(Math.abs(x), -y) }]));
const petalsOf = (svg) => tagsOf(svg).filter((t) => t.name === 'use');
const has = (tag, name) => (tag.attrs.class ?? '').split(' ').includes(name);

test('the flower opens from the middle: Day 1 is at the top of the innermost row, and every row runs down', () => {
  const places = placesIn(numbered('her'));
  assert.deepEqual([...places.keys()], Array.from({ length: DAYS }, (_, i) => i + 1));
  const rows = [];
  let before = { out: 0, round: 0 };
  for (const place of places.values()) {
    if (place.out > before.out + 5) rows.push(0);
    else assert.ok(Math.abs(place.out - before.out) < 1.5 && place.round > before.round, 'further down in the same row');
    rows[rows.length - 1] += 1;
    before = place;
  }
  assert.deepEqual(rows, [6, 9, 13, 16, 20, 24, 27, 31, 34]);
  assert.ok(places.get(1).round < 0.35 && places.get(180).round > 3.05, 'the last day ends the last row');
});

test('a day has the same room everywhere in the flower', () => {
  const places = [...placesIn(numbered('her')).values()];
  const near = places.map(({ out, round }, i) => Math.min(...places.filter((_, j) => j !== i).map((other) =>
    Math.hypot(out * Math.sin(round) - other.out * Math.sin(other.round), out * Math.cos(round) - other.out * Math.cos(other.round)))));
  assert.ok(Math.min(...near) > 7.9, `two days are only ${Math.min(...near)} apart`);
  assert.ok(Math.max(...near) < 10.5, `a day is ${Math.max(...near)} away from all others`);
});

test('his half is hers in a mirror, and the two meet in the middle', () => {
  const [his, hers] = ['his', 'her'].map((who) => placesIn(numbered(who)));
  for (const [day, { x, out, round }] of hers) {
    assert.ok(x > 0 && his.get(day).x === -x, `Day ${day}`);
    assert.ok(Math.abs(his.get(day).out - out) + Math.abs(his.get(day).round - round) < 1e-9, `Day ${day}`);
  }
  const boxOf = (who) => /viewBox="([^"]+)"/.exec(numbered(who))[1].split(' ').map(Number);
  const [left, right] = [boxOf('his'), boxOf('her')];
  assert.equal(left[0] + left[2], 0);
  assert.equal(right[0], 0);
  assert.deepEqual([left[1], left[2], left[3]], [right[1], right[2], right[3]]);
});

test('every day is a link that says which day it is and what is special about it, in the order of the days', () => {
  const svg = numbered('her', { ...on(40), done: new Set([1, 2, 40]) });
  assert.deepEqual(linksOf(svg), Array.from({ length: DAYS }, (_, i) => `/day/${i + 1}`));
  const says = tagsOf(svg).filter((t) => t.name === 'a').map((t) => t.attrs['aria-label']);
  assert.deepEqual([says[0], says[1], says[2], says[29], says[39], says[179]],
    ['Day 1, photo day, coloured in', 'Day 2, coloured in', 'Day 3', 'Day 30, photo day', 'Day 40, today, coloured in', 'Day 180, photo day']);
  assert.match(svg, /<svg [^>]*role="group" aria-label="The 180 days"/);
});

test('a petal shows if its day is coloured in, over, today, still to come or a photo day', () => {
  for (const who of ['his', 'her']) {
    for (const links of [false, true]) {
      const svg = String(half(who, { ...on(40), done: new Set([1, 2, 40]), links }));
      const petals = petalsOf(svg);
      assert.equal(petals.length, DAYS, 'one for each day');
      const count = (name) => petals.filter((t) => has(t, name)).length;
      assert.deepEqual(['on', 'off', 'later', 'now', 'here', 'photo'].map(count), [3, 40, 140, 1, 0, PHOTO_DAYS.length]);
      if (!links) assert.match(svg, /<svg [^>]*aria-hidden="true"/);
      const days = tagsOf(svg).filter((t) => t.name === 'a');
      for (const a of days) assert.equal(has(a, 'on'), a.attrs['aria-label'].endsWith('coloured in'), a.attrs.href);
      const looks = (name) => new Set((name === 'a' ? days : petals).map((t) => t.attrs.class.replace('dot ', '')).sort());
      if (links) assert.deepEqual(looks('a'), looks('use'), 'the numbers know what the petals know');
    }
  }
});

test('on the page of a day only that day stands out', () => {
  const petals = petalsOf(String(half('her', { ...on(40), done: new Set([7]), here: 7 })));
  assert.deepEqual(petals.filter((t) => has(t, 'here')).map((t) => t.attrs.class), ['off here on']);
  assert.equal(petals.filter((t) => has(t, 'now')).length, 0);
  assert.equal(petalsOf(String(half('her', { ...on(40), done: new Set(), here: 40 }))).filter((t) => has(t, 'here')).length, 1);
});

test('photo days have a disc behind their number, like a lens', () => {
  const lenses = (svg) => [...String(svg).matchAll(/<a [^>]*href="\/day\/(\d+)"[^>]*>(?:(?!<\/a>).)*class="lens"/g)].map(([, day]) => Number(day));
  assert.deepEqual(lenses(half('his', { ...NONE, links: true })), PHOTO_DAYS);
  assert.deepEqual(lenses(wheel('his', 28, NONE)), [30]);
  assert.deepEqual(lenses(wheel('his', 40, NONE)), []);
});

test('around a day are the seven before it and the seven after it', () => {
  const svg = String(wheel('her', 10, { ...on(10), done: new Set([3, 9]) }));
  assert.deepEqual(linksOf(svg), [3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17].map((day) => `/day/${day}`));
  assert.match(svg, /role="group" aria-label="The days around Day 10"/);
  const looks = tagsOf(svg).filter((t) => t.name === 'a').map((t) => [t.attrs['aria-label'], has(t, 'on') ? 'on' : has(t, 'off') ? 'off' : 'later']);
  assert.deepEqual([looks[0], looks[1], looks[6], looks[7]], [['Day 3, coloured in', 'on'], ['Day 4', 'off'], ['Day 9, coloured in', 'on'], ['Day 11', 'later']]);
  // Earlier days are above, later ones below, and his are on the other side.
  for (const [who, side] of [['his', -1], ['her', 1]]) {
    const places = [...String(wheel(who, 100, { ...on(100), done: new Set() })).matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)"[^>]*>(\d+)</g)].map((m) => m.slice(1).map(Number));
    assert.equal(places.length, 14);
    for (const [x, y, day] of places) assert.ok(Math.sign(x) === side && (day < 100 ? y < -10 : y > 10), `${who} ${day}`);
    assert.deepEqual(places.map(([, y]) => y), places.map(([, y]) => y).toSorted((a, b) => a - b), 'from top to bottom');
  }
});

test('where the book has no days any more, the petals are empty and lead nowhere', () => {
  for (const [day, days] of [[1, [2, 3, 4, 5, 6, 7, 8]], [3, [1, 2, 4, 5, 6, 7, 8, 9, 10]], [180, [173, 174, 175, 176, 177, 178, 179]]]) {
    const svg = String(wheel('his', day, NONE));
    assert.deepEqual(linksOf(svg), days.map((other) => `/day/${other}`), `around Day ${day}`);
    const empty = petalsOf(svg).filter((t) => has(t, 'none'));
    assert.equal(empty.length, 14 - days.length, `around Day ${day}`);
    assert.equal(petalsOf(svg).length, 14);
  }
});

test('both halves together show the days of those who show them', () => {
  const course = on(9);
  const parts = (svg) => ['his', 'her'].map((who) => new RegExp(`<g class="${who}( quiet)?">([^]*?)</g></g>`).exec(svg)).map(([, quiet, inside]) => [Boolean(quiet), petalsOf(inside).filter((t) => has(t, 'on')).length]);
  const [his, her] = [{ course, done: new Set([1, 2, 3]) }, { course, done: new Set([1]) }];
  assert.deepEqual(parts(String(dahlia({ his, her }))), [[false, 3], [false, 1]]);
  // In full bloom next to somebody's real days it would look as if all of them had been coloured in.
  assert.deepEqual(parts(String(dahlia({ his, her: null }))), [[false, 3], [true, 0]]);
  assert.deepEqual(parts(String(dahlia({ his: null, her }))), [[true, 0], [false, 1]]);
  // Nobody's days: just a flower.
  assert.deepEqual(parts(String(dahlia({ his: null, her: null }))), [[false, 180], [false, 180]]);
});

test('every shape that a drawing uses is there, once', () => {
  const now = { ...on(100), done: new Set([5]) };
  const [first, again] = [emblem(), emblem(true)].map(String);
  const day = [first, wheel('his', 100, now), half('his', now), again].join('');
  const open = String(dahlia({ his: null, her: null }));
  for (const drawing of [day, open]) {
    const tags = tagsOf(drawing);
    const ids = tags.map((t) => t.attrs.id).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length, 'an id is there twice');
    for (const { attrs } of petalsOf(drawing)) assert.ok(ids.includes(attrs.href.slice(1)), `${attrs.href} is missing`);
  }
});
