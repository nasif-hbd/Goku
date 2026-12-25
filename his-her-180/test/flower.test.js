import test from 'node:test';
import assert from 'node:assert/strict';
import { DOTS, flower, miniFlower } from '../src/flower.js';

const count = (text, pattern) => [...String(text).matchAll(pattern)].length;

test('there is a dot for each of the 180 days and none overlap', () => {
  assert.equal(DOTS.length, 180);
  for (let a = 0; a < 180; a++) {
    for (let b = a + 1; b < 180; b++) {
      const gap = Math.hypot(DOTS[a][0] - DOTS[b][0], DOTS[a][1] - DOTS[b][1]);
      assert.ok(gap > 17, `days ${a + 1} and ${b + 1} are ${gap.toFixed(1)} apart`);
    }
  }
});

test('the days grow from the foot of the stem to the petals', () => {
  assert.ok(DOTS[0][1] > DOTS[29][1], 'Day 1 is below Day 30');
  assert.ok(DOTS[44][0] < DOTS[29][0] && DOTS[45][0] > DOTS[29][0], 'Days 31–45 are the left leaf, 46–60 the right');
  assert.ok(DOTS[60][0] < DOTS[179][0], 'Day 61 is on the left, Day 180 on the right');
});

test('in a person’s own flower every day is a link that says whether it is coloured in', () => {
  const svg = flower({ who: 'her', done: new Set([1, 3]), today: 3, link: true, numbers: true });
  assert.equal(count(svg, /<a /g), 180);
  assert.match(String(svg), /<a href="\/day\/1"[^>]*aria-label="Day 1, coloured in"/);
  assert.match(String(svg), /<a href="\/day\/2"[^>]*aria-label="Day 2"/);
  assert.match(String(svg), /<a href="\/day\/3"[^>]*aria-label="Day 3, today, coloured in"/);
  assert.equal(count(svg, /class="dot[^"]* on\b/g), 2);
});

test('a flower without links is one labelled picture', () => {
  const svg = String(flower({ who: 'his', done: new Set([1, 2, 180]), label: 'His flower, 3 days coloured in' }));
  assert.match(svg, /<svg[^>]*role="img"[^>]*aria-label="His flower, 3 days coloured in"/);
  assert.equal(count(svg, /<a /g), 0);
  assert.equal(count(svg, /<text/g), 0);
  assert.equal(count(svg, /class="dot[^"]* on\b/g), 3);
});

test('the small flower shows coloured days and where you are, and is hidden from screen readers', () => {
  const svg = String(miniFlower({ who: 'his', done: new Set([1, 2]), day: 4 }));
  assert.match(svg, /<svg[^>]*aria-hidden="true"/);
  assert.equal(count(svg, /class="dot[^"]* on\b/g), 2);
  assert.equal(count(svg, /class="dot[^"]* here\b/g), 1);
});
