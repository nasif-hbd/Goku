// A solid thing in the place of its drawing, which can be held and turned. What it looks like comes from days.js or
// number.js. It always swings back to where it looks at the mouse or, on a phone, to how it stands on the screen.
// It's drawn only while something moves and it can be seen.

import { clamp, mix, unit } from './measure.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;
const ROOM = 1.28; // the canvas is as much larger than the drawing, see .solid canvas in the styles
const TAP = 7; // a finger that moved less than this tapped

/**
 * `make(gl, svg)` gives the thing, or null if it can't be made:
 *   wide, high     how large it is, in its own measure
 *   rest           how it's turned when nobody does anything: to the side, and up
 *   paint()        takes the colours from the style again
 *   draw(view)     draws it, and returns true for as long as something in it moves
 *   at(x, y, view) the element of the drawing under a finger that a tap opens, or nothing
 *   changed()      the drawing isn't what it was; returns whether there is something to show
 *   reached(el)    the keyboard has reached a part of the drawing, or nothing
 */
export function hold(place, make) {
  const svg = place.querySelector('svg');
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, stencil: true, premultipliedAlpha: true, powerPreference: 'low-power' });
  const thing = gl && make(gl, svg);
  if (!thing) return;

  const isStill = calm.matches;
  const [side, up] = thing.rest;
  const held = { yaw: isStill ? side : side - 1.1, pitch: isStill ? up : up + 0.25, spin: 0, tip: 0, by: null, wantsYaw: side, wantsPitch: up };
  let isSeen = false;
  let waits = false;
  let before = 0;
  let far = 0; // how far the finger has moved that held it last

  /** From where it's looked at, for the one that draws it. */
  function view(now = performance.now()) {
    const [cy, sy, cp, sp] = [Math.cos(held.yaw), Math.sin(held.yaw), Math.cos(held.pitch), Math.sin(held.pitch)];
    const turn = [cy, sy * sp, -sy * cp, 0, cp, sp, sy, -cy * sp, cy * cp]; // column by column
    const size = Math.min(canvas.width / thing.wide, canvas.height / thing.high) / ROOM; // pixels for one of its measures
    const scale = [2 * size / canvas.width, 2 * size / canvas.height];
    /** Where a point is on the canvas, from -1 to 1, and how near it is. */
    const seen = (point) => {
      const [x, y, z] = [0, 1, 2].map((i) => turn[i] * point[0] + turn[i + 3] * point[1] + turn[i + 6] * point[2]);
      return [x * scale[0] / (1 - z / 1150), y * scale[1] / (1 - z / 1150), z];
    };
    return { now, turn, scale, seen, yaw: held.yaw, lamp: unit([-0.42 - held.yaw * 0.5, 0.62, 0.78]), isStill };
  }

  /** Draws it again, and goes on for as long as something moves. */
  function tick(now) {
    waits = false;
    if (!isSeen) return;
    const step = clamp((now - (before || now)) / 1000, 0, 0.04);
    before = now;
    let rests = true;
    if (!held.by && !isStill) {
      const home = held.wantsYaw + Math.round((held.yaw - held.wantsYaw) / (2 * Math.PI)) * 2 * Math.PI; // the short way round
      held.spin += ((home - held.yaw) * 26 - held.spin * 5.2) * step;
      held.tip += ((held.wantsPitch - held.pitch) * 26 - held.tip * 6) * step;
      held.yaw += held.spin * step;
      held.pitch += held.tip * step;
      rests = Math.abs(held.spin) + Math.abs(held.tip) < 0.004 && Math.abs(held.yaw - home) + Math.abs(held.pitch - held.wantsPitch) < 0.004;
      if (rests) Object.assign(held, { yaw: home, pitch: held.wantsPitch, spin: 0, tip: 0 }); // nobody sees the rest of the way
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    const moves = thing.draw(view(now));
    place.classList.add('is-solid'); // the drawing stays until there is something in its place
    if (moves || !rests) again();
    else before = 0;
  }
  function again() {
    if (waits || !isSeen) return;
    waits = true;
    requestAnimationFrame(tick);
  }

  function fit() {
    const dense = Math.min(devicePixelRatio || 1, 2);
    const [width, height] = [canvas.clientWidth, canvas.clientHeight].map((value) => Math.max(Math.round(value * dense), 1));
    if (canvas.width === width && canvas.height === height) return again();
    [canvas.width, canvas.height] = [width, height]; // which empties it
    tick(performance.now());
  }

  function under({ clientX, clientY }) {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    return thing.at?.(clientX - left, clientY - top, { ...view(), width, height });
  }

  // The fingers are for the place of the drawing: the canvas is larger, and would lie over what is beside it.
  const all = new AbortController(); // ends all of it
  const listen = (what, then) => place.addEventListener(what, then, { signal: all.signal });
  listen('pointerdown', (event) => {
    if (event.button > 0) return;
    held.by = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp };
    [held.spin, held.tip, far] = [0, 0, 0];
    place.classList.add('held');
  });
  listen('pointermove', (event) => {
    if (!held.by) {
      if (event.pointerType === 'mouse') place.classList.toggle('on-day', Boolean(under(event)));
      return;
    }
    if (event.pointerId !== held.by.id) return;
    const [dx, dy] = [event.clientX - held.by.x, event.clientY - held.by.y];
    const time = Math.max((event.timeStamp - held.by.at) / 1000, 0.008);
    const turn = 3.4 / canvas.clientWidth;
    far += Math.hypot(dx, dy);
    if (far >= TAP) place.setPointerCapture?.(event.pointerId); // it's held, also beside it
    Object.assign(held.by, { x: event.clientX, y: event.clientY, at: event.timeStamp });
    if (isStill) return;
    held.yaw += dx * turn;
    held.pitch = clamp(held.pitch + (event.pointerType === 'mouse' ? dy * turn * 0.7 : 0), -0.9, 0.9);
    held.spin = mix(held.spin, dx * turn / time, 0.5);
    again();
  });
  for (const end of ['pointerup', 'pointercancel', 'pointerleave']) {
    listen(end, (event) => {
      if (event.pointerId !== held.by?.id || (end === 'pointerleave' && place.hasPointerCapture?.(event.pointerId))) return;
      held.by = null;
      held.spin = clamp(held.spin, -9, 9);
      place.classList.remove('held');
      again();
    });
  }
  // A tap opens what is under it. Whoever has turned the flower didn't mean to tap, also where all of it is a button.
  listen('click', (event) => {
    if (svg.contains(event.target)) return; // opened by the keyboard, or just here
    if (far >= TAP) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    under(event)?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey }));
  });

  if (!isStill) {
    document.addEventListener('pointermove', ({ pointerType, clientX, clientY }) => {
      if (pointerType !== 'mouse' || !isSeen) return;
      const { left, top, width, height } = canvas.getBoundingClientRect();
      held.wantsYaw = side + clamp((clientX - left - width / 2) / innerWidth, -1, 1) * 0.75;
      held.wantsPitch = up + clamp((clientY - top - height / 2) / innerHeight, -1, 1) * 0.4;
      again();
    }, { passive: true });
    addEventListener('scroll', () => {
      if (!isSeen || matchMedia('(hover: hover)').matches) return;
      const { top, height } = canvas.getBoundingClientRect();
      const along = clamp((top + height / 2) / innerHeight - 0.5, -0.6, 0.6);
      [held.wantsYaw, held.wantsPitch] = [side + along * 0.9, up + along * -0.5];
      again();
    }, { passive: true });
  }

  // The drawing says what there is to show, and the page whether it's light or dark.
  const about = place.closest('button') ?? svg;
  new MutationObserver(() => { if (thing.changed()) again(); }).observe(about, { subtree: true, attributes: true, attributeFilter: ['class', 'aria-pressed'] });
  new MutationObserver(() => { thing.paint(); again(); }).observe(root, { attributes: true, attributeFilter: ['class'] });
  // Not on the drawing itself: Chromium makes one that listens for this a stop of the Tab key.
  place.addEventListener('focusin', ({ target }) => { thing.reached?.(target); again(); });
  place.addEventListener('focusout', () => { thing.reached?.(null); again(); });
  document.fonts?.ready.then(() => { thing.write?.(); again(); });

  canvas.addEventListener('webglcontextlost', () => {
    all.abort();
    canvas.remove();
    place.classList.remove('is-solid', 'held', 'on-day');
  });

  thing.paint();
  place.append(canvas);
  new ResizeObserver(fit).observe(place);
  new IntersectionObserver((all) => {
    isSeen = all[all.length - 1].isIntersecting; // the newest of what has happened since the last time
    before = 0;
    again();
  }, { rootMargin: '80px' }).observe(place);
}

/** Gives numbers to the graphics card. */
export function buffer(gl, data, kind = gl.ARRAY_BUFFER, made = gl.createBuffer()) {
  gl.bindBuffer(kind, made);
  gl.bufferData(kind, data, gl.STATIC_DRAW);
  return made;
}

/** Says which numbers of a buffer are for which value of a program: `size` of them, from `offset`, every `stride`. */
export function feed(gl, where, from, size, stride = 0, offset = 0) {
  if (where === undefined) return;
  gl.bindBuffer(gl.ARRAY_BUFFER, from);
  gl.enableVertexAttribArray(where);
  gl.vertexAttribPointer(where, size, gl.FLOAT, false, stride * 4, offset * 4);
}
