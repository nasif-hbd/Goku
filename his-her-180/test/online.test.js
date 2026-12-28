// The two commands as a person runs them: real programs, in a folder of their own. Only Wrangler and the internet are pretend.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url));

/** Writes down how it was started, and says what Wrangler would. */
const WRANGLER = `
const { appendFileSync, readFileSync, readSync } = require('node:fs');
const args = process.argv.slice(2);
const asked = args.join(' ');
let input = '';
if (asked.startsWith('secret put')) input = readFileSync(0, 'utf8');
if (asked.startsWith('deploy')) {
  console.log('Update the address? (y/n)');
  const key = Buffer.alloc(1);
  readSync(0, key);
  input = String(key);
  console.log('The address is updated.');
}
const { WRANGLER_SEND_METRICS, WRANGLER_NO_SKILLS_UPDATE_PROMPTS, WRANGLER_HIDE_BANNER, CLOUDFLARE_ACCOUNT_ID, KEPT } = process.env;
appendFileSync('calls', JSON.stringify({ args, input, cwd: process.cwd(),
  env: { WRANGLER_SEND_METRICS, WRANGLER_NO_SKILLS_UPDATE_PROMPTS, WRANGLER_HIDE_BANNER, CLOUDFLARE_ACCOUNT_ID, KEPT } }) + '\\n');
if (process.env.FAILS && asked.startsWith(process.env.FAILS)) {
  console.error('what Cloudflare said');
  process.exit(1);
}
if (asked === 'whoami --json') console.log(JSON.stringify({ loggedIn: true, accounts: [{ id: 'a1', name: 'One' }] }));
if (asked === 'd1 list --json') console.log(JSON.stringify([{ name: 'his-her-180', uuid: 'id-1' }]));
if (asked === 'secret list --format json') console.log('[]');
if (asked.startsWith('d1 execute')) console.log('[{"results":[]}]');
`;

/** The address shows the app from before until Wrangler has put this site there. Nobody has to wait. */
const INTERNET = `
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import timers from 'node:timers/promises';
const { PRETEND_NODE, NO_INTERNET, ACCESS } = process.env;
const file = (name) => new URL(name, import.meta.url);
globalThis.fetch = async (address, { signal }) => {
  if (NO_INTERNET || signal.aborted) throw new TypeError('fetch failed');
  if (ACCESS) return { url: 'https://team.cloudflareaccess.com/cdn-cgi/access/login', text: async () => 'Get a code' };
  const online = existsSync(file('calls')) && readFileSync(file('calls'), 'utf8').includes('"deploy"');
  return { url: address + '/', text: async () => (online ? '<title>his &amp; her 180</title>' : '<title>Something else</title>') };
};
timers.setTimeout = async (ms) => appendFileSync(file('pauses'), ms + ' ');
syncBuiltinESMExports();
if (PRETEND_NODE) Object.defineProperty(process, 'versions', { value: { ...process.versions, node: PRETEND_NODE } });
`;

function folder(t, { installed = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'hh180-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const part of ['scripts', 'src', 'public', 'wrangler.jsonc', 'package.json']) cpSync(join(here, part), join(dir, part), { recursive: true });
  mkdirSync(join(dir, 'private'));
  for (const who of ['his', 'her']) writeFileSync(join(dir, 'private', `${who}.json`), '{}');
  writeFileSync(join(dir, 'internet.mjs'), INTERNET);
  if (installed) {
    mkdirSync(join(dir, 'node_modules/wrangler/bin'), { recursive: true });
    writeFileSync(join(dir, 'node_modules/wrangler/bin/wrangler.js'), WRANGLER);
  }
  return dir;
}

/** Runs a command and types `keys`, each once the text before it has appeared. Returns everything the person sees. */
function run(dir, script, { args = [], keys = [], env = {} } = {}) {
  return new Promise((done) => {
    const left = [...keys];
    // From another folder, because nothing may depend on where it's typed.
    const child = spawn(process.execPath, ['--import', pathToFileURL(join(dir, 'internet.mjs')).href, join(dir, 'scripts', `${script}.mjs`), ...args],
      { cwd: tmpdir(), env: { ...process.env, KEPT: 'yes', ...env } });
    let seen = '';
    const hear = (piece) => {
      seen += piece;
      if (left.length && seen.includes(left[0][0])) child.stdin.write(left.shift()[1]);
      if (!left.length) child.stdin.end();
    };
    child.stdout.setEncoding('utf8').on('data', hear);
    child.stderr.setEncoding('utf8').on('data', hear);
    if (!left.length) child.stdin.end();
    const written = (name) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), 'utf8').trim() : '');
    child.on('close', (code) => {
      const calls = written('calls').split('\n').filter(Boolean).map((line) => JSON.parse(line));
      done({ code, seen, calls, commands: calls.map(({ args }) => args.join(' ')), pauses: written('pauses') });
    });
  });
}

const FIRST = [['Type yes to go on: ', 'yes\n'], ['(y/n)', 'y\n']];

test('npm run online, from the first question to the links', async (t) => {
  const dir = folder(t);
  const { code, seen, calls, commands, pauses } = await run(dir, 'online', { keys: FIRST });
  assert.equal(seen.replace(/start#[\w-]{43}$/gm, 'start#…'), `This puts his & her 180 at 180.ylarena.online. The app that is there now goes
offline. Its records stay in its own database, and nothing is deleted.

Type yes to go on: 
The database…

The site… If Wrangler asks whether to go on, or whether to update
180.ylarena.online, type y.

Update the address? (y/n)
The address is updated.

The key that locks the notes…

The address…

The site is online: https://180.ylarena.online

Set-up links. Whoever opens one chooses the password for that book, so send it
privately. Each works once, for 14 days, and replaces any older link.

his180: https://180.ylarena.online/start#…
her180: https://180.ylarena.online/start#…

For a forgotten password, or a link that is too old:
  npm run link -- his
  npm run link -- her
`);
  assert.equal(code, 0);
  assert.deepEqual(commands.map((line) => line.replace(/( --command DELETE).*/, '$1')), [
    'whoami --json',
    'd1 list --json',
    'd1 migrations apply his-her-180 --remote --force',
    `deploy --config ${join(dir, 'wrangler.online.json')}`,
    'secret list --format json',
    'secret put NOTE_KEY',
    'd1 execute his-her-180 --remote --yes --json --command SELECT who FROM accounts',
    'd1 execute his-her-180 --remote --yes --json --command DELETE',
    'd1 execute his-her-180 --remote --yes --json --command DELETE',
  ]);
  for (const { args, cwd, env } of calls) {
    assert.deepEqual({ cwd, env }, { cwd: dir, env: {
      WRANGLER_SEND_METRICS: 'false', WRANGLER_NO_SKILLS_UPDATE_PROMPTS: 'true', WRANGLER_HIDE_BANNER: 'true', KEPT: 'yes',
      ...(args[0] !== 'whoami' && { CLOUDFLARE_ACCOUNT_ID: 'a1' }),
    } }, args.join(' '));
  }
  const input = (command) => calls.find(({ args }) => args.join(' ').startsWith(command)).input;
  assert.equal(input('deploy'), 'y', 'Wrangler gets the key itself');
  assert.match(input('secret put'), /^[\w-]{43}$/, 'the key for the notes is handed over, and not shown');
  assert.equal(seen.includes(input('secret put')), false);
  assert.equal(pauses, '100', 'nothing to wait for');
});

test('npm run link, from the command to the link', async (t) => {
  const { code, seen, commands } = await run(folder(t), 'link', { args: ['her'] });
  assert.equal(seen.replace(/start#[\w-]{43}$/gm, 'start#…'), `her180: https://180.ylarena.online/start#…

It works once, for 14 days, and replaces any older link for her180. Whoever opens
it chooses a new password, so send it privately. Until then the password stays as
it is. Days and notes stay.
`);
  assert.equal(code, 0);
  assert.equal(commands.length, 2);
});

test('without internet it waits a minute for the address, and says how to go on', async (t) => {
  const { code, seen, pauses } = await run(folder(t), 'online', { keys: FIRST, env: { NO_INTERNET: '1' } });
  assert.equal(code, 0);
  assert.match(seen, /\nhttps:\/\/180\.ylarena\.online still shows something else\. The change can take a few minutes\.\nThe links below work once it says his & her 180\.\n/);
  assert.equal(pauses, ['100', ...Array(20).fill('3000')].join(' '));
});

test('says so when Cloudflare Access still asks for a code there', async (t) => {
  const { code, seen } = await run(folder(t), 'online', { keys: FIRST, env: { ACCESS: '1' } });
  assert.equal(code, 0);
  assert.match(seen, /\nThe site is there, but Cloudflare Access still asks for a code before anyone\ngets to it\./);
  assert.equal(seen.match(/start#[\w-]{43}$/gm).length, 2);
});

test('what Cloudflare refuses ends the command, with its words, and says that it failed', async (t) => {
  const { code, seen, commands } = await run(folder(t), 'online', { keys: FIRST.slice(0, 1), env: { FAILS: 'd1 migrations' } });
  assert.equal(code, 1);
  assert.match(seen, /\nwhat Cloudflare said\n\nThat step didn’t work, and nothing after it was done\./);
  assert.match(commands.at(-1), /^d1 migrations/);

  // Wrangler had the window to itself, so its words are there already.
  const site = await run(folder(t), 'online', { keys: FIRST, env: { FAILS: 'deploy' } });
  assert.equal(site.code, 1);
  assert.match(site.seen, /\nwhat Cloudflare said\n\nWhat went wrong is above\.\n\nThat step/);
});

test('a closed window or no answer changes nothing', async (t) => {
  const { code, seen, commands } = await run(folder(t), 'online');
  assert.deepEqual([code, commands], [1, []]);
  assert.match(seen, /Type yes to go on: \nNothing was changed\.\n$/);
});

test('says what is missing on this computer, before anything else', async (t) => {
  const dir = folder(t, { installed: false });
  const missing = await run(dir, 'online');
  assert.deepEqual([missing.code, missing.seen], [1, '\nType this first, in the same window:\n  npm ci\n']);

  for (const [node, words] of [['20.20.2', /needs Node\.js 22\.12 or newer, and here is 20\.20\.2\./], ['22.11.9', /and here is 22\.11\.9\./],
    ['22.12.0', /npm ci/], ['23.0.0', /npm ci/], ['26.15.1', /npm ci/]]) {
    const { code, seen } = await run(dir, 'online', { env: { PRETEND_NODE: node } });
    assert.equal(code, 1);
    assert.match(seen, words, node);
  }
});
