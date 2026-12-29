// Packs the site for Cloudflare's dashboard: one zip, which can be dropped there as it is.
// Its files could be read by anyone if they ended up in the wrong place, so the books in them are sealed. What
// opens them is only in the two set-up links, and those stand in the zip's list of files, as a comment. Whoever
// unpacks a zip gets its files and nothing of that list, and only files are put online. The login page finds the
// links in the zip again, see public/account.js. src/upload.js is what runs there.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { buildSync } from 'esbuild';
import { fingerprint, PEOPLE, SITE, Stop } from './cloudflare.mjs';
import { unzip, zip } from './zip.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

/** What the zip is called. The login page asks for it by this name. */
const ZIP = 'his-her-180-site.zip';

const secret = () => randomBytes(32).toString('base64url');
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/** What src/seal.js opens. */
function seal(key, about, data) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'base64url'), iv).setAAD(Buffer.from(about));
  return Buffer.concat([iv, cipher.update(data), cipher.final(), cipher.getAuthTag()]).toString('base64');
}

/** What seal() has sealed. Throws if it wasn't with this key, or was about something else. */
function unseal(key, about, sealed) {
  const bytes = Buffer.from(sealed, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'base64url'), bytes.subarray(0, 12))
    .setAAD(Buffer.from(about)).setAuthTag(bytes.subarray(-16));
  return Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]);
}

const TYPES = {
  '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml',
};

/** Everything in public/, with what Cloudflare sends along with it: its own headers and the ones in public/_headers. */
function files() {
  const folder = join(root, 'public');
  const rules = readFileSync(join(folder, '_headers'), 'utf8').trim().split(/\n(?=\S)/).map((rule) => {
    const [path, ...lines] = rule.trim().split('\n');
    return { path, headers: lines.map((line) => line.trim().split(/:\s*/)) };
  });
  const applies = ({ path }, address) => (path.endsWith('*') ? address.startsWith(path.slice(0, -1)) : address === path);
  const all = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && entry.name !== '_headers');
  return Object.fromEntries(all.map((entry) => {
    const path = join(entry.parentPath, entry.name);
    const address = path.slice(folder.length).replaceAll('\\', '/');
    const data = readFileSync(path);
    if (!TYPES[extname(path)]) throw new Error(`scripts/upload.mjs doesn’t know what kind of file ${address} is`);
    return [address, {
      headers: {
        'Content-Type': TYPES[extname(path)],
        'Cache-Control': 'public, max-age=0, must-revalidate',
        ETag: `"${sha256(data).slice(0, 32)}"`,
        ...Object.fromEntries(rules.filter((rule) => applies(rule, address)).flatMap(({ headers }) => headers)),
      },
      data: data.toString('base64'),
    }];
  }));
}

/** The changes in migrations/, each with its statements. */
const migrations = () => readdirSync(join(root, 'migrations')).sort().map((name) => ({
  name,
  statements: readFileSync(join(root, 'migrations', name), 'utf8').replace(/--.*$/gm, '').split(';').map((sql) => sql.trim()).filter(Boolean),
}));

/** One key for the books, and the secret at the end of each set-up link. */
export const newKeys = () => ({ books: secret(), his: secret(), her: secret() });

/** What src/upload.js works with. Each link opens a copy of the key for the books. */
export const contentsOf = ({ books, keys }) => ({
  site: SITE,
  zip: ZIP,
  print: fingerprint(),
  files: files(),
  books: {
    id: `books ${sha256(keys.books).slice(0, 16)}`,
    ...Object.fromEntries(PEOPLE.map((who) => [who, seal(keys.books, `${who} book`, gzipSync(JSON.stringify(books[who])))])),
  },
  links: Object.fromEntries(PEOPLE.map((who) => [sha256(keys[who]), { who, sealed: seal(keys[who], `${who} link`, keys.books) }])),
  migrations: migrations(),
});

const ENTRY = `import { createUpload } from './src/upload.js';
export default createUpload(contents);`;

/** The site as one file. `entry` is what it runs, where `contents` is what contentsOf() made. */
export function build(contents, entry = ENTRY) {
  const { outputFiles: [{ text }] } = buildSync({
    stdin: { contents: `const contents = ${JSON.stringify(contents)};\n${entry}`, resolveDir: root },
    banner: { js: '// his & her 180, for a Cloudflare Pages project. The books in it are sealed.' },
    bundle: true, write: false, format: 'esm', target: 'es2024',
  });
  return text;
}

/** Only seen where Cloudflare doesn't run _worker.js. */
const WRONG_PLACE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>his &amp; her 180</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
</head>
<body style="max-width: 32em; margin: 3em auto; padding: 0 1.5em; font: 1.1em/1.6 sans-serif">
<main>
<h1>This was uploaded in the wrong place</h1>
<p>It only runs in a Cloudflare Pages project. In the Cloudflare dashboard, open <b>Workers &amp; Pages</b> and the
project that has 180.ylarena.online, choose <b>Create a new deployment</b> and upload it there, to <b>Production</b>.</p>
</main>
</body>
</html>
`;

const linksText = (keys) => `${PEOPLE.map((who) => `${who}180: ${SITE}/start#${keys[who]}`).join('\n')}

Whoever opens one of these links chooses the password for that book. Each works
until that person has a password. Send nobody the other one's link, or this zip.
`;

/** npm run pack: the books and their keys are in `folder`, and the zip goes in `to`. */
export function pack({ folder, print, to = root }) {
  const books = {};
  for (const who of PEOPLE) {
    const path = join(folder, `${who}.json`);
    if (!existsSync(path)) throw new Stop(`private/${who}.json is missing. It’s never on GitHub. This takes it back out of the last\nzip that was made here:\n  npm run unpack -- ${ZIP}`);
    books[who] = JSON.parse(readFileSync(path, 'utf8'));
  }
  // The same keys every time, so that a newer version opens the books without new links.
  const kept = join(folder, 'keys.json');
  if (!existsSync(kept)) writeFileSync(kept, `${JSON.stringify(newKeys(), null, 2)}\n`);
  const keys = JSON.parse(readFileSync(kept, 'utf8'));

  const files = { '_worker.js': build(contentsOf({ books, keys })), 'index.html': WRONG_PLACE };
  writeFileSync(join(to, ZIP), zip(files, { 'index.html': linksText(keys) }));
  print(`${ZIP} is ready for the Cloudflare dashboard. START-HERE.md says how.

The two set-up links are in it as well, so whoever has this zip can open both
books. Keep it to yourselves, and upload nothing else from here.`);
}

/** npm run unpack: makes private/ again out of a zip that pack() has made. */
export function unpack({ zip: bytes, folder, print }) {
  const made = new Map();
  try {
    const { files, comments } = unzip(bytes);
    const tokens = Object.values(comments).join().match(/(?<=\/start#)[\w-]{43}/g);
    // Everything that is sealed is one long word in the file, and only what a key was made for lets it in.
    const sealed = files['_worker.js'].toString().match(/(?<=")[\w+/]{60,}=*(?=")/g);
    const find = (key, about) => {
      for (const word of sealed) {
        try {
          return unseal(key, about, word);
        } catch {
          // Something else.
        }
      }
      return null;
    };
    const keys = { books: null };
    for (const who of PEOPLE) {
      keys[who] = tokens.find((token) => find(token, `${who} link`));
      keys.books = find(keys[who], `${who} link`).toString();
    }
    for (const who of PEOPLE) made.set(`${who}.json`, JSON.parse(gunzipSync(find(keys.books, `${who} book`))));
    made.set('keys.json', keys);
  } catch {
    throw new Stop('This isn’t a zip that npm run pack has made, or it was unpacked and packed again since.\nThen the set-up links that were in it are gone, and nothing else opens the books.');
  }
  for (const name of made.keys()) {
    if (existsSync(join(folder, name))) throw new Stop(`private/${name} is there already. Move it somewhere else first.`);
  }
  mkdirSync(folder, { recursive: true });
  for (const [name, what] of made) writeFileSync(join(folder, name), `${JSON.stringify(what, null, 1)}\n`);
  print('private/ has both books and their keys again. npm run pack makes the next zip.');
}
