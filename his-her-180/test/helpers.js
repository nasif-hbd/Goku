// Runs the site in Miniflare, the same runtime Cloudflare uses, with a clock
// the test sets and, unless told otherwise, made-up books.

import { readdirSync, readFileSync } from 'node:fs';
import { createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { build, contentsOf, newKeys } from '../scripts/upload.mjs';
import { books as madeUp } from './fixture.js';

export const SITE = 'https://site.test';
export const DAY = 86_400_000;

/** A moment in Bangladesh, as milliseconds: at('2027-01-01 09:00'). */
export const at = (text) => Date.parse(`${text.replace(' ', 'T')}:00+06:00`);

/** The cookie of each look, to come after others. A device that has chosen nothing has Pine. */
export const LOOKS = { pine: '', garden: '; hh180-style=garden', dahlia: '; hh180-style=dahlia', coffee: '; hh180-style=coffee' };

export const secret = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (text) => createHash('sha256').update(text).digest('hex');
/** The key public/account.js should work out from a password. */
export const stretched = (password, salt) => pbkdf2Sync(password, salt, 600_000, 32, 'sha256').toString('base64url');

const path = (name) => fileURLToPath(new URL(name, import.meta.url));

/** The SQL in migrations/, one statement at a time and in order. `files` are the names to take. */
export function migrations(files = readdirSync(path('../migrations')).sort()) {
  return files.flatMap((name) => readFileSync(path(`../migrations/${name}`), 'utf8')
    .replace(/--.*$/gm, '').split(';').map((s) => s.trim()).filter(Boolean));
}

/**
 * The tests run the site as a command puts it online. With EDITION=upload they run the file for Cloudflare's
 * dashboard instead, see src/upload.js. It has to do the same.
 */
export const UPLOAD = process.env.EDITION === 'upload';
/** Where people get in. One can only sign up where the site came with passwords. */
export const WAYS_IN = UPLOAD ? ['/login', '/signup'] : ['/login'];
/** An address without what it asks for. */
export const plain = (to) => to.split('?')[0];
/** What opens that file: the key of the books, and the password that each of the two begins with. */
export const KEYS = newKeys();

/** That file, with the tests' back doors unless `entry` is the real one. */
export function uploadFor({ entry, site }) {
  const books = entry === './entry.js' ? madeUp
    : Object.fromEntries(['his', 'her'].map((who) => [who, JSON.parse(readFileSync(path(`../private/${who}.json`), 'utf8'))]));
  return build({ ...contentsOf({ books, keys: KEYS }), site, print: 'v1' }, entry.startsWith('../src/') ? undefined : `
    import { createUpload } from './src/upload.js';
    import { withBackDoors } from './test/worker.js';
    export default withBackDoors((options) => createUpload(contents, options));`);
}

/** What an upload that is in use has in its database besides the tables, each as [SQL, ...values]. */
export const uploadRows = (noteKey) => [
  ['CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)'],
  ...readdirSync(path('../migrations')).sort().map((name) => ['INSERT INTO d1_migrations (name) VALUES (?)', name]),
  ...[['notes', noteKey], [`books ${sha256(KEYS.books).slice(0, 16)}`, KEYS.books]]
    .map((row) => ['INSERT INTO keys (name, value) VALUES (?, ?)', ...row]),
];

/** `outside` answers the requests that the site itself makes to others. `look` is the one of every device that hasn't chosen another. */
export async function startApi({ now = at('2027-01-10 12:00'), noteKey = secret(), entry = './entry.js', bindings = {}, outside, look } = {}) {
  const script = () => buildSync({ entryPoints: [path(entry)], bundle: true, write: false, format: 'esm', target: 'es2024' }).outputFiles[0].text;
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true,
    compatibilityDate: '2026-12-01',
    d1Databases: ['DB', 'EMPTY'],
    outboundService: outside ?? (({ url }) => { throw new Error(`Nothing should be asked for at ${url}`); }),
    ...(UPLOAD ? { script: uploadFor({ entry, site: SITE }), bindings } : {
      script: script(),
      bindings: { FILES: 'v1', ...(noteKey && { NOTE_KEY: noteKey }), ...bindings },
      assets: { directory: path('../public'), binding: 'ASSETS', routerConfig: { has_user_worker: true } },
    }),
  }));
  const db = await mf.getD1Database('DB');
  await db.batch(migrations().map((sql) => db.prepare(sql)));
  if (UPLOAD) await db.batch(uploadRows(noteKey).map(([sql, ...values]) => db.prepare(sql).bind(...values)));

  async function send(method, to, { site = SITE, body, stream, cookie, origin = SITE, ip = '203.0.113.5', headers = {} } = {}) {
    const response = await mf.dispatchFetch(site + to, {
      method,
      redirect: 'manual',
      headers: {
        'CF-Connecting-IP': ip,
        ...((cookie || look) && { Cookie: [look && !cookie?.includes('hh180-style=') && `hh180-style=${look}`, cookie].filter(Boolean).join('; ') }),
        ...(method === 'POST' && origin && { Origin: origin }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: stream ? new Blob([JSON.stringify(body)]).stream() : body === undefined ? undefined : JSON.stringify(body),
      ...(stream && { duplex: 'half' }), // sent bit by bit, without saying how long it is
    });
    // Read at once. What Miniflare hands over loses its body as soon as Node clears away the answer it was made from.
    const content = await response.arrayBuffer();
    return new Response(content.byteLength ? content : null, response);
  }

  const api = {
    db,
    noteKey,
    send,
    post: (to, body = {}, options = {}) => send('POST', to, { body, ...options }),
    get: (to, options = {}) => send('GET', to, options),
    async setNow(ms) { now = ms; await send('GET', `/__now?ms=${ms}`); },
    /** What Cloudflare does at the times in wrangler.jsonc. */
    wake: async () => (await mf.getWorker()).scheduled({ cron: '*/5 * * * *' }),
    /** The rows of the database that were { read, written } since the last time this was asked. */
    rows: async () => (await send('GET', '/__rows')).json(),

    /** Makes a set-up link the way scripts/link.mjs does, and returns its token. */
    async link(who, days = 14) {
      const token = secret();
      await db.prepare('INSERT INTO links (digest, who, expires_at) VALUES (?, ?, ?)')
        .bind(sha256(token), who, now + days * DAY).run();
      return token;
    },

    /** Sets a person up and returns their cookie. Their Day 1 is 1 January 2027, unless `start` is another day or null. */
    async account(who, { salt = secret(16), key = secret(), start = 1 } = {}) {
      const response = await api.post('/api/start', { token: await api.link(who), salt, key });
      if (response.status !== 200) throw new Error(`could not set up ${who}: ${response.status}`);
      if (start !== null) await db.prepare('INSERT OR IGNORE INTO courses (who, start) VALUES (?, ?)').bind(who, start).run();
      return cookieOf(response);
    },

    /** Every value in every table, as one text. */
    async everything() {
      const { results } = await db.prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all();
      const rows = await Promise.all(results.map(({ name }) => db.prepare(`SELECT * FROM "${name}"`).all()));
      return JSON.stringify(rows.map((r) => r.results));
    },

    /** What src/records.js reads for a person: { marks, notes, note, open }. */
    read: async (who, page = '') => (await send('GET', `/__read?who=${who}&page=${page}`)).json(),

    async clear() {
      await db.batch(['drawers', 'pushes', 'notes', 'days', 'sessions', 'links', 'attempts', 'devices', 'courses', 'accounts']
        .map((table) => db.prepare(`DELETE FROM ${table}`)));
    },
    /** A database without any tables. */
    empty: () => mf.getD1Database('EMPTY'),
    stop: () => mf.dispose(),
  };
  await api.setNow(now);
  if (UPLOAD) await api.get('/'); // It makes both accounts at the first visit. The tests make their own.
  return api;
}

/** The cookies a response sets, as the browser sends them back, or null. */
export function cookieOf(response) {
  return response.headers.getSetCookie().map((set) => set.split(';')[0]).join('; ') || null;
}
