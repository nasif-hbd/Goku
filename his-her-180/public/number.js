// The big number of a day in Coffee as a solid thing: porcelain with round edges, in which the coffee rises when the day
// is coloured in. It's made from the outlines of its drawing, which src/coffee/numbers.js writes.

import { buffer, feed } from './hold.js';
import { NUMBER, programOf } from './light.js';
import { clamp, colour, mix } from './measure.js';

const SIZE = 18; // one measure of the drawing, whose lines are two wide
const [DEEP, EDGE] = [17, 6]; // half of how thick it is, and how round its edges are
const SECONDS = 1.5;

/** The points of an outline. It knows what the numbers are drawn with: lines, and arcs of circles. */
export function outlines(path) {
  const all = [];
  let at = [0, 0];
  for (const [, letter, rest] of path.matchAll(/([MLHVAZ])([^MLHVAZ]*)/g)) {
    const values = (rest.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);
    const to = { H: [values[0], at[1]], V: [at[0], values[0]], M: values.slice(-2), L: values.slice(-2), A: values.slice(-2) }[letter];
    if (letter === 'Z') continue;
    if (letter === 'M') all.push([to]);
    else if (letter === 'A') {
      const [r, , , isLong, isRight] = values;
      const [hx, hy] = [(to[0] - at[0]) / 2, (to[1] - at[1]) / 2];
      const half = Math.hypot(hx, hy);
      const up = Math.sqrt(Math.max(r * r - half * half, 0)) * (isLong === isRight ? -1 : 1) / half;
      const centre = [at[0] + hx - hy * up, at[1] + hy + hx * up];
      const [from, end] = [at, to].map(([x, y]) => Math.atan2(y - centre[1], x - centre[0]));
      let sweep = end - from;
      if (isRight && sweep <= 1e-6) sweep += 2 * Math.PI;
      if (!isRight && sweep >= -1e-6) sweep -= 2 * Math.PI;
      const steps = Math.ceil(Math.abs(sweep) / 0.16);
      for (let i = 1; i <= steps; i++) all.at(-1).push([centre[0] + r * Math.cos(from + sweep * i / steps), centre[1] + r * Math.sin(from + sweep * i / steps)]);
    } else all.at(-1).push(to);
    at = to;
  }
  const same = (one, other) => Math.hypot(one[0] - other[0], one[1] - other[1]) < 1e-3;
  return all.map((points) => points.filter((point, i) => !same(point, points[(i + 1) % points.length])));
}

const area = (points) => points.reduce((sum, [x, y], i) => {
  const [nx, ny] = points[(i + 1) % points.length];
  return sum + x * ny - nx * y;
}, 0) / 2;

/** The sides of an outline with its round edges, and its points on the front and on the back. */
function build(points, outward, into) {
  const n = points.length;
  const normals = points.map(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % n];
    const long = Math.hypot(nx - x, ny - y);
    return [(ny - y) / long * outward, (x - nx) / long * outward];
  });
  /** At a corner both sides have their own direction, and in a bend they share one. */
  const corner = (i) => {
    const [one, other] = [normals[(i + n - 1) % n], normals[i]];
    const along = one[0] * other[0] + one[1] * other[1];
    const sum = [one[0] + other[0], one[1] + other[1]];
    const long = Math.hypot(...sum) || 1;
    return { isBend: along > 0.9, way: sum.map((value) => value / long), reach: 1 / Math.max(Math.sqrt((1 + along) / 2), 0.4) };
  };
  const corners = points.map((_, i) => corner(i));
  const moved = (i, by) => points[i].map((value, j) => value - corners[i].way[j] * corners[i].reach * by);
  const profile = [];
  for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; profile.push([EDGE * (1 - Math.sin(a)), -DEEP + EDGE * (1 - Math.cos(a)), Math.sin(a), -Math.cos(a)]); }
  for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; profile.push([EDGE * (1 - Math.cos(a)), DEEP - EDGE * (1 - Math.sin(a)), Math.cos(a), Math.sin(a)]); }
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    const from = into.points.length / 3;
    for (const [inset, z, out, front] of profile) {
      for (const at of [i, next]) {
        const way = corners[at].isBend ? corners[at].way : normals[i];
        into.points.push(...moved(at, inset), z);
        into.facing.push(way[0] * out, way[1] * out, front);
      }
    }
    for (let k = 0; k < profile.length - 1; k++) { const a = from + k * 2; into.corners.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  return points.map((_, i) => moved(i, EDGE));
}

export function number(gl, svg) {
  const program = programOf(gl, NUMBER);
  if (!program) return null;
  const cup = svg.querySelector('.china');
  const digits = [...(cup ?? svg.querySelector('g')).querySelectorAll('path')];
  const { width, height } = svg.viewBox.baseVal;

  // Porcelain: its sides, and its faces as fans of triangles that are counted where they lie over each other, as an
  // outline can have holes
  const body = { points: [], facing: [], corners: [] };
  const fans = [];
  for (const digit of digits) {
    const shift = Number(/translate\((\d+)/.exec(digit.getAttribute('transform') ?? '')?.[1] ?? 0);
    const lines = outlines(digit.getAttribute('d')).map((points) => points.map(([x, y]) => [(x + shift - width / 2) * SIZE, (height / 2 - y) * SIZE]));
    const outward = Math.sign(area(lines.reduce((one, other) => (Math.abs(area(other)) > Math.abs(area(one)) ? other : one))));
    for (const line of lines) {
      const rim = build(line, outward, body);
      for (let i = 1; i < rim.length - 1; i++) fans.push(rim[0], rim[i], rim[i + 1]);
    }
  }
  const face = (z) => fans.flatMap(([x, y]) => [x, y, z]);
  const [halfWide, halfHigh] = [width * SIZE / 2 + 9, height * SIZE / 2 + 9];
  const sheet = (z) => [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].flatMap(([x, y]) => [x * halfWide, y * halfHigh, z]);
  const points = buffer(gl, new Float32Array(body.points));
  const facing = buffer(gl, new Float32Array(body.facing));
  const corners = buffer(gl, new Uint16Array(body.corners), gl.ELEMENT_ARRAY_BUFFER);
  const faces = [1, -1].map((side) => ({ side, fan: buffer(gl, new Float32Array(face(DEEP * side))), sheet: buffer(gl, new Float32Array(sheet(DEEP * side))) }));

  const button = svg.closest('.pour');
  const isFull = () => Boolean(cup) && button?.getAttribute('aria-pressed') === 'true';
  const [empty, full] = [-halfHigh - 12, halfHigh + 12];
  let was = isFull();
  let pour = null; // since when the coffee rises or falls, and from where
  let level = was ? full : empty;
  let colours = {};
  let night = false;

  function paint() {
    const style = getComputedStyle(svg);
    night = document.documentElement.classList.contains('dark');
    colours = { china: colour(getComputedStyle(cup ?? svg.querySelector('g')).fill) };
    for (const name of ['first', 'middle', 'last']) colours[name] = colour(style.getPropertyValue(`--${name}`));
  }

  // The part of the scale of colours that the day's own tile has. The drawing says where it begins and ends.
  const scale = svg.querySelector('linearGradient');
  const runs = ['y1', 'y2'].map((name) => (height / 2 - Number(scale?.getAttribute(name) ?? 0)) * SIZE);

  return {
    wide: Math.max(width, 6) * SIZE, high: height * SIZE, rest: [-0.36, 0.13], paint,
    draw({ now, turn, scale: size, lamp, isStill }) {
      const along = pour ? clamp((now - pour.from) / 1000 / SECONDS, 0, 1) : 1;
      const goal = was ? full : empty;
      level = pour && !isStill ? mix(pour.level, goal, along < 0.5 ? 2 * along * along : 1 - (2 - 2 * along) ** 2 / 2) : goal;
      const { places: to } = program;
      gl.useProgram(program.program);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.uniformMatrix3fv(to.turn, false, turn);
      gl.uniform2fv(to.scale, size);
      gl.uniform3fv(to.lamp, lamp);
      for (const [name, value] of Object.entries(colours)) gl.uniform3fv(to[name], value);
      gl.uniform2fv(to.run, runs[0] === runs[1] ? [0, 1] : runs);
      gl.uniform1f(to.level, level);
      gl.uniform1f(to.swing, pour ? Math.sin(Math.PI * along) : 0);
      gl.uniform1f(to.time, (now / 1000) % 1000);
      gl.uniform1f(to.night, night ? 1 : 0);
      feed(gl, to.point, points, 3);
      feed(gl, to.facing, facing, 3);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, corners);
      gl.drawElements(gl.TRIANGLES, body.corners.length, gl.UNSIGNED_SHORT, 0);

      gl.enable(gl.STENCIL_TEST);
      gl.disableVertexAttribArray(to.facing);
      for (const { side, fan, sheet: over } of faces) {
        gl.vertexAttrib3f(to.facing, 0, 0, side);
        // First which places are inside the outlines, an odd number of times,
        gl.colorMask(false, false, false, false);
        gl.depthMask(false);
        gl.depthFunc(gl.ALWAYS);
        gl.stencilFunc(gl.ALWAYS, 0, 1);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
        feed(gl, to.point, fan, 3);
        gl.drawArrays(gl.TRIANGLES, 0, fans.length);
        // then the colour there.
        gl.colorMask(true, true, true, true);
        gl.depthMask(true);
        gl.depthFunc(gl.LEQUAL);
        gl.stencilFunc(gl.EQUAL, 1, 1);
        gl.stencilOp(gl.ZERO, gl.ZERO, gl.ZERO);
        feed(gl, to.point, over, 3);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.clear(gl.STENCIL_BUFFER_BIT);
      }
      gl.disable(gl.STENCIL_TEST);
      if (along === 1) pour = null;
      return Boolean(pour);
    },
    changed() {
      if (isFull() === was) return false;
      was = !was;
      pour = { from: performance.now(), level };
      return true;
    },
  };
}
