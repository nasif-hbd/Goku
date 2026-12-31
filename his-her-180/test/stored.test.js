// What is in the database once the site is online has to work with every later version of it. The values
// here were made once, by another program (Python), and never change. If one of these tests fails, a new
// version couldn't open old notes, or would ask for new passwords.

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { at, sha256, startApi } from './helpers.js';

const NOTE_KEY = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';

/** Her account, with the password “three plain words”. */
const SALT = 'AAECAwQFBgcICQoLDA0ODw';
const KEY = 'XSkfm86oZvb6L35STzLrKbj-5QoATyWOwHxSk_cwkpw'; // PBKDF2 with SHA-256, 600,000 rounds
const VERIFIER = '4cb53ac2bf37d358727a66c7e78985fba8eed04a2c95d9346c0a2e1f62338ac1';

const LOGIN = ['ZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXp7fH1-f4CBgoM', '45827150f595bab19278b82d22eba203d126486c59732655abb65ea67d209ee6'];
const DEVICE = ['lpeYmZqbnJ2en6ChoqOkpaanqKmqq6ytrq-wsbKztLU', 'ebaef532fe0fafd9615fd69455121103b65cbd9dcf5930dfa3d0394f75a2b9b6'];
const LINK = ['yMnKy8zNzs_Q0dLT1NXW19jZ2tvc3d7f4OHi4-Tl5uc', '056014a7fb1f1c4983828c0a46f039b8d66395bd24ff03f985339e5ba525946f'];

/** Her note for Day 3. */
const TEXT = 'আজ ভালো লাগছে 🌷\nsecond line';
const SEALED = 'PD0+P0BBQkNERUZHl3i/EFLT9VcKD4+KkKrak0W7EFXCK5KphLhEYL8ZtssDj6aliETIC17vB8krjQ9GxY3UpcATx6wCx5sFKVl6a+EGS4k=';

let api;
before(async () => {
  api = await startApi({ now: at('2027-01-10 12:00'), noteKey: NOTE_KEY });
  await api.clear(); // An upload has made both accounts already.
  const later = at('2027-12-01 12:00');
  for (const [sql, ...values] of [
    ["INSERT INTO accounts (who, salt, verifier, coloured) VALUES ('her', ?, ?, '[3]')", SALT, VERIFIER],
    ["INSERT INTO courses (who, start) VALUES ('her', 1)"],
    ["INSERT INTO sessions (digest, who, expires_at) VALUES (?, 'her', ?)", LOGIN[1], later],
    ["INSERT INTO devices (digest, who, expires_at) VALUES (?, 'her', ?)", DEVICE[1], later],
    ["INSERT INTO links (digest, who, expires_at) VALUES (?, 'his', ?)", LINK[1], later],
    ["INSERT INTO days (who, day, done, skin) VALUES ('her', 3, 1, 1)"],
    ["INSERT INTO notes (who, page, rev, sealed) VALUES ('her', 'day-3', 7, ?)", SEALED],
  ]) await api.db.prepare(sql).bind(...values).run();
});
after(() => api.stop());

test('a note from before still opens, and saving goes on from it', async () => {
  assert.deepEqual((await api.read('her', 'day-3')).note, { text: TEXT, rev: 7, locked: false });
  assert.deepEqual((await api.read('her')).marks, { 3: { done: true, skin: true, move: false, mind: false } });
  const cookie = `__Host-hh180=${LOGIN[0]}`;
  assert.deepEqual(await (await api.post('/api/note', { page: 'day-3', text: 'more', rev: 7 }, { cookie })).json(), { rev: 8 });
});

test('a password, a login, a device and a set-up link from before still work', async () => {
  assert.match(await (await api.get('/login')).text(), new RegExp(`data-salt="${SALT}"`));
  assert.equal((await api.post('/api/login', { who: 'her', key: KEY })).status, 200);
  assert.equal((await api.get('/today', { cookie: `__Host-hh180=${LOGIN[0]}` })).status, 200);

  // Known by the device alone: strangers have used up everyone's tries.
  for (let i = 0; i < 100; i++) await api.post('/api/login', { who: 'her', key: 'a'.repeat(43) }, { ip: `198.51.100.${i % 20}` });
  assert.equal((await api.post('/api/login', { who: 'her', key: KEY })).status, 429);
  assert.equal((await api.post('/api/login', { who: 'her', key: KEY }, { cookie: `__Host-hh180-device=${DEVICE[0]}` })).status, 200);

  assert.deepEqual(await (await api.post('/api/start/look', { token: LINK[0] })).json(), { who: 'his' });
});

test('what has been done to the database once is never changed, only added to', () => {
  const folder = new URL('../migrations/', import.meta.url);
  const done = {
    '0001_start.sql': '401d8e3b1f2db2eb241d065a471e329619e994f73512cb3c3c51badceccb9573',
    '0002_known_devices.sql': '79023e58c1476817a36f4f041f4b208a39b98c09f0a24574bddc42d834103dad',
    '0003_coloured_days.sql': '54fb36e933009b156048f7c0ac70b07ba591ee3a1bf54608d4985c4900e327d6',
    '0004_keys.sql': '0b9d9d4d8d228439ce002594efe55f691cd85a9641452f85ae6bca06c4806a1b',
    '0005_drawers.sql': '396aa7d02b66742b51b0c93b40706891ff681b133d16fc017c84bc278fa18aa2',
  };
  const names = readdirSync(folder).sort();
  assert.deepEqual(names.slice(0, 5), Object.keys(done), 'a new one gets a higher number');
  for (const [name, digest] of Object.entries(done)) {
    assert.equal(sha256(readFileSync(new URL(name, folder), 'utf8').replaceAll('\r\n', '\n')), digest, name);
  }
});
