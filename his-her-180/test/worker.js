// The site with a clock that tests can set, and a few back doors for looking at its records.
// Only for tests: src/index.js is the one that goes online.

import { createApp } from '../src/app.js';
import { marks, note, notes, openFlowers, written } from '../src/records.js';

/** What the app that was at this address before had as its sw.js, in short. */
const SW_BEFORE = "self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('push', () => {});";

/** A database that adds up the rows it reads and writes, which is what Cloudflare's free plan counts. */
function counting(db, rows) {
  const add = (result) => {
    rows.read += result.meta.rows_read;
    rows.written += result.meta.rows_written;
    return result;
  };
  const statement = (real) => ({
    real,
    bind: (...values) => statement(real.bind(...values)),
    all: async () => add(await real.all()),
    run: async () => add(await real.run()),
    async first(column) {
      const [row] = (await this.all()).results;
      return row ? (column ? row[column] : row) : null;
    },
  });
  return {
    prepare: (sql) => statement(db.prepare(sql)),
    batch: async (statements) => (await db.batch(statements.map(({ real }) => real))).map(add),
  };
}

/** `make` gets the clock and returns the site. */
export function withBackDoors(make) {
  const rows = { read: 0, written: 0 };
  let ms = 0;
  let slow = 0;
  let before = false;
  let outside = null;
  const app = make({ now: () => ms });

  async function fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/__now') {
      ms = Number(url.searchParams.get('ms'));
      return new Response('ok');
    }
    if (url.pathname === '/__rows') {
      const response = Response.json(rows);
      Object.assign(rows, { read: 0, written: 0 });
      return response;
    }
    if (url.pathname === '/__read') {
      const { who, page } = Object.fromEntries(url.searchParams);
      const open = await openFlowers(env, Date.now());
      const keyed = { ...env, NOTE_KEY: env.NOTE_KEY ?? await env.DB.prepare("SELECT value FROM keys WHERE name = 'notes'").first('value') };
      return Response.json({
        marks: Object.fromEntries(await marks(env, who)),
        notes: await notes(keyed, who, await written(env, who)),
        note: page && await note(keyed, who, page),
        open: { his: open.his && [...open.his.done], her: open.her && [...open.her.done] },
      });
    }
    // The rest is for test/site.js.
    if (url.pathname === '/__sql') {
      const { text, values } = await request.json();
      return Response.json((await env.DB.prepare(text).bind(...values).all()).results);
    }
    if (url.pathname === '/__clear') {
      // All of it at once, as a save from the test before may still be on its way.
      const tables = ['drawers', 'pushes', 'notes', 'days', 'sessions', 'links', 'attempts', 'devices', 'courses', 'accounts'];
      await env.DB.batch(tables.map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
      return new Response('ok');
    }
    if (url.pathname === '/__slow') {
      slow = Number(url.searchParams.get('ms'));
      return new Response('ok');
    }
    if (url.pathname === '/__outside') {
      // From now on nothing that the site asks others for leaves the test. Returns what it was since the last time.
      const asked = outside?.asked ?? [];
      outside = { asked: [], google: await request.json() };
      globalThis.fetch = async (to, { body }) => {
        const isGoogle = new URL(to).hostname === 'generativelanguage.googleapis.com';
        outside.asked.push({ to: String(to), body: isGoogle ? JSON.parse(body) : [...new Uint8Array(await new Response(body).arrayBuffer())] });
        if (!isGoogle) return new Response(null, { status: 201 });
        return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(outside.google) }] } }] });
      };
      return Response.json(asked);
    }
    if (url.pathname === '/__before') {
      before = url.searchParams.get('on') === '1';
      return new Response('ok');
    }
    if (url.pathname === '/sw.js') {
      if (before) return new Response(SW_BEFORE, { headers: { 'Content-Type': 'text/javascript' } });
      if (env.FILES) return env.ASSETS.fetch(request); // The upload has its files inside.
    }
    const response = await app.fetch(request, { ...env, ...(outside?.google && { GEMINI_API_KEY: 'a key' }), DB: counting(env.DB, rows) });
    if (slow && url.pathname.startsWith('/api/')) await new Promise((next) => setTimeout(next, slow));
    return response;
  }
  return { fetch, scheduled: app.scheduled };
}

export const testWorker = (books) => withBackDoors(({ now }) => createApp({ bookOf: (env, who) => books[who], now, site: 'https://180.ylarena.online' }));
