// Packs the site for Cloudflare's dashboard: the folder upload/, which can be dropped there as it is.
// What goes in there could be read by anyone if it ended up in the wrong place, so the books are sealed.
// What opens them, and the set-up links, stay in private/. See src/upload.js for the other half.

import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { buildSync } from 'esbuild';
import { fingerprint, PEOPLE, SITE, Stop } from './cloudflare.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

const secret = () => randomBytes(32).toString('base64url');
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/** What src/seal.js opens. */
function seal(key, about, data) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'base64url'), iv).setAAD(Buffer.from(about));
  return Buffer.concat([iv, cipher.update(data), cipher.final(), cipher.getAuthTag()]).toString('base64');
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

/** npm run pack */
export function pack({ folder, print, target = join(root, 'upload') }) {
  const books = {};
  for (const who of PEOPLE) {
    const path = join(folder, `${who}.json`);
    if (!existsSync(path)) throw new Stop(`private/${who}.json is missing. It’s in the zip and not on GitHub, so run this in\nthe folder that came from the zip.`);
    books[who] = JSON.parse(readFileSync(path, 'utf8'));
  }
  // The same keys every time, so that a newer version opens the books without new links.
  const kept = join(folder, 'keys.json');
  if (!existsSync(kept)) writeFileSync(kept, `${JSON.stringify(newKeys(), null, 2)}\n`);
  const keys = JSON.parse(readFileSync(kept, 'utf8'));

  rmSync(target, { recursive: true, force: true });
  mkdirSync(target);
  writeFileSync(join(target, '_worker.js'), build(contentsOf({ books, keys })));
  writeFileSync(join(target, 'index.html'), WRONG_PLACE);
  writeFileSync(join(folder, 'set-up-links.txt'), `${PEOPLE.map((who) => `${who}180: ${SITE}/start#${keys[who]}`).join('\n')}

Whoever opens one of these chooses the password for that book, so send it to nobody
else. Each one works until that person has a password.
`);
  print(`The folder upload/ is ready for the Cloudflare dashboard. START-HERE.md says how.
The two set-up links are in private/set-up-links.txt.

Never upload anything else from here: private/ has the books and what opens them.`);
}
