// The site as one file, to upload in Cloudflare's dashboard. scripts/upload.mjs makes it.
//
// Nobody types commands there or keeps secrets, and whatever is uploaded could be handed out by mistake. So
// the file has the books only sealed, and nothing in it opens them. Two set-up links do that: they go to the
// two people, not into the file. The first one that is opened hands the site the key, which it keeps in its
// database, together with a key for the notes that it makes by itself.

import { digest } from './accounts.js';
import { createApp } from './app.js';
import { createAssets } from './assets.js';
import { ownDatabase } from './database.js';
import { fileAt } from './files.js';
import { guarded, reply, show } from './http.js';
import { pagesFor } from './looks.js';
import { broken, elsewhere, noDatabase } from './messages.js';
import { unseal } from './seal.js';

const LINK_LASTS = 14 * 86_400_000;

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
export function createUpload({ site, zip, print, files, books, links, migrations }, { now = Date.now } = {}) {
  const assets = createAssets(files);
  // What this copy of the site has found out already. Cloudflare starts new ones whenever it likes.
  let own = null;
  const open = {};

  /** The site's own database and the key for the notes in it, or { others } if there's none for it. */
  async function records(env) {
    if (!own) {
      const { name, others } = await ownDatabase(env, migrations);
      if (!name) return { others };
      own = { name, key: await noteKey(env[name]) };
    }
    return { DB: env[own.name], NOTE_KEY: own.key };
  }

  async function bookOf(env, who) {
    if (!open[who]) {
      const key = await kept(env.DB, books.id);
      if (!key) return null;
      open[who] = await unpacked(await unseal(key, `${who} book`, books[who]));
    }
    return open[who];
  }

  async function onLink(env, token) {
    const id = await digest(token);
    await env.DB.batch([
      // Links that were made in the database's console, as START-HERE.md says. The newest ends the ones before it.
      env.DB.prepare(`DELETE FROM links WHERE EXISTS (SELECT 1 FROM links AS newer
                      WHERE newer.who = links.who AND newer.digest LIKE 'new-%' AND newer.expires_at > links.expires_at)`),
      // Only this is kept of one that has been opened.
      env.DB.prepare("UPDATE links SET digest = ?1 WHERE digest = 'new-' || ?2").bind(id, token),
    ]);
    if (Object.hasOwn(links, id)) {
      const { who, sealed } = links[id];
      const key = new TextDecoder().decode(await unseal(token, `${who} link`, sealed));
      await env.DB.batch([
        // Good until its person has a password. After that it only counts for whoever is first to open the books.
        env.DB.prepare(`INSERT INTO links (digest, who, expires_at) SELECT ?1, ?2, ?3
                        WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE who = ?2) OR NOT EXISTS (SELECT 1 FROM keys WHERE name = ?4)
                        ON CONFLICT (digest) DO UPDATE SET expires_at = excluded.expires_at`)
          .bind(id, who, now() + LINK_LASTS, books.id),
        env.DB.prepare('INSERT INTO keys (name, value) VALUES (?, ?) ON CONFLICT DO NOTHING').bind(books.id, key),
      ]);
    }
    // Any other link has to wait until the books are open.
    return await kept(env.DB, books.id) !== null;
  }

  const app = createApp({ bookOf, now, onLink, zip });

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
      if (url.host !== new URL(site).host && !['localhost', '127.0.0.1'].includes(url.hostname)) {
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
