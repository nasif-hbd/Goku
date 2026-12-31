// The site as one file, to upload in Cloudflare's dashboard. scripts/upload.mjs makes it.
//
// Nobody types commands there or keeps secrets, and whatever is uploaded could be handed out by mistake. So the file has
// the books only sealed, and nothing in it opens them. The two passwords do that, which don't stand in it either: the
// first right one that somebody logs in with opens the key of the books. The site keeps that in its database, together
// with a key for the notes that it makes by itself.

import { digest } from './accounts.js';
import { createApp } from './app.js';
import { createAssets } from './assets.js';
import { ownDatabase } from './database.js';
import { fileAt } from './files.js';
import { guarded, reply, show } from './http.js';
import { pagesFor } from './looks.js';
import { broken, elsewhere, noDatabase } from './messages.js';
import { unseal } from './seal.js';

/** A key in the database, or null. */
const kept = (db, name) => db.prepare('SELECT value FROM keys WHERE name = ?').bind(name).first('value');

/** The key for the notes. Made once, and only where there's no note yet that has another one. */
async function noteKey(db) {
  const key = await kept(db, 'notes');
  if (key) return key;
  await db.prepare("INSERT INTO keys (name, value) SELECT 'notes', ? WHERE NOT EXISTS (SELECT 1 FROM notes) ON CONFLICT DO NOTHING")
    .bind(crypto.getRandomValues(new Uint8Array(32)).toBase64({ alphabet: 'base64url', omitPadding: true })).run();
  return kept(db, 'notes');
}

const unpacked = (bytes) => new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();

/** `contents` is what scripts/upload.mjs puts together; `now` returns milliseconds. */
export function createUpload({ site, print, files, books, accounts, migrations }, { now = Date.now } = {}) {
  const assets = createAssets(files);
  // What this copy of the site has found out already. Cloudflare starts new ones whenever it likes.
  let own = null;
  const open = {};

  /**
   * Both can log in from the first visit on, with the passwords that came with this version. As long as nobody has
   * opened its books, no other password could do that, so these replace any from before. From then on they only count
   * for an account that isn't there yet.
   */
  async function makeAccounts(db) {
    const locked = 'NOT EXISTS (SELECT 1 FROM keys WHERE name = ?1)';
    await db.batch([
      db.prepare(`DELETE FROM sessions WHERE ${locked}`).bind(books.id),
      ...Object.entries(accounts).map(([who, { salt, verifier }]) => db.prepare(
        `INSERT INTO accounts (who, salt, verifier) VALUES (?2, ?3, ?4) ON CONFLICT (who) DO UPDATE
         SET salt = excluded.salt, verifier = excluded.verifier WHERE ${locked} AND accounts.verifier <> excluded.verifier`)
        .bind(books.id, who, salt, verifier)),
    ]);
  }

  /** The site's own database and the key for the notes in it, or { others } if there's none for it. */
  async function records(env) {
    if (!own) {
      const { name, others } = await ownDatabase(env, migrations);
      if (!name) return { others };
      await makeAccounts(env[name]);
      own = { name, key: await noteKey(env[name]) };
    }
    return { DB: env[own.name], NOTE_KEY: own.key };
  }

  async function bookOf(env, who) {
    if (!open[who]) {
      const key = await kept(env.DB, books.id);
      if (!key) throw new Error('The key of the books is gone from the database, so everyone has to log in anew.');
      open[who] = await unpacked(await unseal(key, `${who} book`, books[who]));
    }
    return open[who];
  }

  /** Hears of every try at a password. The first right one brings along what opens the books. */
  async function onLogin(env, who, key) {
    if (await kept(env.DB, books.id)) return;
    const found = await unseal(key, `${who} login`, accounts[who].sealed);
    if (!found) return;
    await env.DB.prepare('INSERT INTO keys (name, value) VALUES (?, ?) ON CONFLICT DO NOTHING')
      .bind(books.id, new TextDecoder().decode(found)).run();
  }

  /** For set-up links that were made in the database's console, as START-HERE.md says. They have to wait until the books are open. */
  async function onLink(env, token) {
    await env.DB.batch([
      // The newest ends the ones before it.
      env.DB.prepare(`DELETE FROM links WHERE EXISTS (SELECT 1 FROM links AS newer
                      WHERE newer.who = links.who AND newer.digest LIKE 'new-%' AND newer.expires_at > links.expires_at)`),
      // Only this is kept of one that has been opened.
      env.DB.prepare("UPDATE links SET digest = ?1 WHERE digest = 'new-' || ?2").bind(await digest(token), token),
    ]);
    return await kept(env.DB, books.id) !== null;
  }

  const given = Object.fromEntries(Object.entries(accounts).map(([who, { salt }]) => [who, salt]));
  const app = createApp({ bookOf, now, onLink, onLogin, given });

  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      const mine = { ...env, FILES: print, ASSETS: assets };
      const file = assets.at(request);
      if (file) return file;
      const styled = await fileAt(mine, url);
      if (styled) return guarded(styled);

      const say = (message, status) => guarded(url.pathname.startsWith('/api/') ? reply(status)
        : show(request, mine, pagesFor(request).message(message), status));
      if (url.host !== new URL(site).host && !['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname !== '/clock') {
        return say(elsewhere(site), url.pathname === '/' ? 200 : 404);
      }
      try {
        const { others, ...found } = await records(env);
        if (!found.DB) return say(noDatabase(others), 503);
        const response = await app.fetch(request, { ...mine, ...found });
        if (response.status === 500) own = null; // The database may have been changed from outside.
        return response;
      } catch (error) {
        console.error(error);
        return say(broken, 500);
      }
    },
  };
}
