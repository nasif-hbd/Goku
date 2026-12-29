// Reads a zip as other programs do: from its end, where the list of its files is.

import assert from 'node:assert/strict';
import { crc32, inflateRawSync } from 'node:zlib';

/** { files, comments }: what is in it, and what its maker has written about each file, by their names. */
export function unzip(zip) {
  const end = zip.lastIndexOf('PK\x05\x06', undefined, 'latin1');
  assert.ok(end >= 0, 'it is a zip');
  const [count, size, start, length] = [zip.readUInt16LE(end + 10), zip.readUInt32LE(end + 12), zip.readUInt32LE(end + 16), zip.readUInt16LE(end + 20)];
  assert.equal(start + size, end, 'the list ends where the end begins');
  // Some programs only look at the last few bytes to find the end, so there's no comment about the whole zip.
  assert.deepEqual([end + 22, length], [zip.length, 0], 'nothing comes after the end');
  const files = {};
  const comments = {};
  let at = start;
  for (let i = 0; i < count; i++) {
    assert.equal(zip.toString('latin1', at, at + 4), 'PK\x01\x02');
    const [method, crc, packed, whole] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 16), zip.readUInt32LE(at + 20), zip.readUInt32LE(at + 24)];
    const [nameLength, extra, more, from] = [zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32), zip.readUInt32LE(at + 42)];
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    assert.equal(zip.toString('latin1', from, from + 4), 'PK\x03\x04');
    assert.deepEqual(zip.subarray(from + 6, from + 30), zip.subarray(at + 8, at + 32), `both places say the same about ${name}`);
    assert.equal(zip.toString('utf8', from + 30, from + 30 + nameLength), name);
    const data = from + 30 + nameLength + zip.readUInt16LE(from + 28);
    const bytes = zip.subarray(data, data + packed);
    files[name] = method === 8 ? inflateRawSync(bytes) : bytes;
    assert.deepEqual([files[name].length, crc32(files[name])], [whole, crc], name);
    at += 46 + nameLength + extra;
    if (more) comments[name] = zip.toString('utf8', at, at + more);
    at += more;
  }
  assert.equal(at, end, 'the list has all of them');
  return { files, comments };
}
