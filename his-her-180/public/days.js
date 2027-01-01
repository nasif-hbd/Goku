// The 180 days as a solid thing, from the drawing of a flower or of Coffee's tiles. A day that is coloured in glows,
// most of all in the dark. When one has just been coloured in, it jumps and a wave of light goes out from it.

import { buffer, feed } from './hold.js';
import { programOf, SOLID, SPRITE } from './light.js';
import { between, colour, mix } from './measure.js';
import { DARK, HEART, PETAL, shapeOf, STEM } from './shapes.js';

const NAMES = ['petal', 'petal-edge', 'stem', 'stem-foot', 'heart', 'lit', 'lit-2', 'lit-3', 'text', 'on-lit', 'empty', 'first', 'middle', 'last', 'blank', 'later', 'ink', 'ground'];

/** All the numbers on one picture, as wide as 16 of them. */
function lettersOf(family) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 });
  const pen = canvas.getContext('2d');
  Object.assign(pen, { font: `700 30px ${family}`, textAlign: 'center', textBaseline: 'middle', fillStyle: '#fff' });
  for (let i = 0; i < 180; i++) pen.fillText(String(i + 1), (i % 16) * 64 + 32, Math.floor(i / 16) * 64 + 33);
  return canvas;
}

export function days(gl, svg) {
  const [thing, sprite] = [programOf(gl, SOLID), programOf(gl, SPRITE)];
  if (!thing || !sprite) return null;

  const all = shapeOf(svg);
  const { shape, days: each, isLeafy, isTiles } = all;
  const isOpen = each.some(({ element }) => element.tagName.toLowerCase() === 'a');
  const has = (day, name) => (day.petal ?? day.element).classList.contains(name);

  // Rings: for photo days, and a thicker one for today or for the day whose page it is. They are parts after the days.
  const rings = [];
  const here = each.filter((day) => has(day, 'here'));
  for (const day of each) {
    const name = day.isNow || has(day, 'now') || (here.length === 1 && here[0] === day) ? 'now' : has(day, 'photo') ? 'photo' : null;
    if (!name) continue;
    day.ring(each.length + rings.length, name === 'now' ? 2.5 : 1.5, name);
    rings.push(name);
  }

  const points = buffer(gl, new Float32Array(shape.points));
  const facing = buffer(gl, new Float32Array(shape.facing));
  const parts = buffer(gl, new Float32Array(shape.parts));
  const corners = buffer(gl, new Uint16Array(shape.corners), gl.ELEMENT_ARRAY_BUFFER);
  const [paints, sprites] = [gl.createBuffer(), gl.createBuffer()];
  const text = isOpen && svg.querySelector('a text') ? gl.createTexture() : null;

  let night = false;
  let counts = { glows: 0, numbers: 0 };
  let was = each.map((day) => has(day, 'on'));
  let pulse = null; // the day that has just been coloured in, and since when
  let focus = -1;

  function paint() {
    const style = getComputedStyle(svg);
    night = document.documentElement.classList.contains('dark') || (isTiles && Boolean(svg.closest('.both .her')));
    const of = Object.fromEntries(NAMES.map((name) => [name, colour(style.getPropertyValue(`--${name}`) || '#000')]));
    const shades = [of.lit, of['lit-2'], of.lit, of['lit-3'], of['lit-2']];
    const coffee = (row) => (row > 0.5 ? between(of.middle, of.first, row * 2 - 1) : between(of.last, of.middle, row * 2));
    const open = each.map((day, i) => (has(day, 'on') ? (isTiles ? coffee(1 - day.row) : shades[i % shades.length]) : null));
    /** The flower under a day, or the flower itself. */
    const ground = (part, run) => (part === STEM ? between(of.stem, of['stem-foot'], run) : between(of.petal, of['petal-edge'], run));

    /** The colour of a part and how much it shines by itself. */
    function look(part, run) {
      if (part === STEM || part === PETAL) return [ground(part, run), 0];
      if (part === DARK) return [of['petal-edge'].map((value) => value * 0.72), 0];
      if (part === HEART) return [of.heart, night ? 0.5 : 0.1];
      if (part >= each.length) return rings[part - each.length] === 'photo' ? (isTiles ? [of.ground, 0.2] : [of.lit, night ? 0.9 : 0.2]) : [isTiles ? of.ink : of.text, 0.3];
      const on = open[part];
      if (isTiles) return on ? [on, night ? 0.3 : 0.06] : [has(each[part], 'later') ? of.later : of.blank, 0];
      // Petals are darker where they come out from under each other.
      if (isLeafy && on) return [between(on.map((value) => value * (night ? 0.5 : 0.8)), on, Math.min(run * 1.25, 1)), run * (night ? 0.62 : 0.16)];
      if (isLeafy) return [between(of['petal-edge'], of.petal, run).map((value) => value * mix(night ? 0.62 : 0.84, 1, run)), 0];
      return on ? [on, night ? 0.85 : 0.12] : [between(ground(...each[part].under), of.empty, night ? 0.5 : 0.62), 0];
    }
    const data = new Float32Array(shape.size * 4);
    for (let i = 0; i < shape.size; i++) {
      const [paints, light] = look(shape.parts[i], shape.runs[i]);
      data.set(paints, i * 4);
      data[i * 4 + 3] = light;
    }
    buffer(gl, data, gl.ARRAY_BUFFER, paints);

    // The light around the days that are coloured in, and the numbers on them
    const quads = [];
    const quad = ([x, y, z], size, paints, [left, top, right, bottom] = [0, 0, 0, 0]) => {
      const corner = (cx, cy) => [x, y, z, cx, cy, cx < 0 ? left : right, cy > 0 ? top : bottom, ...paints, size];
      quads.push(...corner(-1, 1), ...corner(-1, -1), ...corner(1, 1), ...corner(1, 1), ...corner(-1, -1), ...corner(1, -1));
    };
    const shining = night ? each.filter((day, i) => open[i]) : [];
    for (const day of shining) quad(day.at, day.r * (isTiles ? 2 : 3.2), isTiles ? of.last.map((value) => value * 0.6) : of.lit);
    if (night && all.heart) quad([...all.heart, 24], 58, of.heart);
    const glows = quads.length / 66;
    if (text) {
      each.forEach((day, i) => {
        const [column, row] = [i % 16, Math.floor(i / 16)];
        quad([day.at[0], day.at[1], day.at[2] + 1], day.r * (isLeafy ? 1.35 : 1.3), open[i] ? of['on-lit'] : night && !isLeafy ? [1, 1, 1] : of.text, [column / 16, row / 16, (column + 1) / 16, (row + 1) / 16]);
      });
    }
    counts = { glows, numbers: quads.length / 66 - glows };
    buffer(gl, new Float32Array(quads), gl.ARRAY_BUFFER, sprites);
  }

  /** Writes the numbers, and once more when the letters of the page have come. */
  function write() {
    if (!text) return;
    gl.bindTexture(gl.TEXTURE_2D, text);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, lettersOf(getComputedStyle(document.body).fontFamily));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  write();

  function draw({ now, turn, scale, lamp }) {
    const since = pulse ? (now - pulse.from) / 1000 : 0;
    const swells = pulse ? pulse.i : focus;
    const { program, places: to } = thing;
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(program);
    gl.uniformMatrix3fv(to.turn, false, turn);
    gl.uniform2fv(to.scale, scale);
    gl.uniform3fv(to.lamp, lamp);
    gl.uniform1f(to.night, night ? 1 : 0);
    gl.uniform3fv(to.swell, [each[swells] ? swells : -99, pulse ? 1 + Math.sin(Math.min(since * 7, Math.PI)) * 0.75 : 1.55, 0]);
    gl.uniform3fv(to.middle, each[swells]?.at ?? [0, 0, 0]);
    gl.uniform3fv(to.wave, pulse ? [since * 260, Math.max(1.1 - since * 0.75, 0), 0] : [0, 0, 0]);
    feed(gl, to.point, points, 3);
    feed(gl, to.facing, facing, 3);
    feed(gl, to.part, parts, 1);
    feed(gl, to.colour, paints, 3, 4);
    feed(gl, to.light, paints, 1, 4, 3);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, corners);
    gl.drawElements(gl.TRIANGLES, shape.corners.length, gl.UNSIGNED_SHORT, 0);

    if (counts.glows + counts.numbers) {
      const { places: on } = sprite;
      gl.useProgram(sprite.program);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      gl.uniformMatrix3fv(on.turn, false, turn);
      gl.uniform2fv(on.scale, scale);
      gl.uniform1f(on.strength, 0.42);
      for (const [name, size, offset] of [['point', 3, 0], ['corner', 2, 3], ['spot', 2, 5], ['colour', 3, 7], ['size', 1, 10]]) feed(gl, on[name], sprites, size, 11, offset);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniform1f(on.isText, 0);
      gl.drawArrays(gl.TRIANGLES, 0, counts.glows * 6);
      if (counts.numbers) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1f(on.isText, 1);
        gl.bindTexture(gl.TEXTURE_2D, text);
        gl.drawArrays(gl.TRIANGLES, counts.glows * 6, counts.numbers * 6);
      }
      gl.depthMask(true);
    }
    if (pulse && since > 1.6) pulse = null;
    return Boolean(pulse);
  }

  return {
    wide: all.wide, high: all.high, rest: isOpen ? [-0.14, 0.06] : [-0.26, 0.09], paint, write, draw,
    at(x, y, { seen, scale, yaw, width, height }) {
      if (!isOpen || Math.cos(yaw) < 0.25) return null;
      const size = scale[0] / 2 * width;
      let best = null;
      for (const day of each) {
        const [sx, sy, near] = seen(day.at);
        const far = Math.hypot((sx + 1) / 2 * width - x, (1 - sy) / 2 * height - y);
        const score = far - near * 0.05; // of two that are as far away the nearer one
        if (far < Math.max(day.r * 1.35 * size, 11) && (!best || score < best.score)) best = { day, score };
      }
      return best?.day.element;
    },
    changed() {
      const is = each.map((day) => has(day, 'on'));
      if (is.every((on, i) => on === was[i])) return false;
      const i = is.findIndex((on, j) => on && !was[j]);
      was = is;
      paint();
      if (i >= 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) pulse = { i, from: performance.now() };
      return true;
    },
    reached(element) { focus = each.findIndex((day) => day.element === element); },
  };
}
