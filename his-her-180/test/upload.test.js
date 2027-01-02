// The site as one file for Cloudflare's dashboard. Here it runs in Miniflare with nothing but that file and
// some databases, because that is all it has once somebody has uploaded it.

import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { build, contentsOf, newKeys, pack, unpack } from '../scripts/upload.mjs';
import { WORDS } from '../scripts/words.mjs';
import { zip } from '../scripts/zip.mjs';
import { books } from './fixture.js';
import { at, cookieOf, DAY, KEYS as keys, migrations, secret, sha256, startApi, stretched, uploadRows } from './helpers.js';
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
    /** What a page's tags say about the first one that has all of `attrs`. */
    async find(attrs, path, options) {
      const tags = tagsOf(await (await site.get(path, options)).text());
      return tags.find((t) => Object.entries(attrs).every(([name, value]) => t.attrs[name] === value)).attrs;
    },
    /** Sends a password as the login page does, which says what it has to be stretched with. */
    async tryPassword(who, password) {
      const { 'data-salt': salt } = await site.find({ type: 'radio', value: who }, '/login');
      return site.post('/api/login', { who, key: stretched(password, salt) });
    },
    /** Logs in, with the password that came with the site if there's no other. Returns the cookie. */
    async logIn(who, password = keys[who]) {
      const response = await site.tryPassword(who, password);
      assert.equal(response.status, 200, 'the password is right');
      return site.begin(cookieOf(response));
    },
    /** Changes a password as the settings do. */
    async changePassword(cookie, from, to) {
      const { 'data-salt': old } = await site.find({ 'data-form': 'password' }, '/settings', { cookie });
      const salt = secret(16);
      const response = await site.post('/api/password', { key: stretched(from, old), salt, newKey: stretched(to, salt) }, { cookie });
      assert.equal(response.status, 200, 'the password is changed');
    },
    /** Opens a set-up link and chooses a password. Returns the cookie. */
    async setUp(token, key = secret()) {
      const response = await site.post('/api/start', { token, salt: secret(16), key });
      assert.equal(response.status, 200, 'the link works');
      return site.begin(cookieOf(response));
    },
    /** Starts somebody's days on 1 January 2027, like most of these tests need it. Returns their cookie again. */
    async begin(cookie) {
      await site.post('/api/course', { start: '2027-01-01' }, { cookie });
      return cookie;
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
  assert.match(textOf(html), /180 days/);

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
  assert.deepEqual((await all(db, 'SELECT who FROM accounts ORDER BY who')).map(({ who }) => who), ['her', 'his']);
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
  const cookie = await site.logIn('his');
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
  const cookie = await site.logIn('his');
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
      assert.equal((await site.post(path, { token: secret(), who: 'his', key: secret(), salt: secret(16) })).status, 503, path);
    }
    assert.equal((await site.get(`/files/${contents.print}/app.css`)).status, 200, 'its style is there all the same');
    if (databases.length) assert.deepEqual(await dump(await site.db('DB')), before);
  }
});

const STYLES = ['pine', 'garden', 'dahlia', 'coffee'];

test('signing up asks for the password one was given and for one of one’s own', async () => {
  const site = await start();
  for (const style of STYLES) {
    const html = await (await site.get('/signup?to=/week/2', { cookie: `hh180-style=${style}` })).text();
    assertSound(html, `${style} /signup`);
    const tags = tagsOf(html);
    assert.deepEqual(tags.filter((t) => t.name === 'form').map(({ attrs }) => [attrs['data-form'], attrs['data-to']]), [['signup', '/week/2']]);
    assert.deepEqual(tags.filter((t) => t.name === 'input').map(({ attrs }) => [attrs.type, attrs.name ?? attrs['data-act'], attrs.value, attrs.autocomplete, 'disabled' in attrs]), [
      ['radio', 'who', 'his', undefined, false], ['radio', 'who', 'her', undefined, false],
      [undefined, 'username', undefined, 'username', false],
      ['password', 'password', undefined, 'current-password', false], ['password', 'new', undefined, 'new-password', false],
      ['checkbox', 'reveal', undefined, undefined, false],
    ], style);
    assert.match(textOf(html), /The password you were given .*Your own password, at least 10 characters/, style);
  }
});

test('the login and signing up lead to each other, and keep where somebody wanted to go', async () => {
  const site = await start();
  for (const style of STYLES) {
    for (const [path, here, other] of [['/login', '/login', '/signup'], ['/signup?to=/week/2', '/signup?to=/week/2', '/login?to=/week/2'], ['/signup?to=//example.com', '/signup', '/login']]) {
      const tags = tagsOf(await (await site.get(path, { cookie: `hh180-style=${style}` })).text()).filter((t) => t.name === 'a').map(({ attrs }) => [attrs.href, attrs['aria-current']]);
      assert.ok(tags.some(([to, current]) => to === here && current === 'page'), `${style} ${path}`);
      assert.ok(tags.some(([to, current]) => to === other && !current), `${style} ${path}`);
    }
  }
  const cookie = await site.logIn('her');
  const response = await site.get('/signup?to=/day/3', { cookie });
  assert.deepEqual([response.status, response.headers.get('Location')], [303, '/day/3'], 'whoever is logged in goes on');
});

test('an account is made once, and then the page says so', async () => {
  const site = await start();
  await site.changePassword(await site.logIn('his'), keys.his, 'words of his own');
  for (const style of STYLES) {
    const html = await (await site.get('/signup', { cookie: `hh180-style=${style}` })).text();
    assertSound(html, `${style} /signup`);
    assert.deepEqual(tagsOf(html).filter((t) => t.attrs.type === 'radio').map(({ attrs }) => [attrs.value, 'disabled' in attrs]), [['his', true], ['her', false]], style);
    assert.match(textOf(html), /his180 has an account already/, style);
  }
  await site.changePassword(await site.logIn('her'), keys.her, 'words of her own');
  for (const style of STYLES) {
    const html = await (await site.get('/signup', { cookie: `hh180-style=${style}` })).text();
    assertSound(html, `${style} /signup`);
    assert.match(textOf(html), /Both accounts are made/, style);
    assert.equal(tagsOf(html).filter((t) => t.name === 'form').length, 0, style);
  }
});

test('from the first visit on both just log in, with the passwords that came with the site', async () => {
  const site = await start();
  const hasMore = /no password yet|set-up|\bzip\b/i;
  for (const style of ['pine', 'garden', 'dahlia', 'coffee']) {
    const html = await (await site.get('/login', { cookie: `hh180-style=${style}` })).text();
    assertSound(html, `${style} /login`);
    const fields = tagsOf(html).filter((t) => t.name === 'input').map(({ attrs }) => [attrs.type, attrs.value, 'disabled' in attrs]);
    assert.deepEqual(fields.filter(([type]) => type === 'radio'), [['radio', 'his', false], ['radio', 'her', false]], style);
    assert.deepEqual(fields.filter(([type]) => type === 'password' || type === 'file').length, 1, style);
    assert.doesNotMatch(textOf(html), hasMore, style);
  }
  for (const who of ['his', 'her']) {
    const cookie = await site.logIn(who);
    assert.match(await site.text('/today', { cookie }), new RegExp(`${who} title 10`));
    for (const style of ['pine', 'garden', 'dahlia', 'coffee']) assert.doesNotMatch(await site.text('/settings', { cookie: `${cookie}; hh180-style=${style}` }), hasMore, style);
  }
});

test('nothing but a right password opens the books, and the first one opens both, for good', async () => {
  const saved = folder();
  const site = await start({ saved });
  const opened = async () => (await all(await site.db(), "SELECT value FROM keys WHERE name LIKE 'books %'")).map(({ value }) => value);
  for (const [who, password] of [['his', keys.her], ['her', keys.his], ['his', keys.his.toUpperCase()], ['her', keys.her.split(' ').slice(1).join(' ')]]) {
    assert.equal((await site.tryPassword(who, password)).status, 401, who);
  }
  assert.deepEqual(await opened(), []);
  await site.logIn('his');
  assert.deepEqual(await opened(), [keys.books]);
  const cookie = await site.logIn('her');
  assert.match(await site.text('/today', { cookie }), /her title 10/);
  await site.stop();
  const next = await start({ saved });
  assert.match(await next.text('/today', { cookie }), /her title 10/);
});

test('a password that somebody has changed stays, and the one that came with the site is of no use any more', async () => {
  const saved = folder();
  const site = await start({ saved });
  await site.changePassword(await site.logIn('her'), keys.her, 'three plain words');
  const check = async (site, when) => {
    assert.equal((await site.tryPassword('her', keys.her)).status, 401, when);
    await site.logIn('her', 'three plain words');
    await site.logIn('his');
  };
  await check(site, 'right away');
  await site.stop();
  await check(await start({ saved, script: build(contentsOf({ books, keys }), WITH_CLOCK) }), 'in the next version');
});

test('who has chosen a password on an older version keeps it, and who has none yet gets the one that comes with this', async () => {
  // Older versions had a link for each of them to begin with. He has opened his, and she hasn't.
  const salt = secret(16);
  const site = await start({ prepare: async (open) => {
    const db = await open();
    await db.batch([...migrations().map((sql) => [sql]), ...uploadRows(secret()),
      ["INSERT INTO accounts (who, salt, verifier) VALUES ('his', ?, ?)", salt, sha256(`${salt}.${stretched('words of his own', salt)}`)],
    ].map(([sql, ...values]) => db.prepare(sql).bind(...values)));
  } });
  assert.equal((await site.tryPassword('his', keys.his)).status, 401);
  assert.match(await site.text('/today', { cookie: await site.logIn('his', 'words of his own') }), /his title 10/);
  assert.match(await site.text('/today', { cookie: await site.logIn('her') }), /her title 10/);
});

test('the settings say so for as long as somebody has the password they were given', async () => {
  const saved = folder();
  const site = await start({ saved });
  const cookies = [await site.logIn('his'), await site.logIn('her')];
  const given = async (site) => {
    const said = [];
    for (const style of ['pine', 'garden', 'dahlia', 'coffee']) {
      for (const cookie of cookies) said.push(/You still have the password you were given/.test(await site.text('/settings', { cookie: `${cookie}; hh180-style=${style}` })));
    }
    return said;
  };
  assert.deepEqual(await given(site), Array(8).fill(true));
  await site.changePassword(cookies[1], keys.her, 'three plain words');
  assert.deepEqual(await given(site), Array(4).fill([true, false]).flat());
  await site.stop();
  const next = await start({ saved, script: build(contentsOf({ books, keys }), WITH_CLOCK) });
  assert.deepEqual(await given(next), Array(4).fill([true, false]).flat(), 'the next version knows it too');
});

/** Chooses a password on the page that comes after the first login, which doesn't ask for the one that was just typed. */
const choose = (site, cookie, password, salt = secret(16)) => site.post('/api/password', { salt, newKey: stretched(password, salt) }, { cookie });

test('whoever logs in with the password they were given can choose their own right after, without typing it again', async () => {
  const site = await start();
  for (const [who, style] of [['his', 'pine'], ['her', 'dahlia']]) {
    const response = await site.tryPassword(who, keys[who]);
    const cookie = `${cookieOf(response)}; hh180-style=${style}`;
    assert.deepEqual(await response.json(), { who, given: true });
    const html = await (await site.get('/password?to=/week/2', { cookie })).text();
    assertSound(html, '/password');
    assert.match(textOf(html), /Choose your own password/);
    assert.deepEqual(tagsOf(html).filter((t) => t.name === 'input' && t.attrs.type !== 'checkbox').map(({ attrs }) => [attrs.autocomplete, attrs.value]),
      [['username', `${who}180`], ['new-password', undefined]], 'nothing else to type');
    assert.equal(tagsOf(html).find((t) => t.name === 'form').attrs['data-to'], '/week/2');
    assert.ok(linksOf(html).includes('/week/2'), 'or they go on with the one they have');

    const salt = secret(16);
    const elsewhere = await site.logIn(who);
    for (let i = 0; i < 2; i++) assert.equal((await choose(site, cookie, `words of ${who} own`, salt)).status, 200, 'also when the answer got lost the first time');
    assert.equal((await site.get('/today', { cookie })).status, 200, 'still logged in here');
    assert.equal((await site.get('/today', { cookie: elsewhere })).status, 303, 'and nowhere else');
    assert.equal((await site.tryPassword(who, keys[who])).status, 401);
    const next = await site.tryPassword(who, `words of ${who} own`);
    assert.deepEqual(await next.json(), { who, given: false });
    for (const path of ['/password', '/password?to=/week/2']) {
      const other = await site.get(path, { cookie: cookieOf(next) });
      assert.deepEqual([other.status, other.headers.get('Location')], [303, '/settings#your-password'], 'it is only offered once');
    }
    assert.equal((await choose(site, cookieOf(next), 'words of a stranger')).status, 403, 'from then on it takes the password itself');
  }
});

test('a login from a while ago isn’t enough to choose a password: the one before has to be typed', async () => {
  const site = await start();
  const cookie = await site.logIn('her');
  await site.setNow(at('2027-01-10 12:16'));
  assert.equal((await choose(site, cookie, 'words of a stranger')).status, 403);
  const page = await site.get('/password', { cookie });
  assert.deepEqual([page.status, page.headers.get('Location')], [303, '/settings#your-password']);
  assert.equal(await site.logIn('her') !== null, true, 'nothing has changed');
  assert.equal((await choose(site, undefined, 'words of a stranger')).status, 401);
  assert.equal((await site.get('/password')).headers.get('Location'), '/login?to=%2Fpassword');
});

test('the file gives nothing away: no word of the books, no password and no key', async () => {
  const online = build(contents);
  const wordsIn = (value) => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(wordsIn) : []);
  const words = wordsIn(books).filter((text) => text.length > 8);
  assert.ok(words.length > 1000);
  const ways = (text) => [text, JSON.stringify(text).slice(1, -1), text.replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)];
  const own = ['sans-serif', 'something.']; // what the site itself says as well
  for (const text of words) {
    if (/^\w+day \d+ \w+$/.test(text) || own.includes(text)) continue;
    for (const way of ways(text)) assert.ok(!online.includes(way), `the file says ${text}`);
  }
  for (const who of ['his', 'her']) for (const way of [keys[who], keys[who].replaceAll(' ', '-')]) assert.ok(!online.includes(way), `the file has the password for ${who}180`);
  for (const key of [keys.books, ...['his', 'her'].map((who) => stretched(keys[who], contents.accounts[who].salt))]) {
    const bytes = Buffer.from(key, 'base64url');
    for (const way of [key, bytes.toString('base64'), bytes.toString('hex')]) assert.ok(!online.includes(way), 'the file has a key');
  }
  // Locked anew each time, so that two files don't show what has changed between them.
  assert.notEqual(contentsOf({ books, keys }).books.his, contents.books.his);
});

/** What npm run pack makes. */
const ZIP = 'holy-glow-up-site.zip';

/** A folder like private/, with the made-up books in it. */
function privateFolder() {
  const path = join(folder(), 'private');
  mkdirSync(path);
  for (const who of ['his', 'her']) writeFileSync(join(path, `${who}.json`), JSON.stringify(books[who]));
  return path;
}

test('the passwords are five words that are easy to type, and nobody can guess which', () => {
  assert.deepEqual([WORDS.length, new Set(WORDS).size], [1024, 1024]);
  for (const word of WORDS) assert.match(word, /^[a-z]{3,7}$/);
  const made = Array.from({ length: 50 }, newKeys);
  for (const { his, her } of made) {
    for (const words of [his.split(' '), her.split(' ')]) {
      assert.equal(new Set(words).size, 5, words);
      assert.ok(words.every((word) => WORDS.includes(word)), words);
    }
  }
  assert.equal(new Set(made.flatMap(Object.values)).size, 150);
});

test('npm run pack makes one zip: the site in it, and the two passwords where no upload takes them', async () => {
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
  assert.deepEqual(Object.keys(comments), ['index.html']);
  assert.deepEqual(comments['index.html'].split('\n').slice(0, 2), [`his180: ${own.his}`, `her180: ${own.her}`]);
  for (const [name, data] of Object.entries(files)) for (const key of Object.values(own)) assert.ok(!data.includes(key), name);
  assert.deepEqual(readdirSync(from).sort(), ['her.json', 'his.json', 'keys.json'], 'there’s nothing beside the zip to look after');
  for (const key of Object.values(own)) assert.ok(!said.join().includes(key));

  // What is in it runs, and both can log in.
  const site = await start({ script: files['_worker.js'].toString() });
  for (const who of ['his', 'her']) assert.match(await site.text('/cover', { cookie: await site.logIn(who, own[who]) }), new RegExp(`${who} cover`));
  // The next one has the same passwords.
  assert.equal(make().comments['index.html'], comments['index.html']);
});

test('the zip is all there is to keep: private/ comes back out of it', () => {
  const [from, to] = [privateFolder(), folder()];
  writeFileSync(join(from, 'keys.json'), JSON.stringify({ ...newKeys(), android: 'the+key/of+the+app==' })); // without it no device takes a newer app
  pack({ folder: from, to, print() {} });
  assert.ok(!Object.values(unzip(readFileSync(join(to, ZIP))).files).join().includes('the+key/of+the+app'));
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

test('a forgotten password: the line in the guide makes a new link, in the database’s own console', async () => {
  const site = await start();
  const cookie = await site.logIn('her');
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
  assert.equal((await site.tryPassword('her', keys.her)).status, 401);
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
  await site.logIn('his');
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

test('such a link has to wait until one of them has logged in, because the books would stay locked', async () => {
  const site = await start({ now: Date.now() });
  await site.get('/');
  const [{ link }] = await all(await site.db(), newLink('his'));
  const token = link.split('#')[1];
  assert.equal((await site.post('/api/start/look', { token })).status, 410);
  assert.equal((await site.post('/api/start', { token, salt: secret(16), key: secret() })).status, 410);
  await site.logIn('her');
  assert.deepEqual(await (await site.post('/api/start/look', { token })).json(), { who: 'his' });
});

test('a newer version goes on with everything from before', async () => {
  const saved = folder();
  const site = await start({ saved });
  const cookie = await site.logIn('his');
  await site.post('/api/note', { page: 'day-3', text: 'from before', rev: 0 }, { cookie });
  await site.stop();

  const changed = structuredClone(books);
  changed.his.days[9].title = 'a corrected title';
  const next = await start({ saved, script: build(contentsOf({ books: changed, keys }), WITH_CLOCK) });
  assert.match(await next.text('/today', { cookie }), /a corrected title/);
  assert.match(await next.text('/notes/january', { cookie }), /from before/);
  for (const who of ['his', 'her']) await next.logIn(who);
});

test('a newer version may come before anybody has logged in', async () => {
  const saved = folder();
  const others = newKeys();
  for (const own of [keys, others, keys]) {
    const site = await start({ saved, script: build(contentsOf({ books, keys: own }), WITH_CLOCK) });
    await site.get('/login');
    if (own === others) assert.equal((await site.tryPassword('his', keys.his)).status, 401, 'only its own passwords count');
    await site.stop();
  }
  const last = await start({ saved, script: build(contentsOf({ books, keys: others }), WITH_CLOCK) });
  for (const who of ['his', 'her']) assert.match(await last.text('/today', { cookie: await last.logIn(who, others[who]) }), new RegExp(`${who} title 10`));
});

test('a version made with other keys begins with its own passwords, and keeps days and notes', async () => {
  const saved = folder();
  const site = await start({ saved });
  const before = [await site.logIn('his'), await site.logIn('her')];
  await site.post('/api/note', { page: 'day-3', text: 'from before', rev: 0 }, { cookie: before[0] });
  await site.stop();

  // Nobody can open its books with what they know. So everyone logs in anew.
  const others = newKeys();
  const next = await start({ saved, script: build(contentsOf({ books, keys: others }), WITH_CLOCK) });
  for (const cookie of before) assert.equal((await next.get('/today', { cookie })).status, 303);
  assert.equal((await next.tryPassword('his', keys.his)).status, 401);
  const fresh = await next.logIn('his', others.his);
  assert.match(await next.text('/today', { cookie: fresh }), /his title 10/);
  assert.match(await next.text('/notes/january', { cookie: fresh }), /from before/);
  assert.match(await next.text('/today', { cookie: await next.logIn('her', others.her) }), /her title 10/);
  await next.stop();

  // And back to the one before, as with Rollback in the dashboard.
  const back = await start({ saved });
  assert.match(await back.text('/today', { cookie: fresh }), /his title 10/);
  await back.logIn('her', others.her);
});

test('when the key of the books is gone from the database, the passwords that came with the site open them again', async () => {
  const site = await start();
  const cookie = await site.logIn('her');
  await (await site.db()).prepare("DELETE FROM keys WHERE name LIKE 'books %'").run();
  const [first, second] = [await site.get('/today', { cookie }), await site.get('/today', { cookie })];
  assert.equal(first.status, 500);
  assert.match(textOf(await first.text()), /can’t be opened right now/);
  assert.deepEqual([second.status, second.headers.get('Location')], [303, '/login?to=%2Ftoday']);
  assert.match(await site.text('/today', { cookie: await site.logIn('her') }), /her title 10/);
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
  for (const local of ['https://localhost:8788', 'https://127.0.0.1:8788']) assert.match(await own.text('/', { site: local }), /180 days/, 'for trying it out');
});

test('it never hands out a file of an upload, not even one that Cloudflare still has from before', async () => {
  const asked = [];
  const site = await start({ assets: (request) => { asked.push(request.url); return new Response('private'); } });
  const cookie = await site.logIn('his');
  for (const path of ['/his-her-180/private/his.json', '/private/her.json', '/_worker.js', '/index.html', '/START-HERE.md', '/app.css', '/sw.js', '/today', '/']) {
    for (const options of [{}, { cookie }]) assert.notEqual(await (await site.get(path, options)).text(), 'private', path);
  }
  for (const path of ['/his-her-180/private/his.json', '/_worker.js', '/index.html']) assert.equal((await site.get(path)).status, 404, path);
  assert.deepEqual(asked, []);
});

test('it answers the same as the site that a command puts online', async () => {
  const [upload, other] = await Promise.all([start(), startApi()]);
  try {
    // An upload begins with passwords of its own, and here both have the same: chosen with a set-up link.
    await upload.logIn('his');
    const link = async (who) => {
      const token = secret();
      await (await upload.db()).prepare('INSERT INTO links (digest, who, expires_at) VALUES (?, ?, ?)').bind(sha256(token), who, at('2027-02-01 12:00')).run();
      return token;
    };
    const cookies = [];
    for (const site of [{ ...upload, link }, other]) {
      for (const who of ['her', 'his']) {
        const response = await site.post('/api/start', { token: await site.link(who), salt: 'A'.repeat(22), key: 'B'.repeat(43) }, site === other ? { site: SITE, origin: SITE } : {});
        assert.equal(response.status, 200);
        if (who !== 'his') continue;
        cookies.push(cookieOf(response));
        assert.equal((await site.post('/api/course', { start: '2027-01-01' }, { cookie: cookies.at(-1), site: SITE, origin: SITE })).status, 200);
      }
    }
    const FILES = ['pine.css', 'app.css', 'dahlia.css', 'coffee.css', 'frame.js', 'solid.js', 'hold.js', 'days.js', 'number.js', 'shapes.js', 'light.js', 'measure.js', 'record.js', 'account.js', 'sw.js', 'manifest.json', '.well-known/assetlinks.json', 'robots.txt', 'licences.txt', 'fonts/dm-sans.woff2', 'fonts/lora-italic.woff2', 'fonts/anek-latin.woff2', 'fonts/albert-sans.woff2',
      'icons/glow-96.png', 'icons/glow-apple-180.png', 'icons/glow-512.png'];
    const print = (path, name) => path.replace('PRINT', name);
    for (const path of ['/', '/login', '/start', '/today', '/day/5', '/day/181', '/week/2', '/flower', '/book', '/book/second', '/cover', '/closing', '/notes', '/settings', '/plan', '/nope',
      ...FILES.map((name) => `/${name}`), '/files/PRINT/pine.css', '/files/PRINT/app.css', '/files/PRINT/dahlia.css', '/files/PRINT/coffee.css', '/files/PRINT/record.js', '/files/old/app.css', '/_headers', '/fonts', '/icons/']) {
      for (const [signedIn, chosen, methods] of [[false, undefined, ['GET', 'HEAD', 'POST']], [true, undefined, ['GET', 'HEAD', 'POST']], [true, 'hh180-style=dahlia', ['GET']], [true, 'hh180-style=coffee', ['GET']]]) {
        for (const method of methods) {
          const [mine, theirs] = await Promise.all([[upload, 0, contents.print], [other, 1, 'v1']].map(async ([site, i, name]) => {
            const options = { site: SITE, origin: SITE, ...(signedIn && { cookie: [cookies[i], chosen].filter(Boolean).join('; ') }) };
            const response = method === 'POST' ? await site.post(print(path, name), {}, options)
              : method === 'GET' ? await site.get(print(path, name), options)
                : await site.send(method, print(path, name), options);
            const headers = Object.fromEntries([...response.headers].filter(([h]) => !['date', 'etag', 'content-length', 'content-encoding', 'transfer-encoding', 'cf-cache-status', 'connection', 'keep-alive'].includes(h)));
            const body = Buffer.from(await response.arrayBuffer()).toString('latin1').replaceAll(`/files/${name}/`, '/files/PRINT/')
              .replace(/<nav class="ways-in"[^]*?<\/nav>\n/, '').replace('<h1 class="hide">Log in', '<h1>Log in'); // one can only sign up here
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
  for (const path of ['/app.css', '/icons/glow-96.png', '/fonts/albert-sans.woff2']) {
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
    assert.match(await site.text('/'), /180 days/, date);
    const cookie = await site.logIn('her');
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
  await db.batch(['courses', 'drawers', 'pushes', 'notes', 'days', 'sessions', 'links', 'attempts', 'devices', 'keys', 'accounts', 'd1_migrations'].map((table) => db.prepare(`DROP TABLE ${table}`)));
  assert.equal((await site.get('/')).status, 500);
  assert.equal((await site.get('/')).status, 200);
  await site.logIn('his');
});

test('one database that is out of reach doesn’t matter when the site’s own is there', async () => {
  const broken = async (db) => (await db('BROKEN')).prepare('CREATE TABLE d1_migrations (wrong TEXT)').run();
  const saved = folder();
  const site = await start({ databases: ['OWN'], saved });
  const cookie = await site.logIn('his');
  await site.stop();
  const next = await start({ databases: ['BROKEN', 'OWN'], saved, prepare: broken });
  assert.match(await next.text('/today', { cookie }), /his title 10/);
  // With none that is known to be its own, it doesn't begin anew in an empty one.
  const other = await start({ databases: ['BROKEN', 'EMPTY'], prepare: broken });
  assert.equal((await other.get('/')).status, 500);
  assert.deepEqual(await dump(await other.db('EMPTY')), []);
});
