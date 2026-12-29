import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { zip } from '../scripts/zip.mjs';
import { unzip } from './unzip.js';

test('a zip has the files that it was made with, and what is said about them', () => {
  const files = { 'one.txt': 'one, '.repeat(5000), 'empty.txt': '', 'folder/any.bin': randomBytes(3000), 'words.txt': 'ধন্যবাদ' };
  for (const comments of [{}, { 'one.txt': 'What this is.\nhttps://example.com/start#abc_-9' }, { 'empty.txt': 'x'.repeat(65_535), 'words.txt': 'a' }]) {
    const made = zip(files, comments);
    const back = unzip(made);
    assert.deepEqual(Object.keys(back.files), Object.keys(files));
    for (const [name, data] of Object.entries(files)) assert.ok(back.files[name].equals(Buffer.from(data)), name);
    assert.deepEqual(back.comments, comments);
    assert.ok(made.length < 5000 + Object.values(comments).join('').length, 'what can be made smaller is');
  }
});

test('a comment that programs would read differently is refused', () => {
  for (const comment of ['x'.repeat(65_536), 'ধন্যবাদ', 'PK\x05\x06']) assert.throws(() => zip({ a: '' }, { a: comment }), /comment/);
  assert.throws(() => zip({ a: '' }, { b: 'about nothing' }), /comment/);
});
