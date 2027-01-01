// Small sums for the solid things, see solid.js. A point or a direction is [x, y, z]: to the right, up, and towards you.

export const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
export const mix = (from, to, part) => from + (to - from) * part;
export const between = (one, other, part) => one.map((value, i) => mix(value, other[i], part));
export const unit = ([x, y, z]) => {
  const long = Math.hypot(x, y, z) || 1;
  return [x / long, y / long, z / long];
};
/** Turns points around the axis that lies along [x, y] in the picture, by an angle. */
export const around = ([ax, ay], angle) => {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return ([x, y, z]) => {
    const along = (ax * x + ay * y) * (1 - cos);
    return [x * cos + ay * z * sin + ax * along, y * cos - ax * z * sin + ay * along, z * cos + (ax * y - ay * x) * sin];
  };
};

const ink = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
/** A colour of the style as numbers from 0 to 1. */
export function colour(text) {
  ink.clearRect(0, 0, 1, 1);
  ink.fillStyle = text.trim();
  ink.fillRect(0, 0, 1, 1);
  return [...ink.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => value / 255);
}
