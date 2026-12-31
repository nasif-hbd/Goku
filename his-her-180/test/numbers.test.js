import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAYS, PHOTO_DAYS } from '../src/calendar.js';
import { cup, number, placeOf, sign, tiles } from '../src/coffee/numbers.js';
import { linksOf, tagsOf as tagsIn } from './html.js';

const tagsOf = (svg) => tagsIn(String(svg));
const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const all = Array.from({ length: DAYS }, (_, i) => i + 1);
const has = (tag, name) => (tag.attrs.class ?? '').split(' ').includes(name);
const tilesOf = (svg) => tagsOf(svg).filter((t) => has(t, 'tile'));
const count = (svg, name) => tilesOf(svg).filter((t) => has(t, name)).length;

/** Points on a part of a circle from one point to another, worked out from its radius and the side it bends to. */
function bend([x1, y1], [r, , , isLong, isClockwise, x2, y2]) {
  const half = Math.hypot(x2 - x1, y2 - y1) / 2;
  const away = Math.sqrt(Math.max(r * r - half * half, 0)) * (isLong === isClockwise ? -1 : 1);
  const [cx, cy] = [(x1 + x2) / 2 - (y2 - y1) / (2 * half) * away, (y1 + y2) / 2 + (x2 - x1) / (2 * half) * away];
  const [from, to] = [Math.atan2(y1 - cy, x1 - cx), Math.atan2(y2 - cy, x2 - cx)];
  const turn = (to - from + (isClockwise ? 4 : -4) * Math.PI) % (2 * Math.PI);
  return Array.from({ length: 41 }, (_, i) => [cx + r * Math.cos(from + turn * i / 40), cy + r * Math.sin(from + turn * i / 40)]);
}

/** Points along a digit's outline, and whether any of its lines is bent. */
function drawn(digit, who) {
  const [path] = tagsOf(number(digit, who)).filter((t) => t.name === 'path');
  const points = [];
  let [x, y] = [0, 0];
  for (const [, letter, rest] of path.attrs.d.matchAll(/([MHVLAZ])([^MHVLAZ]*)/g)) {
    const n = (rest.match(/-?[\d.]+/g) ?? []).map(Number);
    if (letter === 'A') points.push(...bend([x, y], n));
    if (letter === 'H') [x] = n;
    else if (letter === 'V') [y] = n;
    else if (letter !== 'Z') [x, y] = n.slice(-2);
    points.push([x, y]);
  }
  return { points, isBent: path.attrs.d.includes('A') };
}

// The number 180, with a tile for every day

/** What a drawing needs to know in the middle of the 180 days. */
const on = (day) => ({ reached: day, current: day });

test('180 tiles write the number 180', () => {
  const rows = Array.from({ length: 16 }, () => Array(16).fill('.'));
  for (const day of all) {
    const [column, row] = placeOf(day);
    assert.equal(rows[row][column], '.', `the tile of Day ${day} lies on another one`);
    rows[row][column] = '#';
  }
  const [bar, gap] = ['##.######.######', '##.##..##.##..##'];
  assert.deepEqual(rows.map((row) => row.join('')), [bar, bar, gap, gap, gap, gap, gap, '##.######.##..##', '##.######.##..##', gap, gap, gap, gap, gap, bar, bar]);
});

test('the days fill the number from the bottom, like a cup', () => {
  assert.deepEqual([placeOf(1), placeOf(DAYS)], [[0, 15], [15, 0]]);
  for (const day of all.slice(1)) {
    const [[before, below], [column, row]] = [placeOf(day - 1), placeOf(day)];
    assert.ok(row === below ? column > before : row === below - 1, `Day ${day} is the next one to the right, or begins the row above`);
  }
});

test('his tiles are square and hers are round', () => {
  for (const [who, shape] of [['his', 'rect'], ['her', 'circle']]) {
    const found = tilesOf(tiles(who, { reached: 0, current: null, done: new Set() }));
    assert.equal(found.length, DAYS);
    assert.deepEqual([...new Set(found.map((t) => t.name))], [shape]);
  }
  // What belongs to both has his on the left and hers on the right.
  const both = tilesOf(sign());
  assert.equal(both.length, DAYS);
  for (const { name, attrs } of both) assert.equal(name, Number(attrs.x ?? attrs.cx) < 8 ? 'rect' : 'circle');
});

test('every day is a link that says which day it is and what is special about it, in the order of the days', () => {
  const svg = String(tiles('her', { ...on(40), done: new Set([1, 2, 40]), links: true }));
  assert.deepEqual(linksOf(svg), all.map((day) => `/day/${day}`));
  const says = tagsOf(svg).filter((t) => t.name === 'a').map((t) => t.attrs['aria-label']);
  assert.deepEqual([says[0], says[1], says[2], says[29], says[39], says[179]],
    ['Day 1, photo day, coloured in', 'Day 2, coloured in', 'Day 3', 'Day 30, photo day', 'Day 40, today, coloured in', 'Day 180, photo day']);
  assert.match(svg, /<svg [^>]*role="group" aria-label="The 180 days"/);
});

test('a tile shows if its day is coloured in, over, today, still to come or a photo day', () => {
  for (const who of ['his', 'her']) {
    for (const links of [false, true]) {
      const svg = String(tiles(who, { ...on(40), done: new Set([1, 2, 40]), links }));
      assert.deepEqual(['on', 'off', 'later', 'now', 'here', 'photo'].map((name) => count(svg, name)), [3, 40, 140, 1, 0, PHOTO_DAYS.length]);
      assert.equal(tagsOf(svg).filter((t) => has(t, 'ring')).length, 1, 'only today has a ring');
      assert.equal(tagsOf(svg).filter((t) => has(t, 'lens')).length, PHOTO_DAYS.length);
      if (!links) assert.match(svg, /<svg [^>]*aria-hidden="true"/);
      const days = tagsOf(svg).filter((t) => t.name === 'a');
      assert.equal(days.length, links ? DAYS : 0);
      for (const a of days) assert.equal(has(a, 'on'), a.attrs['aria-label'].endsWith('coloured in'), a.attrs.href);
    }
  }
});

test('on the page of a day only that day stands out', () => {
  const small = tiles('her', { ...on(40), done: new Set([7]), here: 7 });
  assert.deepEqual(tilesOf(small).filter((t) => has(t, 'here')).map((t) => t.attrs.class), ['tile off here on']);
  assert.deepEqual([count(small, 'now'), tagsOf(small).filter((t) => has(t, 'ring')).length], [0, 1]);
  const ring = (svg) => /<\w+ class="ring"[^>]*>/.exec(svg)[0];
  assert.notEqual(ring(small), ring(tiles('her', { ...on(40), done: new Set([7]), here: 40 })), 'the ring is around that day');
});

test('a private number shows no days at all, and one without a record is full', () => {
  const quiet = tiles('his', { ...on(40), done: null });
  assert.equal(tilesOf(quiet).length, DAYS);
  assert.deepEqual(['on', 'off', 'later', 'now', 'photo'].map((name) => count(quiet, name)), [0, 0, 0, 0, 0]);
  assert.doesNotMatch(String(quiet), /ring|lens/);
  const full = tiles('his');
  assert.equal(count(full, 'on'), DAYS);
  assert.doesNotMatch(String(full), /ring|lens/);
});

// The digits

test('every digit is sixteen high and stands on one grid, so that any number is as high as any other', () => {
  for (const who of ['his', 'her']) for (const digit of DIGITS) {
    const { points } = drawn(digit, who);
    const width = digit === 1 ? 4 : 6;
    for (const [i, size] of [[0, width], [1, 16]]) {
      const places = points.map((point) => point[i]);
      const ends = [Math.min(...places), Math.max(...places)].map((end) => Number(end.toFixed(2)));
      assert.deepEqual(ends, [0, size], `${who} ${digit}`);
    }
    assert.match(String(number(digit, who)), new RegExp(`viewBox="0 0 ${width} 16"`));
  }
  for (const [n, width] of [[71, 11], [42, 13], [111, 14], [180, 18]]) assert.match(String(number(n, 'his')), new RegExp(`viewBox="0 0 ${width} 16"`));
});

test('his digits have corners and hers are round', () => {
  for (const digit of DIGITS) assert.deepEqual([drawn(digit, 'his').isBent, drawn(digit, 'her').isBent], [false, true], `${digit}`);
});

test('no two digits look the same', () => {
  for (const who of ['his', 'her']) assert.equal(new Set(DIGITS.map((digit) => /<g[^>]*>[^]*<\/g>/.exec(number(digit, who))[0])).size, 10);
});

test('the number of a day is as strong as its own tile: the coffee gets stronger from day to day', () => {
  /** How far up the scale, from 0 to 1, a gradient is at this height. */
  const strength = (svg, id, y) => {
    const { y1, y2 } = tagsOf(svg).find((t) => t.attrs.id === id).attrs;
    return (Number(y1) - y) / (Number(y1) - Number(y2));
  };
  const picture = tiles('his', { ...on(180), done: new Set(all) });
  let before = 0;
  for (const day of [1, 15, 71, 100, 180]) {
    const own = strength(cup(day, 'his'), 'pour', 8);
    assert.ok(Math.abs(own - strength(picture, 'roast-his', placeOf(day)[1] + .5)) < 1e-9, `Day ${day}`);
    assert.ok(own > before && own < 1, `Day ${day}`);
    before = own;
  }
});

test('a day’s number has its level of coffee inside, in its own shape', () => {
  const svg = String(cup(71, 'her'));
  assert.match(svg, /<svg class="cup"[^>]*aria-hidden="true"/);
  const [clip] = /<clipPath id="cup">[^]*?<\/clipPath>/.exec(svg);
  const shapes = (markup) => tagsOf(markup).filter((t) => t.name === 'path').map((t) => [t.attrs.d, t.attrs.transform]);
  assert.deepEqual(shapes(clip), shapes(number(71, 'her')));
  assert.match(svg, /<g clip-path="url\(#cup\)"><path class="level" fill="url\(#pour\)"/);
});

test('every shape and colour that a drawing uses is there, once', () => {
  const now = { ...on(100), done: new Set([5]) };
  const days = [71, 72, 73].map((day) => number(day, 'his', { day }));
  for (const drawing of [
    [cup(71, 'his'), tiles('his', { ...now, here: 71 })],
    [tiles('his', now), tiles('her', now)],
    [sign()],
    [...days, tiles('her', now)],
  ].map((parts) => parts.join(''))) {
    const ids = tagsOf(drawing).map((t) => t.attrs.id).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length, 'an id is there twice');
    const used = [...drawing.matchAll(/url\(#([\w-]+)\)/g)].map(([, id]) => id);
    assert.ok(used.length > 0);
    for (const id of used) assert.ok(ids.includes(id), `${id} is missing`);
  }
});
