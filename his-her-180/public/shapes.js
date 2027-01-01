// The shapes of the days: the flower of the books, the flower of Dahlia, and the tiles of Coffee. Each is made from its
// drawing. A shape is points with the direction they face, the part they belong to, and a number from 0 to 1 for where
// they are in the run of its colours. A day is the part with its number, and what isn't a day is below zero.

import { around, clamp, mix, unit } from './measure.js';

export const STEM = -1;
export const PETAL = -2;
export const HEART = -3;
export const DARK = -4; // the underside

export class Shape {
  points = [];
  facing = [];
  parts = [];
  runs = [];
  corners = [];

  get size() { return this.parts.length; }

  add(point, facing, part, run = 0) {
    this.points.push(...point);
    this.facing.push(...facing);
    this.parts.push(part);
    this.runs.push(run);
  }

  /** A cloth of `across` by `along` points. `at` says for each [u, v] from 0 to 1 what to add. */
  cloth(across, along, at) {
    const from = this.size;
    for (let i = 0; i <= along; i++) for (let j = 0; j <= across; j++) this.add(...at(j / across, i / along));
    for (let i = 0; i < along; i++) {
      for (let j = 0; j < across; j++) {
        const corner = from + i * (across + 1) + j;
        const below = corner + across + 1;
        this.corners.push(corner, below, corner + 1, corner + 1, below, below + 1);
      }
    }
  }

  /** A ball, flat or not. One that is `square` is a block with round edges. */
  ball([x, y, z], r, part, { flat = 1, across = 10, along = 7, square = false, turn = (point) => point } = {}) {
    const bend = (value, power) => Math.sign(value) * Math.abs(value) ** power;
    const [form, face] = square ? [0.3, 1.7] : [1, 1];
    this.cloth(across, along, (u, v) => {
      const [a, b] = [u * 2 * Math.PI, v * Math.PI];
      const way = (power) => [bend(Math.sin(b), power) * bend(Math.cos(a), power), bend(Math.sin(b), power) * bend(Math.sin(a), power), bend(Math.cos(b), power)];
      const [out, facing] = [way(form), way(face)];
      return [turn([x + out[0] * r, y + out[1] * r, z + out[2] * r * flat]), turn(unit([facing[0], facing[1], facing[2] / flat]), true), part, v];
    });
  }

  ring([x, y, z], r, thick, part, turn = (point) => point) {
    this.cloth(22, 6, (u, v) => {
      const [a, b] = [u * 2 * Math.PI, v * 2 * Math.PI];
      const way = [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)];
      return [turn([x + Math.cos(a) * r + way[0] * thick, y + Math.sin(a) * r + way[1] * thick, z + way[2] * thick]), turn(way, true), part, 0];
    });
  }

  /** A cushion between two edges, both from its one end to the other. It's round at the rim and at most `thick` in the middle. */
  cushion(one, other, { thick, rim, part, run, turn = (point) => point }) {
    const edge = [];
    for (let i = 0; i <= 150; i++) edge.push(one(i / 150), other(i / 150));
    const nearest = (x, y) => edge.reduce((best, [ex, ey]) => {
      const far = Math.hypot(x - ex, y - ey);
      return far < best.far ? { far, ex, ey } : best;
    }, { far: Infinity });
    // More points near the rim, where it bends
    const dense = (part) => (1 - Math.cos(part * Math.PI)) / 2;
    const height = (x, y) => {
      const q = 1 - clamp(nearest(x, y).far / rim, 0, 1);
      return { q, high: Math.sqrt(1 - q * q) };
    };
    for (const side of [1, -1]) {
      this.cloth(14, 34, (u, v) => {
        const [a, b] = [one(v), other(v)];
        const [x, y] = [mix(a[0], b[0], dense(u)), mix(a[1], b[1], dense(u))];
        const { ex, ey, far } = nearest(x, y);
        const { q, high } = height(x, y);
        const middle = [mix(one(0.5)[0], other(0.5)[0], 0.5), mix(one(0.5)[1], other(0.5)[1], 0.5)];
        const out = far > 0.5 ? unit([ex - x, ey - y, 0]) : unit([x - middle[0], y - middle[1], 0]);
        const steep = q * thick / rim;
        return [turn([x, y, side * thick * high]), turn(unit([out[0] * steep, out[1] * steep, side * Math.max(high, 0.02)]), true), side > 0 || part === STEM ? part : DARK, run(x, y)];
      });
    }
    return (x, y) => thick * height(x, y).high;
  }
}

const numberOf = (element, name) => Number(element.getAttribute(name));

/** The flower of the books: four petals, a stem and two leaves, and a bead for each day. */
function books(svg, shape) {
  const [HX, HY, MIDDLE] = [143.5, 143.9, 261]; // its heart, and the middle of the drawing, as in src/flower.js
  const up = HY - MIDDLE;
  const place = (x, y) => [x - HX, MIDDLE - y];
  const surfaces = [];
  const centre = place(HX, HY);

  const far = (x, y) => clamp(Math.hypot(x - centre[0], y - centre[1]) / 165, 0, 1);
  const arc = ([x, y], r, side) => (t) => [x + side * r * Math.sin(t * Math.PI), y + r * Math.cos(t * Math.PI)];
  for (const [x, y] of [[73, 214.4], [73, 73.4], [214, 73.4], [214, 214.4]]) {
    const middle = place(x, y);
    const [ax, ay] = unit([middle[0] - centre[0], middle[1] - centre[1], 0]);
    // Each petal rises a little from the heart, like a bowl.
    const rise = around([-ay, ax], -0.2);
    const turn = (point, isWay) => {
      if (isWay) return rise(point);
      const [tx, ty, tz] = rise([point[0] - centre[0], point[1] - centre[1], point[2]]);
      return [tx + centre[0], ty + centre[1], tz];
    };
    const high = shape.cushion(arc(middle, 70.5, -1), arc(middle, 70.5, 1), {
      thick: 25, rim: 70, part: PETAL, turn, run: far,
    });
    surfaces.push({ part: PETAL, run: far, has: (px, py) => Math.hypot(px - middle[0], py - middle[1]) < 72, high, turn });
  }

  const curve = (points) => {
    const [a, b, c, d] = points.map(([x, y]) => place(x, y));
    return (t) => {
      const s = 1 - t;
      return [0, 1].map((i) => s * s * s * a[i] + 3 * s * s * t * b[i] + 3 * s * t * t * c[i] + t * t * t * d[i]);
    };
  };
  const foot = (x, y) => clamp((place(0, 279)[1] - y) / 231, 0, 1);
  for (const side of [1, -1]) {
    const leaf = [[115.7, 483.1], [118, 415.1], [62.4, 383.1], [4.7, 419]].map(([x, y]) => [side > 0 ? x : 286.9 - x, y]);
    const under = [[115.7, 483.1], [58, 519.1], [2.4, 487], [4.7, 419]].map(([x, y]) => [side > 0 ? x : 286.9 - x, y]);
    const axis = place(side > 0 ? 115.7 : 171.2, 483.1);
    const bend = around([0, 1], side * 0.34);
    const turn = (point, isWay) => {
      if (isWay) return bend(point);
      const [x, y, z] = bend([point[0] - axis[0], point[1] - axis[1], point[2]]);
      return [x + axis[0], y + axis[1], z];
    };
    const high = shape.cushion(curve(leaf), curve(under), { thick: 11, rim: 24, part: STEM, run: foot, turn });
    surfaces.push({ part: STEM, run: foot, has: (x) => (side > 0 ? x < place(114, 0)[0] : x > place(173, 0)[0]), high, turn, below: true });
  }
  const [left, right] = [place(113, 0)[0], place(173.9, 0)[0]];
  const [top, half] = [place(0, 278.9)[1], (right - left) / 2];
  // The stem is as wide as in the drawing where its days are. Above them it gets narrow and goes up to the heart, behind
  // the petals.
  const [low, neck] = [place(0, 532)[1], centre[1] - 14];
  const side = (way) => (t) => {
    const end = Math.sin(clamp((1 - t) / 0.24, 0, 1) * Math.PI / 2);
    const y = t < 0.76 ? mix(neck, low + half, t / 0.76) : low + half * (1 - Math.cos(clamp((1 - t) / 0.24, 0, 1) * Math.PI / 2));
    const grown = clamp((neck - y) / (neck - top + 22), 0, 1);
    return [way * half * mix(0.28, 1, grown * grown * (3 - 2 * grown)) * (t < 0.76 ? 1 : end), y];
  };
  const back = (y) => -15 * clamp((y - top + 14) / 50, 0, 1);
  const stem = shape.cushion(side(-1), side(1), { thick: 20, rim: 30, part: STEM, run: foot, turn: ([x, y, z], isWay) => [x, y, isWay ? z : z + back(y)] });
  surfaces.push({ part: STEM, run: foot, has: () => true, high: stem, turn: (point) => point });

  shape.ball([centre[0], centre[1], 9], 21.7, HEART, { flat: 0.72, across: 24, along: 12 });

  const beads = [...svg.querySelectorAll('.dot')].map((element) => {
    const circle = element.querySelector('circle') ?? element;
    const [x, y] = place(numberOf(circle, 'cx'), numberOf(circle, 'cy'));
    const r = numberOf(circle, 'r');
    const isBelow = y < top;
    const { high, turn, part, run } = surfaces.find((surface) => Boolean(surface.below) === (isBelow && Math.abs(x) > half + 1) && surface.has(x, y)) ?? surfaces.at(-1);
    return { element, at: [x, y, high(x, y) - 0.5], r: r * 0.96, turn, under: [part, run(x, y)] };
  });
  beads.forEach(({ at, r, turn }, i) => shape.ball(at, r, i, { flat: 0.62, turn }));
  return {
    wide: 287, high: 522, heart: centre, up,
    days: beads.map(({ element, at, r, turn, under }) => ({ element, r, under, at: turn([at[0], at[1], at[2] + r * 0.66]), ring: (part, thick) => shape.ring([at[0], at[1], at[2] + 1], r + thick, thick, part, turn) })),
  };
}

/** The flower of Dahlia: a petal for each day, the inner ones more upright than the outer ones. */
function dahlia(svg, shape) {
  const petals = [...svg.querySelectorAll('.petal')].map((element) => ({
    element, row: Number(element.getAttribute('href').replace('#petal-', '')), turn: Number(/[\d.]+/.exec(element.getAttribute('transform'))[0]),
  })).sort((one, other) => one.row - other.row || one.turn - other.turn);
  const counts = petals.reduce((all, { row }) => ({ ...all, [row]: (all[row] ?? 0) + 1 }), {});
  const last = Math.max(...petals.map(({ row }) => row));
  const links = [...svg.querySelectorAll('a')];

  shape.ball([0, 0, 44], 10.5, HEART, { flat: 0.8, across: 20, along: 12 });
  const days = petals.map(({ element, row, turn }, i) => {
    const part = row / last;
    const tip = 26 + part * 74;
    const foot = Math.max(tip - 27, 3);
    const wide = (foot + (tip - foot) * 0.66) * Math.tan(Math.PI / counts[row]) * 1.16;
    const angle = turn * Math.PI / 180;
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const lift = mix(46, 2, part ** 0.85);
    /** `v` is from the foot to the tip, `u` from one side to the other. */
    const at = (u, v) => {
      const s = u * 2 - 1;
      const breadth = v < 0.62 ? mix(0.42, 1, Math.sin(v / 0.62 * Math.PI / 2)) : Math.max(1 - ((v - 0.62) / 0.38) ** 2.2, 0) ** 0.62;
      const [x, out] = [s * breadth * wide, mix(foot, tip, v)];
      const z = lift - 16 + 17 * v ** 0.8 - mix(1, 13, part) * v ** 3 + s * s * mix(7, 4.5, part) * breadth + s * 1.7;
      return [x * cos + out * sin, out * cos - x * sin, z];
    };
    const step = 0.02;
    const way = (u, v) => {
      const [a, b, c, d] = [at(Math.min(u + step, 1), v), at(Math.max(u - step, 0), v), at(u, Math.min(v + step, 0.97)), at(u, Math.max(v - step, 0))];
      const [p, q] = [a.map((value, j) => value - b[j]), c.map((value, j) => value - d[j])];
      return unit([p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]);
    };
    // More points near the tip, where it bends
    shape.cloth(6, 12, (u, v) => {
      const along = 1 - (1 - v) ** 1.7;
      return [at(u, along), way(u, Math.min(along, 0.94)), i, along];
    });
    const middle = at(0.5, 0.78);
    return { element: links[i] ?? element, petal: element, r: Math.min(wide * 0.8, 6.4), at: [middle[0], middle[1], middle[2] + 1.6],
      ring: (name, thick) => shape.ring([middle[0], middle[1], middle[2] + 3.4], 4, thick * 0.36, name) };
  });
  return { wide: 202, high: 202, heart: [0, 0], days, isLeafy: true };
}

/** The 180 tiles of Coffee: blocks are his, and round ones hers. A day that is coloured in stands higher. */
function tiles(svg, shape) {
  const SIDE = 18;
  const place = (x, y) => [(x - 8) * SIDE, (8 - y) * SIDE];
  const centre = (element) => (element.tagName === 'circle' ? [numberOf(element, 'cx'), numberOf(element, 'cy')]
    : [numberOf(element, 'x') + numberOf(element, 'width') / 2, numberOf(element, 'y') + numberOf(element, 'height') / 2]);
  const now = svg.querySelector('.ring');
  const days = [...svg.querySelectorAll('.tile')].map((element, i) => {
    const square = element.tagName !== 'circle';
    const [x, y] = place(...centre(element));
    const high = element.classList.contains('on') ? 1.1 : 0.42;
    shape.ball([x, y, 0], SIDE * (square ? 0.45 : 0.465), i, { flat: high, square, across: square ? 20 : 18, along: square ? 10 : 8 });
    const isNow = now && Math.hypot(...centre(now).map((value, j) => value - centre(element)[j])) < 0.1;
    return { element: element.closest('a') ?? element, petal: element, r: SIDE * 0.5, at: [x, y, SIDE * 0.5 * high], isNow, row: 1 - (y / SIDE + 8) / 16,
      // A photo day has a small hole, and today a ring.
      ring: (part, thick, name) => (name === 'photo' ? shape.ball([x, y, SIDE * 0.465 * high], SIDE * 0.15, part, { flat: 0.3 }) : shape.ring([x, y, SIDE * 0.5 * high], SIDE * 0.56, 1.7, part)) };
  });
  return { wide: 290, high: 290, heart: null, days, isTiles: true };
}

/** The shape of a drawing, and the days in it. */
export function shapeOf(svg) {
  const shape = new Shape();
  const make = svg.querySelector('.petal') ? dahlia : svg.querySelector('.tile') ? tiles : books;
  return { shape, ...make(svg, shape) };
}
