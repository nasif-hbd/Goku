// What the graphics card is told about the solid things, see solid.js.

export const SOLID = [`
attribute vec3 point; attribute vec3 facing; attribute vec3 colour; attribute float light; attribute float part;
uniform mat3 turn; uniform vec2 scale; uniform vec3 swell; uniform vec3 middle; uniform vec3 wave;
varying vec3 way; varying vec3 paint; varying float shines; varying float side;
void main() {
  vec3 at = point;
  if (abs(part - swell.x) < .5) at = middle + (at - middle) * swell.y;
  vec3 seen = turn * at;
  float near = 1. - seen.z / 1150.;
  gl_Position = vec4(seen.xy * scale, -seen.z / 700. * near, near);
  way = turn * facing; paint = colour; side = seen.x / 150.;
  float far = length(point.xy - middle.xy);
  shines = light + wave.y * exp(-pow((far - wave.x) / 26., 2.));
}`, `
precision mediump float;
uniform vec3 lamp; uniform float night;
varying vec3 way; varying vec3 paint; varying float shines; varying float side;
void main() {
  vec3 n = normalize(way);
  if (n.z < 0.) n = -n; // a petal is seen from both sides
  float front = abs(n.z);
  float lit = max(dot(n, lamp), 0.);
  float gloss = pow(max(dot(n, normalize(lamp + vec3(0., 0., 1.))), 0.), 46.);
  float soft = pow(max(dot(n, normalize(lamp + vec3(0., 0., 1.))), 0.), 9.);
  float rim = pow(1. - front, 2.4);
  vec3 deep = mix(paint * paint, paint, .25); // in the shade a colour gets deeper, not greyer
  vec3 body = mix(deep * mix(.86, .52, night), paint * mix(1.1, 1.12, night), lit);
  vec3 glow = paint * 1.08 + .1;
  vec3 colour = mix(body, glow, clamp(shines, 0., 1.)) + paint * rim * mix(.25, .95, night) + vec3(1.) * (gloss * .62 + soft * .1) + max(shines - 1., 0.) * .5;
  gl_FragColor = vec4(colour, 1.);
}`];

export const SPRITE = [`
attribute vec3 point; attribute vec2 corner; attribute vec2 spot; attribute vec3 colour; attribute float size;
uniform mat3 turn; uniform vec2 scale;
varying vec2 at; varying vec2 from; varying vec3 paint; varying float shown;
void main() {
  vec3 seen = turn * point;
  float near = 1. - seen.z / 1150.;
  gl_Position = vec4((seen.xy + corner * size) * scale, -(seen.z + 2.) / 700. * near, near);
  at = spot; from = corner; paint = colour; shown = smoothstep(.15, .5, turn[2][2]);
}`, `
precision mediump float;
uniform sampler2D letters; uniform float isText; uniform float strength;
varying vec2 at; varying vec2 from; varying vec3 paint; varying float shown;
void main() {
  float there = isText > .5 ? texture2D(letters, at).a * shown : strength * pow(max(1. - length(from), 0.), 2.2);
  gl_FragColor = vec4(paint * there, isText > .5 ? there : 0.);
}`];

/** The big number of Coffee. `low` and `high` are where its colours begin and end, and the coffee stands up to `level`. */
export const NUMBER = [`
attribute vec3 point; attribute vec3 facing;
uniform mat3 turn; uniform vec2 scale;
varying vec3 way; varying vec3 spot;
void main() {
  vec3 seen = turn * point;
  float near = 1. - seen.z / 1150.;
  gl_Position = vec4(seen.xy * scale, -seen.z / 700. * near, near);
  way = turn * facing; spot = point;
}`, `
precision highp float;
uniform vec3 lamp; uniform vec3 china; uniform vec3 first; uniform vec3 middle; uniform vec3 last;
uniform vec2 run; uniform float level; uniform float swing; uniform float time; uniform float night;
varying vec3 way; varying vec3 spot;
void main() {
  vec3 n = normalize(way);
  if (n.z < 0.) n = -n;
  float part = clamp((spot.y - run.x) / (run.y - run.x), 0., 1.) * 2.;
  vec3 coffee = part < 1. ? mix(first, middle, part) : mix(middle, last, part - 1.);
  float top = level + swing * (sin(spot.x * .09 + spot.z * .05 + time * 6.) + .5 * sin(spot.x * .17 - time * 9.)) * 3.;
  float full = smoothstep(top + .7, top - .7, spot.y);
  float foam = full * smoothstep(top - 9., top, spot.y) * step(.01, swing);
  vec3 paint = mix(china, mix(coffee, vec3(1., .93, .82), foam * .6), full);
  float lit = max(dot(n, lamp), 0.);
  vec3 half_ = normalize(lamp + vec3(0., 0., 1.));
  float gloss = pow(max(dot(n, half_), 0.), 60.);
  float rim = pow(1. - n.z, 2.);
  gl_FragColor = vec4(paint * (mix(.58, .55, night) + .54 * lit) + vec3(gloss * .35 + rim * night * .16), 1.);
}`];

/** Makes a program of a pair of texts. `places` says where its values are given to it. */
export function programOf(gl, [vertex, fragment]) {
  const program = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  const places = {};
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_ATTRIBUTES); i++) { const { name } = gl.getActiveAttrib(program, i); places[name] = gl.getAttribLocation(program, name); }
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(program, i); places[name] = gl.getUniformLocation(program, name); }
  return { program, places };
}
