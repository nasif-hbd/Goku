// The site with a made-up book and a clock that tests can set. Only for tests.

import { createApp } from '../src/app.js';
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
    return app.fetch(request, env);
  },
};
