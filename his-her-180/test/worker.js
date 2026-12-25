// The site with a clock that tests can set, and a few back doors for looking at its records.
// Only for tests: src/index.js is the one that goes online.

import { createApp } from '../src/app.js';
import { marks, note, notes, openFlowers, written } from '../src/records.js';

/** What the app that was at this address before had as its sw.js, in short. */
const SW_BEFORE = "self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('push', () => {});";

export function testWorker(books) {
  let ms = 0;
  let slow = 0;
  let before = false;
  const app = createApp({ books, now: () => ms });

  async function fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/__now') {
      ms = Number(url.searchParams.get('ms'));
      return new Response('ok');
    }
    if (url.pathname === '/__read') {
      const { who, page } = Object.fromEntries(url.searchParams);
      const open = await openFlowers(env);
      return Response.json({
        marks: Object.fromEntries(await marks(env, who)),
        notes: await notes(env, who, await written(env, who)),
        note: page && await note(env, who, page),
        open: { his: open.his && [...open.his], her: open.her && [...open.her] },
      });
    }
    // The rest is for test/site.js.
    if (url.pathname === '/__sql') {
      const { text, values } = await request.json();
      return Response.json((await env.DB.prepare(text).bind(...values).all()).results);
    }
    if (url.pathname === '/__slow') {
      slow = Number(url.searchParams.get('ms'));
      return new Response('ok');
    }
    if (url.pathname === '/__before') {
      before = url.searchParams.get('on') === '1';
      return new Response('ok');
    }
    if (url.pathname === '/sw.js') {
      return before ? new Response(SW_BEFORE, { headers: { 'Content-Type': 'text/javascript' } }) : env.ASSETS.fetch(request);
    }
    const response = await app.fetch(request, env);
    if (slow && url.pathname.startsWith('/api/')) await new Promise((next) => setTimeout(next, slow));
    return response;
  }
  return { fetch };
}
