// Decides what answers a request.

import * as accounts from './accounts.js';
import { reply } from './http.js';
import * as records from './records.js';

const OPEN = new Map(Object.entries(accounts.open));
const MEMBERS = new Map(Object.entries({ ...accounts.members, ...records.members }));
const LARGEST_BODY = 50_000;

/** `books` is { his, her } in the format of tools/README.md; `now` returns milliseconds. */
export function createApp({ books, now = Date.now }) {
  async function api(request, env, url) {
    const handler = OPEN.get(url.pathname) ?? MEMBERS.get(url.pathname);
    if (!handler || request.method !== 'POST') return reply(404);
    // Browsers name the site a request comes from, so another site can't act for a logged-in person.
    if (request.headers.get('Origin') !== url.origin) return reply(403);
    if (Number(request.headers.get('Content-Length')) > LARGEST_BODY) return reply(413);
    const time = now();
    const me = await accounts.session(request, env, time);
    if (!me && MEMBERS.has(url.pathname)) return reply(401);
    const body = await request.json().catch(() => null);
    return handler({ request, env, now: time, body, me, books });
  }

  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (url.pathname.startsWith('/api/')) return api(request, env, url);
      return new Response('Not found', { status: 404 });
    },
  };
}
