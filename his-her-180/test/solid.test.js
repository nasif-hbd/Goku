// The sums behind the solid flowers and numbers, which need no browser. What they look like and how they're held is
// tested in browser-solid.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { number } from '../src/coffee/numbers.js';
import { aurora } from '../src/scenes/aurora.js';
import { blossoms } from '../src/scenes/blossoms.js';
import { meadow } from '../src/scenes/meadow.js';
import { dahlia, garden, pine } from '../src/skins.js';

// The scripts of the page look at the page as soon as they're loaded.
globalThis.document = { documentElement: {}, createElement: () => ({ getContext: () => null }) };
globalThis.matchMedia = () => ({ matches: false });
const { outlines } = await import('../public/number.js');
const { around, between, clamp, mix, unit } = await import('../public/measure.js');

const near = (one, other, by = 1e-9) => one.forEach((value, i) => assert.ok(Math.abs(value - other[i]) <= by, `${one} and ${other}`));
const area = (points) => points.reduce((sum, [x, y], i) => {
  const [nx, ny] = points[(i + 1) % points.length];
  return sum + (x * ny - nx * y) / 2;
}, 0);

test('the outlines of a square and of a disc are as large as they are drawn', () => {
  const [square] = outlines('M0 0H4V4H0Z');
  assert.deepEqual(square, [[0, 0], [4, 0], [4, 4], [0, 4]]);
  for (const turn of [0, 1]) {
    const [disc] = outlines(`M0 2A2 2 0 1 ${turn} 4 2A2 2 0 1 ${turn} 0 2Z`);
    assert.ok(Math.abs(Math.abs(area(disc)) - Math.PI * 4) < 0.1, `an area of ${area(disc)}`);
    for (const [x, y] of disc) assert.ok(Math.abs(Math.hypot(x - 2, y - 2) - 2) < 1e-9, `${x}, ${y} is on the circle`);
  }
});

test('the smaller and the larger part of a circle are told apart, on both sides', () => {
  const quarter = Math.PI - 2; // a circle of 2 over a right angle, without its triangle
  for (const [isLong, isRight, size] of [[0, 0, quarter], [0, 1, quarter], [1, 0, Math.PI * 3 + 2], [1, 1, Math.PI * 3 + 2]]) {
    const [part] = outlines(`M2 0A2 2 0 ${isLong} ${isRight} 0 2Z`);
    assert.ok(Math.abs(Math.abs(area(part)) - size) < 0.1, `${isLong} ${isRight}: ${area(part)} and ${size}`);
  }
});

test('the numbers of all days give closed outlines within their drawing, with a hole where they have one', () => {
  const holes = { 0: 1, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 1, 7: 0, 8: 2, 9: 1 }; // the 4 is open at the top
  for (const who of ['his', 'her']) {
    for (let day = 1; day <= 180; day++) {
      const drawing = String(number(day, who));
      const [, width, height] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(drawing).map(Number);
      const digits = [...drawing.matchAll(/<path([^>]*)>/g)].map(([, about]) => ({
        shift: Number(/translate\((\d+)/.exec(about)?.[1] ?? 0), lines: outlines(/ d="([^"]+)"/.exec(about)[1]),
      }));
      assert.equal(digits.length, String(day).length, `${who} ${day}`);
      digits.forEach(({ shift, lines }, i) => {
        const digit = String(day)[i];
        for (const line of lines) {
          assert.ok(line.length >= 3 && Math.abs(area(line)) > 0.1, `${who} ${day}: ${digit}`);
          for (const [x, y] of line) assert.ok(x + shift >= -0.01 && x + shift <= width + 0.01 && y >= -0.01 && y <= height + 0.01, `${who} ${day}: ${x + shift}, ${y}`);
        }
        const inside = lines.filter((line) => lines.some((other) => other !== line && Math.abs(area(other)) > Math.abs(area(line)) && contains(other, line[0])));
        assert.equal(inside.length, holes[digit], `${who} ${day}: ${digit}`);
      });
    }
  }
});

/** Whether a point lies within an outline. */
function contains(line, [x, y]) {
  return line.reduce((is, [ax, ay], i) => {
    const [bx, by] = line[(i + 1) % line.length];
    return (ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !is : is;
  }, false);
}

test('the small sums', () => {
  assert.deepEqual([clamp(5, 0, 2), clamp(-1, 0, 2), clamp(1, 0, 2)], [2, 0, 1]);
  assert.equal(mix(10, 20, 0.25), 12.5);
  assert.deepEqual(between([0, 1, 0.5], [1, 0, 0.5], 0.5), [0.5, 0.5, 0.5]);
  near(unit([0, 3, 4]), [0, 0.6, 0.8]);
  assert.deepEqual(unit([0, 0, 0]), [0, 0, 0]);
});

test('a point that is turned stays as far away, and what lies on the axis stays where it is', () => {
  const axis = [0.6, 0.8];
  for (const angle of [0, 0.4, 1.9, Math.PI]) {
    const turn = around(axis, angle);
    near(turn([1.2, 1.6, 0]), [1.2, 1.6, 0]);
    for (const point of [[1, 0, 0], [0, 0, 1], [3, -2, 0.5]]) assert.ok(Math.abs(Math.hypot(...turn(point)) - Math.hypot(...point)) < 1e-9);
  }
  near(around([1, 0], Math.PI / 2)([0, 1, 0]), [0, 0, 1]);
});

test('Pine, Garden and Dahlia each have a landscape of their own, which only the eye needs', () => {
  const scenes = [[pine, aurora, 'aurora'], [garden, meadow, 'meadow'], [dahlia, blossoms, 'blossoms']];
  for (const [look, scene, name] of scenes) {
    assert.equal(look.scene, scene);
    const drawn = String(scene);
    assert.match(drawn, new RegExp(`^<svg class="scene ${name}"[^>]* aria-hidden="true"`));
    assert.doesNotMatch(drawn, / style=|<(?:text|title|image|script|style|a)\b|href="(?!#)|NaN|undefined/);
    const ids = [...drawn.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
    assert.equal(new Set(ids).size, ids.length, `${name}: each name once`);
    for (const [, id] of drawn.matchAll(/(?:url\(|href=")#([^)"]+)/g)) assert.ok(ids.includes(id), `${name}: ${id} is there`);
    assert.ok(drawn.length < 24000, `${name}: ${drawn.length} characters`);
  }
});
