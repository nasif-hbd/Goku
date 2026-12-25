// The site with a made-up book and a clock that tests can set. Only for tests.

import { createApp } from '../src/app.js';
import { marks, note, notes, openFlowers } from '../src/records.js';
import { books } from './fixture.js';

let ms = 0;
const app = createApp({ books, now: () => ms });

export default {
  async fetch(request, env) {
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
        notes: await notes(env, who),
        note: page && await note(env, who, page),
        open: { his: open.his && [...open.his], her: open.her && [...open.her] },
      });
    }
    return app.fetch(request, env);
  },
};
