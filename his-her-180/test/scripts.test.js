// Going online, with a pretend Wrangler that remembers what it was told.

import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Stop, configure, fingerprint, isOurs, link, main, online } from '../scripts/cloudflare.mjs';
import { page } from '../src/pages/layout.js';
import { sha256 } from './helpers.js';

const SITE = 'https://180.ylarena.online';
const LINK = /https:\/\/180\.ylarena\.online\/start#([\w-]{43})/g;
const newSite = { url: `${SITE}/`, text: String(page({ body: '' })('')) };
const oldSite = { url: `${SITE}/`, text: '<title>Something else</title>' };

const folders = [];
after(() => {
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

function newFolder() {
  folders.push(mkdtempSync(join(tmpdir(), 'hh180-')));
  return folders.at(-1);
}

/**
 * A Cloudflare account and a person at the keyboard. `fails` is how the command starts that goes wrong,
 * and `odd` how the ones start that work but print `prints`.
 */
function world({ databases = ['another'], secrets = [], passwords = [], loggedIn = true, accounts = [{ id: 'a1', name: 'One' }], answers = ['yes'], fails, odd, prints, sees = [newSite] } = {}) {
  const commands = [];
  const said = [];
  const asked = [];
  const folder = newFolder();
  for (const who of ['his', 'her']) writeFileSync(join(folder, `${who}.json`), '{}');

  const answer = (args, input) => {
    const [first, second, third] = args;
    if (first === 'whoami') return loggedIn ? { loggedIn, accounts } : null;
    if (first === 'login') { loggedIn = true; return ''; }
    if (first === 'secret' && second === 'list') return secrets.map((name) => ({ name, type: 'secret_text' }));
    if (first === 'secret') { assert.ok(input); secrets.push(third); return ''; }
    if (second === 'list') return databases.map((name) => ({ name, uuid: `id-of-${name}` }));
    if (second === 'create') { databases.push(third); return ''; }
    if (second === 'execute') return [{ results: args.at(-1).includes('SELECT') ? passwords.map((who) => ({ who })) : [], success: true }];
    return '';
  };

  return {
    commands,
    said,
    asked,
    lines: () => commands.map(({ args }) => args.join(' ')),
    links: () => [...said.join('\n').matchAll(LINK)].map(([, token]) => token),
    remove: (who) => rmSync(join(folder, `${who}.json`)),
    tools: {
      folder,
      run(args, { input, terminal = false, env = {} } = {}) {
        commands.push({ args, input, terminal, env });
        // What it says in a terminal of its own is not passed on: the person has read it there.
        if (fails && args.join(' ').startsWith(fails)) return { ok: false, out: '', err: terminal ? '' : 'what Cloudflare said' };
        const out = answer(args, input);
        if (odd && args.join(' ').startsWith(odd)) return { ok: true, out: prints, err: '' };
        // Wrangler can print warnings above the JSON it was asked for.
        return { ok: out !== null, out: typeof out === 'string' ? out : `A warning {with} [brackets]\n\n${JSON.stringify(out, null, 2)}\n`, err: '' };
      },
      ask: async (question) => { asked.push(question); return answers.shift() ?? ''; },
      print: (text) => said.push(text),
      configure: (id) => `settings with ${id}`,
      look: async () => (sees.length > 1 ? sees.shift() : sees[0]),
      pause: async () => {},
    },
  };
}

const stops = (promise, words) => assert.rejects(promise, (error) => {
  assert.ok(error instanceof Stop, error.stack);
  assert.match(error.message, words);
  return true;
});

test('the first time: database, tables, site, key, and a link for each', async () => {
  const w = world();
  await online(w.tools);
  assert.deepEqual(w.lines().map((line) => line.replace(/ --command .*/, '')), [
    'whoami --json',
    'd1 list --json',
    'd1 create his-her-180 --location apac --update-config=false',
    'd1 list --json',
    'd1 migrations apply his-her-180 --remote --force',
    'deploy --config settings with id-of-his-her-180',
    'secret list --format json',
    'secret put NOTE_KEY',
    'd1 execute his-her-180 --remote --yes --json',
    'd1 execute his-her-180 --remote --yes --json',
    'd1 execute his-her-180 --remote --yes --json',
  ]);
  assert.equal(w.links().length, 2);
  assert.match(w.said.join('\n'), /his180.*start#.*her180.*start#/s);
});

test('stops before Cloudflare if a book is missing', async () => {
  for (const who of ['his', 'her']) {
    const w = world();
    w.remove(who);
    await stops(online(w.tools), new RegExp(`private/${who}\\.json is missing`));
    assert.deepEqual(w.commands, []);
    assert.deepEqual(w.asked, []);
  }
});

test('stops unless the person types yes to replacing the running app', async () => {
  for (const answer of ['', 'no', 'y', 'not yes']) {
    const w = world({ answers: [answer] });
    await stops(online(w.tools), /Nothing was changed/);
    assert.deepEqual(w.commands, [], `after "${answer}"`);
  }
  const w = world({ answers: [' Yes ', 'yes'], sees: [oldSite, newSite] });
  await online(w.tools);
  assert.match(w.asked[0], /180\.ylarena\.online.*goes\s+offline/s);
  // The second time this site is there already.
  await online(w.tools);
  assert.match(w.asked[1], /Days, notes and passwords stay/);
});

test('once a question is answered the keyboard is free, so that Wrangler gets the next key', async () => {
  // On Windows a key goes to whoever reads, and that would still be this command. Seen with the "y" for the address.
  const code = `import { ask } from ${JSON.stringify(new URL('../scripts/cloudflare.mjs', import.meta.url))};
    console.log(JSON.stringify([await ask('Yes? '), process.stdin._handle.reading]));`;
  const command = spawn(process.execPath, ['--input-type=module', '--eval', code], { stdio: ['pipe', 'pipe', 'inherit'] });
  command.stdin.write('yes\n');
  let out = '';
  for await (const part of command.stdout) if ((out += part).includes(']')) break;
  command.kill();
  assert.deepEqual(JSON.parse(out.slice(out.indexOf('['))), ['yes', false]);
});

test('uses an existing database instead of making another', async () => {
  const w = world({ databases: ['another', 'his-her-180'] });
  await online(w.tools);
  assert.equal(w.lines().some((line) => line.startsWith('d1 create')), false);
  assert.ok(w.lines().includes('d1 migrations apply his-her-180 --remote --force'));
  assert.ok(w.lines().includes('deploy --config settings with id-of-his-her-180'));
});

test('the settings for going online are this folder’s own, with the database’s id and the files’ fingerprint', () => {
  const path = configure('some-id');
  const { $schema, d1_databases: databases, ...rest } = JSON.parse(readFileSync(path, 'utf8'));
  assert.deepEqual(databases, [{ binding: 'DB', database_name: 'his-her-180', database_id: 'some-id' }]);
  assert.deepEqual(rest.vars, { FILES: fingerprint() });
  assert.equal(rest.name, 'his-her-180');
  assert.deepEqual(rest.routes, [{ pattern: '180.ylarena.online', custom_domain: true }]);
  // Next to wrangler.jsonc, because the paths in it are read from there.
  assert.equal(dirname(path), dirname(fileURLToPath(import.meta.url)).replace(/[/\\]test$/, ''));
  assert.match(readFileSync(new URL('../.gitignore', import.meta.url), 'utf8'), new RegExp(`^${basename(path)}$`, 'm'));
  rmSync(path);
});

test('the files’ fingerprint changes when one of them does, and only then', () => {
  const folder = newFolder();
  const names = readdirSync(new URL('../public', import.meta.url)).filter((name) => /\.(css|js)$/.test(name) && !['sw.js', 'reminders.js'].includes(name)); // those two run by themselves
  const print = (changed) => {
    for (const name of names) writeFileSync(join(folder, name), name === changed ? `${name}, changed` : name);
    return fingerprint(folder);
  };
  assert.match(print(), /^[0-9a-f]{12}$/);
  assert.equal(new Set([print(), ...names.map(print)]).size, names.length + 1);
  assert.equal(print(), print());
});

test('makes the note key once and never again', async () => {
  const w = world({ answers: ['yes', 'yes'] });
  await online(w.tools);
  await online(w.tools);
  const puts = w.commands.filter(({ args }) => args.join(' ').startsWith('secret put'));
  assert.equal(puts.length, 1, 'a new key would make every older note unreadable');
  assert.match(puts[0].input, /^[\w-]{43}$/);
  assert.equal(puts[0].args.includes(puts[0].input), false);
  assert.equal(w.said.join('\n').includes(puts[0].input), false);

  const other = world();
  await online(other.tools);
  assert.notEqual(other.commands.find(({ input }) => input).input, puts[0].input);
});

test('makes no key when it can’t see whether there is one', async () => {
  const w = world({ secrets: ['NOTE_KEY'], fails: 'secret list' });
  await stops(online(w.tools), /what Cloudflare said/);
  assert.equal(w.lines().some((line) => line.startsWith('secret put')), false);
});

test('every command is about his-her-180, and none deletes anything but old links', async () => {
  const w = world({ answers: ['yes', 'yes'] });
  await online(w.tools);
  await online(w.tools);
  await link('her', w.tools);
  for (const { args } of w.commands) {
    if (args[0] === 'd1' && args[1] !== 'list') assert.equal(args[1] === 'migrations' ? args[3] : args[2], 'his-her-180');
    assert.equal(args.some((arg) => /^--(name|env|account)/.test(arg)), false, args.join(' '));
    assert.equal(args.includes('delete'), false);
    if (args[1] === 'execute') {
      assert.match(args.at(-1), /^(?:SELECT who FROM accounts|DELETE FROM links WHERE who = '(his|her)'; INSERT INTO links \(digest, who, expires_at\) VALUES \('[0-9a-f]{64}', '\1', \(unixepoch\(\) \+ 1209600\) \* 1000\))$/);
    }
  }
});

test('the link is stored as a hash and printed once', async () => {
  const w = world();
  await link('his', w.tools);
  const [token, ...more] = w.links();
  assert.deepEqual(more, []);
  const stored = w.lines().at(-1);
  assert.ok(stored.includes(`'${sha256(token)}', 'his'`));
  assert.equal(w.lines().join('\n').includes(token), false);

  await link('his', w.tools);
  assert.notEqual(w.links()[1], token);
});

test('says that a new link ends the older one', async () => {
  for (const make of [online, (tools) => link('her', tools)]) {
    const w = world();
    await make(w.tools);
    assert.match(w.said.join('\n'), /works once, for 14 days, and\s+replaces any older link/);
  }
});

test('a link is for his or her, and nobody else', async () => {
  for (const who of [undefined, '', 'him', "his'; DROP TABLE days; --"]) {
    const w = world();
    await stops(link(who, w.tools), /npm run link -- his/);
    assert.deepEqual(w.commands, []);
  }
});

test('someone who has a password gets no new link unasked', async () => {
  const w = world({ passwords: ['her'] });
  await online(w.tools);
  assert.equal(w.links().length, 1);
  assert.match(w.lines().at(-1), /'his'/);

  const both = world({ passwords: ['her', 'his'] });
  await online(both.tools);
  assert.deepEqual(both.links(), []);
  assert.doesNotMatch(both.said.join('\n'), /Set-up links/);
  assert.match(both.said.join('\n'), /npm run link -- his/);
});

test('a failed step stops the rest and says what to do', async () => {
  for (const step of ['d1 list', 'd1 create', 'd1 migrations', 'deploy', 'secret list', 'secret put', 'd1 execute']) {
    const w = world({ fails: step });
    await stops(online(w.tools), /run\nthe same command again/);
    assert.ok(w.lines().at(-1).startsWith(step), `${step} should have been the last`);
    assert.deepEqual(w.links(), []);
  }
});

test('an answer from Wrangler that can’t be read stops everything, in plain words', async () => {
  for (const prints of ['Something new\n', '{}', '[{}]', '']) {
    for (const step of ['whoami', 'd1 list', 'secret list', 'd1 execute his-her-180 --remote --yes --json --command SELECT']) {
      const w = world({ odd: step, prints, databases: ['his-her-180'] });
      if (prints === '[{}]' && step !== 'whoami' && !step.includes('SELECT')) continue; // a list without what is looked for
      await stops(online(w.tools), /didn’t expect[^]*run\nthe same command again/);
      assert.ok(w.lines().at(-1).startsWith(step), `${step} should have been the last`);
      assert.deepEqual(w.links(), []);
    }
  }
  await stops(online(world({ odd: 'd1 list', prints: '\nSomething new\n\n' }).tools), /expect:\n\nSomething new\n\nNothing after/);
  await stops(online(world({ odd: 'd1 list', prints: '\n' }).tools), /expect:\n\n\(nothing at all\)\n\nNothing after/);
});

test('any other surprise ends in plain words too, with what a helper needs to see', async (t) => {
  const said = t.mock.method(console, 'error', () => {});
  await main(async () => { throw new TypeError('x is not a function'); });
  assert.equal(process.exitCode, 1);
  process.exitCode = 0;
  const words = said.mock.calls.map(({ arguments: [text] }) => text).join('\n');
  assert.match(words, /didn’t expect[^]*TypeError: x is not a function[^]*scripts\.test\.js/);
});

test('what Cloudflare said is passed on, except where the person has seen it already', async () => {
  await stops(online(world({ fails: 'd1 list' }).tools), /^what Cloudflare said/);
  await stops(online(world({ fails: 'deploy' }).tools), /^What went wrong is above/);
  const w = world();
  await online(w.tools);
  // Wrangler asks before it moves the address, so only this step gets the terminal to itself.
  assert.deepEqual(w.commands.filter(({ terminal }) => terminal).map(({ args }) => args[0]), ['deploy']);
});

test('opens the Cloudflare login if there is none, and stops if it isn’t finished', async () => {
  const w = world({ loggedIn: false });
  await online(w.tools);
  assert.deepEqual(w.lines().slice(0, 3), ['whoami --json', 'login', 'whoami --json']);
  assert.equal(w.commands[1].terminal, true);
  assert.match(w.said[0], /^Your browser opens now\. Log in to the Cloudflare account that has\nylarena\.online/);
  assert.equal(w.links().length, 2);

  const forLink = world({ loggedIn: false });
  await link('his', forLink.tools);
  assert.deepEqual(forLink.lines().slice(0, 3), ['whoami --json', 'login', 'whoami --json']);

  const given = world({ loggedIn: false, fails: 'login' });
  await stops(online(given.tools), /log in to Cloudflare/i);
  assert.equal(given.lines().at(-1), 'login');
});

test('with several Cloudflare accounts the person picks one, and every step uses it', async () => {
  const accounts = [{ id: 'a1', name: 'One' }, { id: 'a2', name: 'Two' }];
  const w = world({ accounts, answers: ['yes', '2'] });
  await online(w.tools);
  assert.match(w.said.join('\n'), /1\. One\n.*2\. Two/);
  assert.equal(w.asked[1], 'Which one has ylarena.online? Type its number: ');
  for (const { args, env } of w.commands.slice(1)) assert.equal(env.CLOUDFLARE_ACCOUNT_ID, 'a2', args.join(' '));

  const forLink = world({ accounts, answers: ['2'] });
  await link('his', forLink.tools);
  assert.deepEqual(forLink.commands.map(({ args, env }) => [args[0], env.CLOUDFLARE_ACCOUNT_ID]), [['whoami', undefined], ['d1', 'a2']]);

  for (const answer of ['', '0', '3', 'Two']) {
    const lost = world({ accounts, answers: ['yes', answer] });
    await stops(online(lost.tools), /Nothing was changed/);
    assert.deepEqual(lost.lines(), ['whoami --json']);
  }

  // A key made for one account only may not be allowed to see which one that is. Wrangler knows.
  const unnamed = world({ accounts: [] });
  await online(unnamed.tools);
  for (const { args, env } of unnamed.commands) assert.deepEqual(env, {}, args.join(' '));
});

test('waits until the address shows the new site', async () => {
  const w = world({ sees: [oldSite, oldSite, { url: '', text: '' }, newSite] });
  let waiting = false;
  const { look } = w.tools;
  w.tools.look = async () => { assert.equal(waiting, false, 'looks again before the pause is over'); return look(); };
  w.tools.pause = async () => { waiting = true; await new Promise(setImmediate); waiting = false; };
  await online(w.tools);
  assert.doesNotMatch(w.said.join('\n'), /few minutes/);
  assert.equal(isOurs(newSite), true);
  assert.equal(isOurs(oldSite), false);

  const slow = world({ sees: [oldSite] });
  await online(slow.tools);
  assert.match(slow.said.join('\n'), /still shows something else.*few minutes/s);
  assert.equal(slow.links().length, 2);
});

test('says so when Cloudflare Access stands in front of the address', async () => {
  const w = world({ sees: [{ url: 'https://team.cloudflareaccess.com/cdn-cgi/access/login', text: 'Get a code' }] });
  await online(w.tools);
  assert.match(w.said.join('\n'), /Cloudflare Access/);
  assert.equal(w.links().length, 2);
});
