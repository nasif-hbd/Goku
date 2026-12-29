// Makes a zip and reads it again. Node can pack data but not put it into a zip, and this is all that it takes.

import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

const PACKED = 8;
const VERSION = 20; // of the format; what can unpack 2.0 can unpack this

/** The time as zips have it: no time zone, and in steps of two seconds. */
function clock(date) {
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  return { day, time };
}

/** Numbers of 2 or 4 bytes, one after the other: [[2, 20], [4, 1234]]. */
function numbers(list) {
  const bytes = Buffer.alloc(list.reduce((sum, [size]) => sum + size, 0));
  let at = 0;
  for (const [size, value] of list) at = bytes.writeUIntLE(value, at, size);
  return bytes;
}

/**
 * `files` is { name: text or bytes }, and `comments` can say something about them: { name: text }. That stands in the
 * list of files near the end of the zip, and whoever unpacks it gets the files without it.
 */
export function zip(files, comments = {}, { now = new Date() } = {}) {
  const wrong = Object.entries(comments).find(([name, text]) => !Object.hasOwn(files, name) || !/^[\n\x20-\x7e]{0,65535}$/.test(text));
  if (wrong) throw new Error(`The comment about ${wrong[0]} has to be about a file in the zip, in plain letters, 65,535 at most.`);
  const { day, time } = clock(now);
  const parts = [];
  const list = [];
  let start = 0;
  const add = (...bytes) => {
    parts.push(...bytes);
    for (const { length } of bytes) start += length;
  };
  for (const [name, data] of Object.entries(files)) {
    const whole = Buffer.from(data);
    const packed = deflateRawSync(whole, { level: 9 });
    const about = numbers([[2, VERSION], [2, 0x800], [2, PACKED], [2, time], [2, day], // 0x800: names are in UTF-8
      [4, crc32(whole)], [4, packed.length], [4, whole.length], [2, Buffer.byteLength(name)], [2, 0]]);
    const comment = comments[name] ?? '';
    list.push(Buffer.from('PK\x01\x02'), numbers([[2, VERSION]]), about,
      numbers([[2, comment.length], [2, 0], [2, 0], [4, 0], [4, start]]), Buffer.from(name), Buffer.from(comment));
    add(Buffer.from('PK\x03\x04'), about, Buffer.from(name), packed);
  }
  const listed = Buffer.concat(list);
  const count = Object.keys(files).length;
  return Buffer.concat([...parts, listed, Buffer.from('PK\x05\x06'),
    numbers([[2, 0], [2, 0], [2, count], [2, count], [4, listed.length], [4, start], [2, 0]])]);
}

/** { files, comments } of a zip that was made here. Anything else throws. */
export function unzip(bytes) {
  const end = bytes.length - 22;
  if (end < 0 || bytes.toString('latin1', end, end + 4) !== 'PK\x05\x06') throw new Error('This isn’t such a zip.');
  const files = {};
  const comments = {};
  for (let at = bytes.readUInt32LE(end + 16); at < end;) {
    const [name, extra, comment] = [28, 30, 32].map((field) => bytes.readUInt16LE(at + field));
    const from = bytes.readUInt32LE(at + 42);
    const data = from + 30 + bytes.readUInt16LE(from + 26) + bytes.readUInt16LE(from + 28);
    const called = bytes.toString('utf8', at + 46, at + 46 + name);
    files[called] = inflateRawSync(bytes.subarray(data, data + bytes.readUInt32LE(at + 20)));
    if (crc32(files[called]) !== bytes.readUInt32LE(at + 16)) throw new Error(`${called} is damaged in this zip.`);
    at += 46 + name + extra + comment;
    if (comment) comments[called] = bytes.toString('utf8', at - comment, at);
  }
  return { files, comments };
}
