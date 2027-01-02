// Puts the site online with Wrangler, Cloudflare's own tool. Every step can be
// repeated: what is there already is found again and kept.

import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { FILES } from '../src/files.js';

export const SITE = 'https://180.ylarena.online';
const NAME = 'his-her-180'; // the Worker, and its database
export const PEOPLE = ['his', 'her'];
const LINK_DAYS = 14;

const root = fileURLToPath(new URL('..', import.meta.url));
const WRANGLER = join(root, 'node_modules/wrangler/bin/wrangler.js');

/** Something the person has to sort out. Its message says what. */
export class Stop extends Error {}

const AGAIN_IS_SAFE = `It’s safe to run
the same command again. If it stops there again, this text helps whoever looks
into it.`;

/** What `pick` takes from the JSON a command printed. Warnings can stand above it. */
function read(out, pick) {
  try {
    return pick(JSON.parse(out.slice(out.search(/^[[{]/m))));
  } catch {
    throw new Stop(`Wrangler said something that this command didn’t expect:

${out.trim() || '(nothing at all)'}

Nothing after that was done. ${AGAIN_IS_SAFE}`);
  }
}

const secret = () => randomBytes(32).toString('base64url');

/** The steps. `run` runs Wrangler, `ask` asks the person, `print` tells them something. */
export function cloudflare({ run, ask, print, configure }) {
  let account = {};
  let databaseId;

  /** Runs one step and returns what it printed. If it goes wrong, nothing after it is done. */
  function wrangler(args, options) {
    const { ok, out, err } = run(args, { ...options, env: account });
    if (ok) return out;
    throw new Stop(`${(err || out).trim() || 'What went wrong is above.'}

That step didn’t work, and nothing after it was done. Once it’s sorted out, run
the same command again. It goes on from where it stopped.`);
  }

  const sql = (text) => wrangler(['d1', 'execute', NAME, '--remote', '--yes', '--json', '--command', text]);

  return {
    /** Makes sure that Wrangler is logged in, and which account it should use. */
    async login() {
      let who = run(['whoami', '--json']);
      if (!who.ok) {
        print('Your browser opens now. Log in to the Cloudflare account that has\nylarena.online, and allow Wrangler to use it.');
        const { ok } = run(['login'], { terminal: true });
        if (ok) who = run(['whoami', '--json']);
        if (!who.ok) throw new Stop('Nothing was changed. Run the same command again, and log in to Cloudflare in\nthe browser window it opens.');
      }
      const accounts = read(who.out, (said) => said.accounts.map(({ id, name }) => ({ id, name })));
      let [mine] = accounts;
      if (accounts.length > 1) {
        print(`This login can use more than one Cloudflare account:\n${accounts.map(({ name }, i) => `  ${i + 1}. ${name}`).join('\n')}`);
        mine = accounts[Number(await ask('Which one has ylarena.online? Type its number: ')) - 1];
        if (!mine) throw new Stop('Nothing was changed. Type one of the numbers next time.');
      }
      if (mine) account = { CLOUDFLARE_ACCOUNT_ID: mine.id };
    },

    database() {
      const find = () => read(wrangler(['d1', 'list', '--json']), (all) => all.find(({ name }) => name === NAME)?.uuid);
      databaseId = find();
      if (databaseId) return;
      // In Asia, near its readers. Otherwise it would be near whoever runs this.
      wrangler(['d1', 'create', NAME, '--location', 'apac', '--update-config=false']);
      databaseId = find();
    },

    migrate() {
      wrangler(['d1', 'migrations', 'apply', NAME, '--remote', '--force']);
    },

    /** Gets the terminal to itself: Wrangler asks before it moves the address, and names the app that has it. */
    deploy() {
      wrangler(['deploy', '--config', configure(databaseId)], { terminal: true });
    },

    /** Only made when Cloudflare says there is none. A new one would make every older note unreadable. */
    noteKey() {
      if (read(wrangler(['secret', 'list', '--format', 'json']), (all) => all.some(({ name }) => name === 'NOTE_KEY'))) return;
      wrangler(['secret', 'put', 'NOTE_KEY'], { input: secret() });
    },

    /** Who has chosen a password already. */
    ready: () => read(sql('SELECT who FROM accounts'), ([{ results }]) => results.map(({ who }) => who)),

    /** Prints a new set-up link. The site gets its SHA-256 only, and forgets the links before it. */
    link(who) {
      const token = secret();
      const digest = createHash('sha256').update(token).digest('hex');
      sql(`DELETE FROM links WHERE who = '${who}'; INSERT INTO links (digest, who, expires_at) VALUES ('${digest}', '${who}', (unixepoch() + ${LINK_DAYS * 86_400}) * 1000)`);
      print(`${who}180: ${SITE}/start#${token}`);
    },
  };
}

/** Changes whenever the style or a script does. See src/files.js. */
export function fingerprint(folder = join(root, 'public')) {
  const hash = createHash('sha256');
  for (const name of FILES) hash.update(readFileSync(join(folder, name)));
  return hash.digest('hex').slice(0, 12);
}

/**
 * The settings in wrangler.jsonc, as a file of their own, with the files' fingerprint and the database's id. Wrangler
 * can find the database by its name too, but the second time it uses a field Cloudflare is phasing out.
 */
export function configure(databaseId) {
  const settings = JSON.parse(readFileSync(join(root, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  settings.vars = { FILES: fingerprint() };
  settings.d1_databases[0].database_id = databaseId;
  const path = join(root, 'wrangler.online.json');
  writeFileSync(path, JSON.stringify(settings, null, 2));
  return path;
}

/** Whether what `look` saw is this site, also under the name it had until January 2027. */
export const isOurs = ({ text }) => /<title>(Holy Glow Up|his &amp; her 180)<\/title>/.test(text);

const FIRST = `This puts Holy Glow Up at 180.ylarena.online. The app that is there now goes
offline. Its records stay in its own database, and nothing is deleted.

Type yes to go on: `;
const AGAIN = `This puts the site from this folder at 180.ylarena.online, in place of the one
that is there now. Days, notes and passwords stay.

Type yes to go on: `;

/** npm run online */
export async function online(tools) {
  const { ask, print, look, pause, folder } = tools;
  for (const who of PEOPLE) {
    if (existsSync(join(folder, `${who}.json`))) continue;
    throw new Stop(`private/${who}.json is missing. It’s in the zip and not on GitHub, so run this in\nthe folder that came from the zip.`);
  }
  const answer = await ask(isOurs(await look()) ? AGAIN : FIRST);
  if (answer.trim().toLowerCase() !== 'yes') throw new Stop('Nothing was changed.');

  const steps = cloudflare(tools);
  await steps.login();
  print('\nThe database…');
  steps.database();
  steps.migrate();
  print('\nThe site… If Wrangler asks whether to go on, or whether to update\n180.ylarena.online, type y.\n');
  steps.deploy();
  print('\nThe key that locks the notes…');
  steps.noteKey();

  print('\nThe address…');
  let seen = await look();
  for (let tries = 0; tries < 20 && !isOurs(seen); tries++) {
    await pause(3000);
    seen = await look();
  }
  if (isOurs(seen)) {
    print(`\nThe site is online: ${SITE}`);
  } else if (new URL(seen.url || SITE).hostname.endsWith('.cloudflareaccess.com')) {
    print(`\nThe site is there, but Cloudflare Access still asks for a code before anyone\ngets to it. In the Cloudflare dashboard, open Zero Trust, Access, Applications\nand take 180.ylarena.online off the application that has it.`);
  } else {
    print(`\n${SITE} still shows something else. The change can take a few minutes.\nThe links below work once it says Holy Glow Up.`);
  }

  const ready = steps.ready();
  const waiting = PEOPLE.filter((who) => !ready.includes(who));
  if (waiting.length) print('\nSet-up links. Whoever opens one chooses the password for that book, so send it\nprivately. Each works once, for 14 days, and replaces any older link.\n');
  for (const who of waiting) steps.link(who);
  print('\nFor a forgotten password, or a link that is too old:\n  npm run link -- his\n  npm run link -- her');
}

/** npm run link -- his */
export async function link(who, tools) {
  if (!PEOPLE.includes(who)) throw new Stop('Whose link? Type one of these:\n  npm run link -- his\n  npm run link -- her');
  const steps = cloudflare(tools);
  await steps.login();
  steps.link(who);
  tools.print(`\nIt works once, for 14 days, and replaces any older link for ${who}180. Whoever opens\nit chooses a new password, so send it privately. Until then the password stays as\nit is. Days and notes stay.`);
}

function run(args, { input, terminal, env } = {}) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [WRANGLER, ...args], {
    cwd: root,
    input,
    encoding: 'utf8',
    stdio: terminal ? 'inherit' : 'pipe',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_NO_SKILLS_UPDATE_PROMPTS: 'true', WRANGLER_HIDE_BANNER: 'true', ...env },
  });
  return { ok: status === 0, out: stdout ?? '', err: stderr ?? '' };
}

export async function ask(question) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await Promise.race([terminal.question(question), once(terminal, 'close').then(() => '')]);
  terminal.close();
  await pause(100); // Node.js lets go of the keyboard in its next free moment. On Windows, Wrangler would miss the next key.
  return answer;
}

/** What the address shows now. */
async function look() {
  try {
    const response = await fetch(SITE, { signal: AbortSignal.timeout(10_000) });
    return { url: response.url, text: await response.text() };
  } catch {
    return { url: '', text: '' };
  }
}

/** Runs one of the commands above for real. */
export async function main(command) {
  try {
    const [major, minor] = process.versions.node.split('.').map(Number);
    if (major < 22 || (major === 22 && minor < 12)) throw new Stop(`This needs Node.js 22.12 or newer, and here is ${process.versions.node}. Install the LTS version from\nhttps://nodejs.org, open a new window and try again.`);
    if (!existsSync(WRANGLER)) throw new Stop('Type this first, in the same window:\n  npm ci');
    await command({ run, ask, print: console.log, configure, look, pause, folder: join(root, 'private') });
  } catch (error) {
    console.error(error instanceof Stop ? `\n${error.message}`
      : `\nSomething happened that this command didn’t expect, and it stopped:\n\n${error.stack}\n\n${AGAIN_IS_SAFE}`);
    process.exitCode = 1;
  }
}
