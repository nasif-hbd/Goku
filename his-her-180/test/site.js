// The whole site as `wrangler dev` serves it, with the made-up books and a clock
// the test sets, for the tests in a real browser.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DAY, migrations, secret, sha256, stretched, UPLOAD, uploadFor, uploadRows } from './helpers.js';

const file = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));

const isFree = (port) => new Promise((tell) => {
  const server = createServer().once('error', () => tell(false));
  server.listen(port, '127.0.0.1', () => server.close(() => tell(true)));
});

/** Below 32768, because the ones above can be given to any other program before this one is used. */
async function freePort() {
  for (;;) {
    const port = 10_000 + Math.floor(Math.random() * 22_000);
    if (await isFree(port)) return port;
  }
}

/** The site's own settings, with test/entry.js in place of the real books. */
function writeConfig(folder) {
  const { $schema, routes, ...config } = JSON.parse(readFileSync(file('wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  const path = join(folder, 'wrangler.json');
  writeFileSync(path, JSON.stringify({
    ...config,
    main: file('test/entry.js'),
    // Asked first, so that it can answer as the app that was at this address before.
    assets: { directory: file('public'), binding: 'ASSETS', run_worker_first: ['/sw.js'] },
    vars: { NOTE_KEY: secret(), FILES: 'v1' },
  }));
  return path;
}

/** These files as somebody has uploaded them, into a project with an empty database. Returns what Wrangler has to be told to run it. */
function uploaded(folder, files) {
  mkdirSync(join(folder, 'upload'));
  for (const [name, data] of Object.entries(files)) writeFileSync(join(folder, 'upload', name), data);
  return ['pages', 'dev', join(folder, 'upload'), '--d1', 'DB=his-her-180', '--compatibility-date', '2026-12-01'];
}

async function untilReady(child) {
  let said = '';
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text) => { said += text; });
  while (!said.includes('Ready on')) {
    if (child.exitCode !== null) throw new Error(`wrangler dev stopped:\n${said}`);
    await new Promise((next) => setTimeout(next, 50));
  }
}

/** Runs Wrangler's copy of Cloudflare, with everything it keeps in `folder`. Returns { url, stop }. */
async function serve(folder, options) {
  const [port, inspector] = [await freePort(), await freePort()];
  const child = spawn(process.execPath, [file('node_modules/wrangler/bin/wrangler.js'), ...options,
    '--persist-to', join(folder, 'state'), '--local-protocol', 'https',
    '--port', port, '--inspector-port', inspector], { cwd: folder, env: { ...process.env, CI: '1' } });
  await untilReady(child);
  return {
    url: `https://localhost:${port}`,
    async stop() {
      child.kill();
      if (child.exitCode === null) await once(child, 'exit');
      rmSync(folder, { recursive: true, force: true });
    },
  };
}

const newFolder = () => mkdtempSync(join(tmpdir(), 'hh180-'));

/** The files of a zip, { name: bytes }, a moment after somebody has uploaded it for the first time. Returns { url, stop }. */
export function startUpload(files) {
  const folder = newFolder();
  return serve(folder, uploaded(folder, files));
}

/** The edition that is tested. `request` is Playwright's, because it can talk to a site whose certificate nobody signed. */
export async function startSite(request) {
  const folder = newFolder();
  const { url, stop } = await serve(folder, UPLOAD ? uploaded(folder, { '_worker.js': uploadFor({ entry: './entry.js', site: 'https://180.ylarena.online' }) })
    : ['dev', '--local', '--config', writeConfig(folder)]);
  const ask = await request.newContext({ baseURL: url, ignoreHTTPSErrors: true });
  const sql = async (text, ...values) => {
    const answer = await ask.post('/__sql', { data: { text, values } });
    if (!answer.ok()) throw new Error(`${text}: ${/\w+ERR\w*: [^<]+/.exec(await answer.text())?.[0] ?? answer.status()}`);
    return answer.json();
  };
  for (const statement of migrations()) await sql(statement);
  if (UPLOAD) {
    for (const row of uploadRows(secret())) await sql(...row);
    await ask.get('/'); // It makes both accounts at the first visit. The tests make their own.
  }
  let now = 0;
  /** Somebody's Day 1, as src/calendar.js counts days: 1 is 1 January 2027. With null they haven't started. */
  const begin = async (who, start) => { if (start !== null) await sql('INSERT OR IGNORE INTO courses (who, start) VALUES (?, ?)', who, start); };

  return {
    url,
    sql,
    async setNow(ms) { now = ms; await ask.get(`/__now?ms=${ms}`); },
    /** From now on, answers to saves arrive this much later. */
    slow: (ms) => ask.get(`/__slow?ms=${ms}`),
    /** Whether /sw.js is the one from the app that was at this address before. */
    before: (on) => ask.get(`/__before?on=${Number(on)}`),
    /**
     * Nothing leaves the test from now on: push services take everything, and Google answers with `google`. Without it the
     * site has no key for Google. Returns what the site has asked others for since the last time, [{ to, body }].
     */
    outside: async (google = null) => (await ask.post('/__outside', { data: JSON.stringify(google), headers: { 'Content-Type': 'application/json' } })).json(),
    /** What src/records.js reads for a person: { marks, notes, note, open }. */
    read: async (who, page = '') => (await ask.get(`/__read?who=${who}&page=${page}`)).json(),
    async clear() {
      const answer = await ask.post('/__clear');
      if (!answer.ok()) throw new Error(`Nothing was cleared: ${answer.status()}`);
    },
    /** A set-up link, as scripts/link.mjs makes it. */
    async link(who, days = 14) {
      const token = secret();
      await sql('INSERT INTO links (digest, who, expires_at) VALUES (?, ?, ?)', sha256(token), who, now + days * DAY);
      return `${url}/start#${token}`;
    },
    async account(who, password, start = 1) {
      const salt = secret(16);
      const verifier = sha256(`${salt}.${stretched(password, salt)}`);
      await sql('INSERT OR REPLACE INTO accounts (who, salt, verifier) VALUES (?, ?, ?)', who, salt, verifier);
      await begin(who, start);
    },
    /** A login that needed no password, as the cookie to give the browser. */
    async login(who, start = 1) {
      const token = secret();
      await sql("INSERT OR IGNORE INTO accounts (who, salt, verifier) VALUES (?, 'none', 'none')", who);
      await begin(who, start);
      await sql('INSERT INTO sessions (digest, who, expires_at) VALUES (?, ?, ?)', sha256(token), who, now + 365 * DAY);
      return { name: '__Host-hh180', value: token, domain: 'localhost', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' };
    },
    async stop() {
      await ask.dispose();
      await stop();
    },
  };
}
