// The site as one file for Cloudflare's dashboard. Here it runs in Miniflare with nothing but that file and
// some databases, because that is all it has once somebody has uploaded it.

import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { build, contentsOf, newKeys, pack, unpack } from '../scripts/upload.mjs';
import { zip } from '../scripts/zip.mjs';
import { books } from './fixture.js';
import { at, cookieOf, DAY, secret, sha256, startApi } from './helpers.js';
import { assertSound, linksOf, tagsOf, textOf } from './html.js';
import { unzip } from './unzip.js';

const SITE = 'https://180.ylarena.online';
const MIGRATIONS = readdirSync(new URL('../migrations/', import.meta.url)).sort();

/** The file as it goes in the zip, with a clock the test can set. */
const WITH_CLOCK = `import { createUpload } from './src/upload.js';
let ms = 0;
const site = createUpload(contents, { now: () => ms });
export default { fetch(request, env) {
  const { pathname, search } = new URL(request.url);
  if (pathname !== '/__now') return site.fetch(request, env);
  ms = Number(search.slice(1));
  return new Response('ok');
} };`;

const keys = newKeys();
const contents = contentsOf({ books, keys });
const file = build(contents, WITH_CLOCK);

const running = [];
const folders = [];
after(async () => {
  await Promise.all(running.map((mf) => mf.dispose()));
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

function folder() {
  folders.push(mkdtempSync(join(tmpdir(), 'hh180-')));
  return folders.at(-1);
}

/** The upload in a project with these databases. `saved` is a folder that keeps them for the next version. */
async function start({ databases = ['DATABASE'], script = file, now = at('2027-01-10 12:00'), saved, date = '2026-12-01', assets, prepare } = {}) {
  const mf = new Miniflare({
    ...convertV4MiniflareOptions({
      modules: true,
      script,
      compatibilityDate: date,
      d1Databases: Object.fromEntries(databases.map((name) => [name, name])),
      bindings: { CF_PAGES: '1', CF_PAGES_BRANCH: 'main' },
      serviceBindings: { ASSETS: assets ?? (() => new Response('a file of the upload', { status: 200 })) },
    }),
    ...(saved && { resourcePersistencePath: saved }),
  });
  running.push(mf);
  const db = (name = databases[0]) => mf.getD1Database(name);
  await prepare?.(db);
  const send = (method, to, { site = SITE, body, cookie, origin = SITE, headers = {} } = {}) => mf.dispatchFetch(site + to, {
    method,
    redirect: 'manual',
    headers: {
      'CF-Connecting-IP': '203.0.113.5',
      ...(cookie && { Cookie: cookie }),
      ...(method === 'POST' && { Origin: origin, 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body && JSON.stringify(body),
  });
  const site = {
    db,
    send,
    get: (to, options) => send('GET', to, options),
    post: (to, body = {}, options = {}) => send('POST', to, { body, ...options }),
    text: async (to, options) => textOf(await (await send('GET', to, options)).text()),
    setNow: (ms) => send('GET', `/__now?${ms}`),
    /** Opens a set-up link and chooses a password. Returns the cookie. */
    async setUp(token, key = secret()) {
      const response = await site.post('/api/start', { token, salt: secret(16), key });
      assert.equal(response.status, 200, 'the link works');
      return cookieOf(response);
    },
    stop: () => mf.dispose(),
  };
  await site.setNow(now);
  return site;
}

const all = async (db, sql) => (await db.prepare(sql).all()).results;

/** Everything in a database: how its tables are made, and every row. */
async function dump(db) {
  const tables = await all(db, "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '_cf_%' ORDER BY name");
  return Promise.all(tables.map(async (table) => [table, await all(db, `SELECT * FROM "${table.name}"`)]));
}

/** What another app could have in a database that the same project uses. Some of its tables have the same names. */
async function anotherApp(db) {
  await db.batch([
    "CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)",
    "INSERT INTO d1_migrations (name) VALUES ('0001_accounts_and_records.sql')",
    'CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT)',
    "INSERT INTO accounts VALUES ('1', 'someone@example.com')",
    'CREATE TABLE notes (account TEXT, text TEXT)',
    "INSERT INTO notes VALUES ('1', 'an old note')",
  ].map((sql) => db.prepare(sql)));
}

const guide = readFileSync(new URL('../START-HERE.md', import.meta.url), 'utf8');
/** The line from the guide that makes a new set-up link. */
const newLink = (who) => {
  const [, sql] = new RegExp(`\`\`\`sql\\n([^\`]*'${who}'[^\`]*)\`\`\``).exec(guide) ?? [];
  assert.ok(sql, `the guide has a line for ${who}`);
  return sql;
};

test('the first visit makes an empty database ready, with the same tables that Wrangler makes', async () => {
  const site = await start();
  const response = await site.get('/');
  assert.equal(response.status, 200);
  const html = await response.text();
  assertSound(html, '/');
  assert.match(textOf(html), /Day 10/);

  const db = await site.db();
  assert.deepEqual((await all(db, 'SELECT name FROM d1_migrations ORDER BY id')).map(({ name }) => name), MIGRATIONS);
  const other = await startApi();
  try {
    const tables = async (from) => (await all(from, `SELECT name, sql FROM sqlite_master WHERE type = 'table'
      AND name NOT LIKE '_cf_%' AND name NOT LIKE 'sqlite_%' AND name <> 'd1_migrations' ORDER BY name`))
      .map(({ name, sql }) => [name, sql.replace(/\s+/g, ' ')]);
    assert.deepEqual(await tables(db), await tables(other.db));
  } finally {
    await other.stop();
  }
});

test('visits at the same moment make it ready once', async () => {
  const site = await start();
  const answers = await Promise.all(Array.from({ length: 12 }, () => site.get('/')));
  assert.deepEqual(new Set(answers.map(({ status }) => status)), new Set([200]));
  const db = await site.db();
  assert.equal((await all(db, 'SELECT * FROM d1_migrations')).length, MIGRATIONS.length);
  assert.deepEqual((await all(db, 'SELECT name FROM keys')).map(({ name }) => name), ['notes']);
});

test('a change to the tables that goes wrong leaves nothing behind, and is made in full the next time', async () => {
  const saved = folder();
  const [first, ...rest] = contents.migrations;
  const wrong = { ...contents, migrations: [first, { name: rest[0].name, statements: ['CREATE TABLE half (a)', 'CREATE TABLE half (a)'] }] };
  const site = await start({ saved, script: build(wrong, WITH_CLOCK) });
  assert.equal((await site.get('/')).status, 500);
  const db = await site.db();
  assert.deepEqual((await all(db, 'SELECT name FROM d1_migrations')).map(({ name }) => name), [first.name]);
  assert.deepEqual(await all(db, "SELECT name FROM sqlite_master WHERE name = 'half'"), []);
  await site.stop();
  const next = await start({ saved });
  assert.equal((await next.get('/')).status, 200);
  assert.deepEqual((await all(await next.db(), 'SELECT name FROM d1_migrations ORDER BY id')).map(({ name }) => name), MIGRATIONS);
});

test('a database whose notes have another key gets no second one', async () => {
  // Put online by a command, the site keeps the key as a secret of the Worker, out of anyone's reach.
  const saved = folder();
  const site = await start({ saved });
  const cookie = await site.setUp(keys.his);
  await site.post('/api/note', { page: 'day-3', text: 'under the other key', rev: 0 }, { cookie });
  await (await site.db()).prepare("DELETE FROM keys WHERE name = 'notes'").run();
  await site.stop();
  const next = await start({ saved });
  assert.equal((await next.post('/api/note', { page: 'day-4', text: 'x', rev: 0 }, { cookie })).status, 503);
  assert.deepEqual(await all(await next.db(), "SELECT * FROM keys WHERE name = 'notes'"), []);
  assert.equal((await next.get('/day/3', { cookie })).status, 200);
});

test('the database can go by any name, and one that belongs to another app is left alone', async () => {
  const site = await start({ databases: ['DB', 'WHATEVER'], prepare: async (db) => anotherApp(await db('DB')) });
  const before = await dump(await site.db('DB'));
  const cookie = await site.setUp(keys.his);
  assert.equal((await site.post('/api/note', { page: 'day-3', text: 'mine', rev: 0 }, { cookie })).status, 200);
  assert.match(await site.text('/today', { cookie }), /his title 10/);
  assert.deepEqual(await dump(await site.db('DB')), before);
  assert.deepEqual((await all(await site.db('WHATEVER'), 'SELECT who, page FROM notes')), [{ who: 'his', page: 'day-3' }]);
});

test('without a database of its own it says how to get one, and changes nothing', async () => {
  for (const databases of [[], ['DB']]) {
    const site = await start({ databases, prepare: async (db) => databases.length && anotherApp(await db('DB')) });
    const before = databases.length && await dump(await site.db('DB'));
    for (const path of ['/', '/login', '/start', '/today', '/no-such-page']) {
      const response = await site.get(path);
      assert.equal(response.status, 503, path);
      assert.equal(response.headers.get('Cache-Control'), 'no-store');
      const html = await response.text();
      assertSound(html, path);
      assert.match(textOf(html), /D1.*his-her-180.*Bindings.*Upload/s);
      assert.equal(/another app/.test(textOf(html)), databases.length > 0);
    }
    for (const path of ['/api/login', '/api/start/look', '/api/start']) {
      assert.equal((await site.post(path, { token: keys.his, who: 'his', key: secret(), salt: secret(16) })).status, 503, path);
    }
    assert.equal((await site.get(`/files/${contents.print}/app.css`)).status, 200, 'its style is there all the same');
    if (databases.length) assert.deepEqual(await dump(await site.db('DB')), before);
  }
});

test('each of the two links is for its own book, and works once', async () => {
  const site = await start();
  for (const who of ['his', 'her']) {
    assert.deepEqual(await (await site.post('/api/start/look', { token: keys[who] })).json(), { who });
    const cookie = await site.setUp(keys[who]);
    assert.match(await site.text('/cover', { cookie }), new RegExp(`${who} cover`));
    assert.equal((await site.post('/api/start/look', { token: keys[who] })).status, 410);
    assert.equal((await site.post('/api/start', { token: keys[who], salt: secret(16), key: secret() })).status, 410);
  }
  assert.equal((await site.post('/api/start/look', { token: secret() })).status, 410);

});

test('a link that came with the site stays good until its person has a password', async () => {
  const site = await start({ now: at('2026-12-30 12:00') });
  assert.deepEqual(await (await site.post('/api/start/look', { token: keys.her })).json(), { who: 'her' });
  await site.setNow(at('2027-05-01 12:00'));
  await site.setUp(keys.her);

  // His was never opened. Once he has a password from another link, whoever finds the old one can't change it.
  const [{ link }] = await all(await site.db(), newLink('his').replace('unixepoch()', String(at('2027-05-01 12:00') / 1000)));
  await site.setUp(link.split('#')[1]);
  for (const token of [keys.his, keys.her]) assert.equal((await site.post('/api/start/look', { token })).status, 410);
});

test('the books stay locked until one of the links has been opened', async () => {
  const saved = folder();
  const site = await start({ saved });
  await site.get('/');
  const db = await site.db();
  const login = secret();
  await db.batch([
    db.prepare("INSERT INTO accounts (who, salt, verifier) VALUES ('her', 'none', 'none')"),
    db.prepare("INSERT INTO sessions (digest, who, expires_at) VALUES (?, 'her', ?)").bind(sha256(login), at('2027-06-01 12:00')),
  ]);
  const cookie = `__Host-hh180=${login}`;
  for (const path of ['/today', '/day/5', '/cover', '/notes', '/settings']) {
    const response = await site.get(path, { cookie });
    assert.equal(response.status, 503, path);
    const html = await response.text();
    assertSound(html, path);
    assert.match(textOf(html), new RegExp(`locked.*${ZIP}`, 's'));
    assert.deepEqual(tagsOf(html).filter((t) => 'data-link' in t.attrs).map((t) => t.attrs['data-link']), ['her'], 'her own link is enough');
  }
  assert.equal((await site.post('/api/note', { page: 'day-3', text: 'x', rev: 0 }, { cookie })).status, 503);
  assert.equal((await site.post('/api/copy', { part: 0 }, { cookie })).status, 503);
  for (const path of ['/', '/login', '/start']) assert.equal((await site.get(path)).status, 200);
  assert.equal((await site.get('/', { cookie })).status, 200);

  // One of the links opens both. The key is in the database from then on, also for the next start.
  await site.setUp(keys.his);
  assert.match(await site.text('/today', { cookie }), /her title 10/);
  await site.stop();
  const next = await start({ saved });
  assert.match(await next.text('/today', { cookie }), /her title 10/);
});

test('the file gives nothing away: no word of the books, no link and no key', async () => {
  const online = build(contents);
  const wordsIn = (value) => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(wordsIn) : []);
  const words = wordsIn(books).filter((text) => text.length > 8);
  assert.ok(words.length > 1000);
  const ways = (text) => [text, JSON.stringify(text).slice(1, -1), text.replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)];
  const own = ['sans-serif']; // what the site itself says as well
  for (const text of words) {
    if (/^\w+day \d+ \w+$/.test(text) || own.includes(text)) continue;
    for (const way of ways(text)) assert.ok(!online.includes(way), `the file says ${text}`);
  }
  for (const [name, value] of Object.entries(keys)) {
    const bytes = Buffer.from(value, 'base64url');
    for (const way of [value, bytes.toString('base64'), bytes.toString('hex')]) assert.ok(!online.includes(way), `the file has ${name}`);
  }
  // Locked anew each time, so that two files don't show what has changed between them.
  assert.notEqual(contentsOf({ books, keys }).books.his, contents.books.his);
});

/** What npm run pack makes. */
const ZIP = 'his-her-180-site.zip';

/** A folder like private/, with the made-up books in it. */
function privateFolder() {
  const path = join(folder(), 'private');
  mkdirSync(path);
  for (const who of ['his', 'her']) writeFileSync(join(path, `${who}.json`), JSON.stringify(books[who]));
  return path;
}

test('npm run pack makes one zip: the site in it, and the set-up links where no upload takes them', async () => {
  const [from, to] = [privateFolder(), folder()];
  const said = [];
  const make = () => {
    pack({ folder: from, to, print: (text) => said.push(text) });
    assert.deepEqual(readdirSync(to), [ZIP]);
    return unzip(readFileSync(join(to, ZIP)));
  };
  const { files, comments } = make();
  assert.match(said.join(), new RegExp(`^${ZIP} is ready`));
  assert.deepEqual(Object.keys(files), ['_worker.js', 'index.html']);
  const own = JSON.parse(readFileSync(join(from, 'keys.json'), 'utf8'));
  assert.deepEqual(comments, { 'index.html': comments['index.html'] });
  assert.deepEqual(comments['index.html'].match(/\S+#\S+/g), [`${SITE}/start#${own.his}`, `${SITE}/start#${own.her}`]);
  for (const [name, data] of Object.entries(files)) for (const key of Object.values(own)) assert.ok(!data.includes(key), name);
  assert.deepEqual(readdirSync(from).sort(), ['her.json', 'his.json', 'keys.json'], 'there’s nothing beside the zip to look after');
  for (const key of Object.values(own)) assert.ok(!said.join().includes(key));

  // What is in it runs, and its links open it.
  const site = await start({ script: files['_worker.js'].toString() });
  const cookie = await site.setUp(own.her);
  assert.match(await site.text('/cover', { cookie }), /her cover/);
  // The next one has the same links and opens the same books.
  assert.equal(make().comments['index.html'], comments['index.html']);
});

test('the zip is all there is to keep: private/ comes back out of it', () => {
  const [from, to] = [privateFolder(), folder()];
  pack({ folder: from, to, print() {} });
  const packed = readFileSync(join(to, ZIP));
  const back = join(folder(), 'private');
  unpack({ zip: packed, folder: back, print() {} });
  assert.deepEqual(readdirSync(back).sort(), readdirSync(from).sort());
  for (const name of readdirSync(from)) assert.deepEqual(JSON.parse(readFileSync(join(back, name), 'utf8')), JSON.parse(readFileSync(join(from, name), 'utf8')), name);

  // Nothing that is there is replaced, and a file that isn't one of these zips is refused.
  assert.throws(() => unpack({ zip: packed, folder: back, print() {} }), /already/);
  for (const other of [Buffer.from('not a zip'), zip({ 'index.html': 'another' }), zip(unzip(packed).files)]) {
    const none = join(folder(), 'private');
    assert.throws(() => unpack({ zip: other, folder: none, print() {} }), /isn’t/);
    assert.throws(() => readdirSync(none), /ENOENT/);
  }
});

test('while somebody has no password, the login page and the settings of the other lead to it with the zip', async () => {
  const site = await start();
  const parts = async (path, options) => {
    const html = await (await site.get(path, options)).text();
    assertSound(html, path);
    const tags = tagsOf(html);
    return {
      says: textOf(html),
      chooses: tags.filter((t) => t.name === 'input' && t.attrs.type === 'file').length,
      for: tags.filter((t) => 'data-link' in t.attrs).map((t) => t.attrs['data-link']),
      passwords: tags.filter((t) => t.attrs.type === 'password').length,
      script: tags.some((t) => t.attrs.src?.endsWith('/account.js')),
    };
  };
  const nobody = await parts('/login');
  assert.match(nobody.says, /First, choose your passwords/);
  assert.ok(nobody.says.includes(ZIP), 'by the name it was made with');
  assert.deepEqual([nobody.chooses, nobody.for, nobody.passwords, nobody.script], [1, ['his', 'her'], 0, true]);

  const cookie = await site.setUp(keys.his);
  for (const [path, options] of [['/login', {}], ['/settings', { cookie }]]) {
    const one = await parts(path, options);
    assert.match(one.says, /her180 has no password yet/, path);
    assert.deepEqual([one.chooses, one.for, one.script], [1, ['her'], true], path);
  }
  assert.equal((await parts('/today', { cookie })).chooses, 0);

  const hers = await site.setUp(keys.her);
  for (const [path, options] of [['/login', {}], ['/settings', { cookie }], ['/settings', { cookie: hers }]]) {
    const all = await parts(path, options);
    assert.doesNotMatch(all.says, /no password yet|the zip/i, path);
    assert.deepEqual([all.chooses, all.for], [0, []], path);
  }
});

test('a forgotten password: the line in the guide makes a new link, in the database’s own console', async () => {
  const site = await start();
  const old = secret();
  const cookie = await site.setUp(keys.her, old);
  await site.post('/api/note', { page: 'day-3', text: 'still here', rev: 0 }, { cookie });
  await site.post('/api/mark', { day: 3, what: 'done', on: true }, { cookie });

  const db = await site.db();
  await site.setNow(Date.now()); // the line uses the database's own clock
  const [{ link }] = await all(db, newLink('her'));
  assert.match(link, /^https:\/\/180\.ylarena\.online\/start#[\w-]{43}$/);
  const token = link.split('#')[1];
  assert.deepEqual(await (await site.post('/api/start/look', { token })).json(), { who: 'her' });
  assert.ok(!JSON.stringify(await dump(db)).includes(token), 'once it has been opened, only its SHA-256 is kept');
  const [{ expires_at: ends }] = await all(db, 'SELECT expires_at FROM links WHERE digest = \'' + sha256(token) + '\'');
  assert.ok(Math.abs(ends - Date.now() - 14 * DAY) < 60_000, 'for 14 days');

  const key = secret();
  const fresh = await site.setUp(token, key);
  assert.equal((await site.post('/api/start/look', { token })).status, 410);
  assert.equal((await site.get('/today', { cookie })).status, 303, 'the login from before is gone');
  assert.equal((await site.post('/api/login', { who: 'her', key: old })).status, 401);
  assert.equal((await site.post('/api/login', { who: 'her', key })).status, 200);
  await site.setNow(at('2027-01-10 12:00'));
  const again = fresh;
  const { count } = (await all(db, "SELECT count(*) AS count FROM days WHERE who = 'her' AND done = 1"))[0];
  assert.equal(count, 1);
  assert.match(await site.text('/notes/january', { cookie: again }), /still here/);

  const his = (await all(db, newLink('his')))[0].link.split('#')[1];
  await site.setNow(Date.now());
  assert.deepEqual(await (await site.post('/api/start/look', { token: his })).json(), { who: 'his' });
});

test('a newer link made in the console ends the ones before it', async () => {
  const site = await start({ now: Date.now() });
  await site.setUp(keys.his);
  await site.setUp(keys.her);
  const make = async (who, seconds) =>
    (await all(await site.db(), newLink(who).replace('unixepoch()', `unixepoch() + ${seconds}`)))[0].link.split('#')[1];
  const look = async (token) => (await site.post('/api/start/look', { token })).status;
  const hers = await make('her', 0);
  const first = await make('his', 0);
  assert.equal(await look(first), 200);
  const second = await make('his', 60);
  const third = await make('his', 120);
  assert.deepEqual([await look(second), await look(first), await look(third), await look(hers)], [410, 410, 200, 200]);
});

test('such a link can’t be the very first one, because the books would stay locked', async () => {
  const site = await start({ now: Date.now() });
  await site.get('/');
  const [{ link }] = await all(await site.db(), newLink('his'));
  const token = link.split('#')[1];
  assert.equal((await site.post('/api/start/look', { token })).status, 410);
  assert.equal((await site.post('/api/start', { token, salt: secret(16), key: secret() })).status, 410);
  assert.deepEqual(await all(await site.db(), 'SELECT who FROM accounts'), []);
  await site.setUp(keys.her);
  assert.deepEqual(await (await site.post('/api/start/look', { token })).json(), { who: 'his' });
});

test('a newer version goes on with everything from before', async () => {
  const saved = folder();
  const site = await start({ saved });
  const key = secret();
  const cookie = await site.setUp(keys.his, key);
  await site.post('/api/note', { page: 'day-3', text: 'from before', rev: 0 }, { cookie });
  await site.stop();

  const changed = structuredClone(books);
  changed.his.days[9].title = 'a corrected title';
  const next = await start({ saved, script: build(contentsOf({ books: changed, keys }), WITH_CLOCK) });
  assert.match(await next.text('/today', { cookie }), /a corrected title/);
  assert.match(await next.text('/notes/january', { cookie }), /from before/);
  assert.equal((await next.post('/api/login', { who: 'his', key })).status, 200);
  assert.equal((await next.post('/api/start/look', { token: keys.his })).status, 410, 'a used link stays used');
  await next.setUp(keys.her);
});

test('a version made with other keys comes with its own links, and keeps days and notes', async () => {
  const saved = folder();
  const site = await start({ saved });
  const cookie = await site.setUp(keys.his);
  const hers = await site.setUp(keys.her);
  await site.post('/api/note', { page: 'day-3', text: 'from before', rev: 0 }, { cookie });
  await site.stop();

  const others = newKeys();
  const next = await start({ saved, script: build(contentsOf({ books, keys: others }), WITH_CLOCK) });
  assert.equal((await next.get('/today', { cookie })).status, 503);
  assert.equal((await next.post('/api/start/look', { token: keys.his })).status, 410);
  const fresh = await next.setUp(others.his);
  assert.match(await next.text('/today', { cookie: fresh }), /his title 10/);
  assert.match(await next.text('/notes/january', { cookie: fresh }), /from before/);
  assert.match(await next.text('/today', { cookie: hers }), /her title 10/, 'one of the links is enough');
  await next.stop();

  // And back to the one before, as with Rollback in the dashboard.
  const back = await start({ saved });
  assert.match(await back.text('/today', { cookie: fresh }), /his title 10/);
});

test('at any other address it only says where the site is', async () => {
  const site = await start({ databases: [] });
  for (const other of ['https://project.pages.dev', 'https://1a2b3c4d.project.pages.dev', 'https://ylarena.online', 'https://180.ylarena.online.example.com']) {
    for (const path of ['/', '/login', '/day/5?a=b', '/private/his.json']) {
      const response = await site.get(path, { site: other });
      assert.deepEqual([response.status, response.headers.get('Cache-Control')], [path === '/' ? 200 : 404, 'no-store'], other + path);
      const html = await response.text();
      assertSound(html, other + path);
      assert.deepEqual(linksOf(html.slice(html.indexOf('<main'))), [`${SITE}/`]);
      assert.match(textOf(html), /180\.ylarena\.online.*Production.*Custom domains/s);
    }
    assert.equal((await site.post('/api/login', { who: 'his', key: secret() }, { site: other, origin: other })).status, 404);
    assert.equal((await site.get(`/files/${contents.print}/app.css`, { site: other })).status, 200, 'its style');
  }
  const own = await start();
  assert.equal((await own.get('/', { site: 'http://180.ylarena.online' })).status, 308);
  for (const local of ['https://localhost:8788', 'https://127.0.0.1:8788']) assert.match(await own.text('/', { site: local }), /Day 10/, 'for trying it out');
});

test('it never hands out a file of an upload, not even one that Cloudflare still has from before', async () => {
  const asked = [];
  const site = await start({ assets: (request) => { asked.push(request.url); return new Response('private'); } });
  const cookie = await site.setUp(keys.his);
  for (const path of ['/his-her-180/private/his.json', '/private/her.json', '/_worker.js', '/index.html', '/START-HERE.md', '/app.css', '/sw.js', '/today', '/']) {
    for (const options of [{}, { cookie }]) assert.notEqual(await (await site.get(path, options)).text(), 'private', path);
  }
  for (const path of ['/his-her-180/private/his.json', '/_worker.js', '/index.html']) assert.equal((await site.get(path)).status, 404, path);
  assert.deepEqual(asked, []);
});

test('it answers the same as the site that a command puts online', async () => {
  const [upload, other] = await Promise.all([start(), startApi()]);
  try {
    // Both people have a password. Until then an upload also asks for its zip, see above.
    const cookies = [];
    for (const site of [{ ...upload, link: async (who) => keys[who] }, other]) {
      for (const who of ['her', 'his']) {
        const response = await site.post('/api/start', { token: await site.link(who), salt: 'A'.repeat(22), key: 'B'.repeat(43) }, site === other ? { site: SITE, origin: SITE } : {});
        assert.equal(response.status, 200);
        if (who === 'his') cookies.push(cookieOf(response));
      }
    }
    const FILES = ['app.css', 'dahlia.css', 'coffee.css', 'frame.js', 'record.js', 'account.js', 'sw.js', 'manifest.json', 'robots.txt', 'licences.txt', 'fonts/dm-sans.woff2', 'fonts/lora-italic.woff2', 'fonts/anek-latin.woff2', 'fonts/albert-sans.woff2',
      'icons/his-her.svg', 'icons/his-her-180.png', 'icons/his-her-512.png'];
    const print = (path, name) => path.replace('PRINT', name);
    for (const path of ['/', '/login', '/start', '/today', '/day/5', '/day/181', '/week/2', '/flower', '/book', '/book/second', '/cover', '/closing', '/notes', '/settings', '/nope',
      ...FILES.map((name) => `/${name}`), '/files/PRINT/app.css', '/files/PRINT/dahlia.css', '/files/PRINT/coffee.css', '/files/PRINT/record.js', '/files/old/app.css', '/_headers', '/fonts', '/icons/']) {
      for (const [signedIn, chosen, methods] of [[false, undefined, ['GET', 'HEAD', 'POST']], [true, undefined, ['GET', 'HEAD', 'POST']], [true, 'hh180-style=dahlia', ['GET']], [true, 'hh180-style=coffee', ['GET']]]) {
        for (const method of methods) {
          const [mine, theirs] = await Promise.all([[upload, 0, contents.print], [other, 1, 'v1']].map(async ([site, i, name]) => {
            const options = { site: SITE, origin: SITE, ...(signedIn && { cookie: [cookies[i], chosen].filter(Boolean).join('; ') }) };
            const response = method === 'POST' ? await site.post(print(path, name), {}, options)
              : method === 'GET' ? await site.get(print(path, name), options)
                : await site.send(method, print(path, name), options);
            const headers = Object.fromEntries([...response.headers].filter(([h]) => !['date', 'etag', 'content-length', 'content-encoding', 'transfer-encoding', 'cf-cache-status', 'connection', 'keep-alive'].includes(h)));
            const body = Buffer.from(await response.arrayBuffer()).toString('latin1').replaceAll(`/files/${name}/`, '/files/PRINT/');
            return response.status === 405 ? { status: 405, body } : { status: response.status, headers, body };
          }));
          assert.deepEqual(mine, theirs, `${method} ${path}${signedIn ? ', logged in' : ''} ${chosen ?? ''}`);
        }
      }
    }
  } finally {
    await other.stop();
  }
});

test('a browser that has a file already isn’t sent it again', async () => {
  const site = await start();
  for (const path of ['/app.css', '/icons/his-her.svg', '/fonts/albert-sans.woff2']) {
    const first = await site.get(path);
    const tag = first.headers.get('ETag');
    assert.match(tag, /^"\w{32}"$/, path);
    for (const known of [tag, `W/${tag}`, `"other", ${tag}`]) {
      const again = await site.get(path, { headers: { 'If-None-Match': known } });
      assert.deepEqual([again.status, (await again.text()).length, again.headers.get('ETag')], [304, 0, tag], known);
    }
    assert.equal((await site.get(path, { headers: { 'If-None-Match': '"other"' } })).status, 200);
  }
});

test('it runs in a project of any age', async () => {
  for (const date of ['2021-11-02', '2023-03-01', '2024-09-23', '2025-12-01']) {
    const site = await start({ date });
    assert.match(await site.text('/'), /Day 10/, date);
    const cookie = await site.setUp(keys.her);
    assert.match(await site.text('/today', { cookie }), /her title 10/, date);
    assert.equal((await site.post('/api/note', { page: 'day-3', text: 'ধন্যবাদ', rev: 0 }, { cookie })).status, 200);
    assert.match(await site.text('/notes/january', { cookie }), /ধন্যবাদ/, date);
    await site.stop();
  }
});

test('when the database can’t be reached it says so, and comes back by itself', async () => {
  const site = await start();
  const db = await site.db();
  await db.prepare('CREATE TABLE d1_migrations (wrong TEXT)').run(); // so that nothing can be read from it
  const response = await site.get('/');
  assert.equal(response.status, 500);
  assert.match(textOf(await response.text()), /can’t be opened right now/);
  assert.ok(response.headers.get('Content-Security-Policy'));
  assert.equal((await site.post('/api/login', { who: 'his', key: secret() })).status, 500);
  await db.prepare('DROP TABLE d1_migrations').run();
  assert.equal((await site.get('/')).status, 200);

  // Somebody empties the database to begin anew.
  await db.batch(['notes', 'days', 'sessions', 'links', 'attempts', 'devices', 'keys', 'accounts', 'd1_migrations'].map((table) => db.prepare(`DROP TABLE ${table}`)));
  assert.equal((await site.get('/')).status, 500);
  assert.equal((await site.get('/')).status, 200);
  await site.setUp(keys.his);
});

test('one database that is out of reach doesn’t matter when the site’s own is there', async () => {
  const broken = async (db) => (await db('BROKEN')).prepare('CREATE TABLE d1_migrations (wrong TEXT)').run();
  const saved = folder();
  const site = await start({ databases: ['OWN'], saved });
  const cookie = await site.setUp(keys.his);
  await site.stop();
  const next = await start({ databases: ['BROKEN', 'OWN'], saved, prepare: broken });
  assert.match(await next.text('/today', { cookie }), /his title 10/);
  // With none that is known to be its own, it doesn't begin anew in an empty one.
  const other = await start({ databases: ['BROKEN', 'EMPTY'], prepare: broken });
  assert.equal((await other.get('/')).status, 500);
  assert.deepEqual(await dump(await other.db('EMPTY')), []);
});
