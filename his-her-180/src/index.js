// The site, with the real books and the real clock.

import her from '../private/her.json';
import his from '../private/his.json';
import { createApp } from './app.js';

const books = { his, her };

export default createApp({ bookOf: (env, who) => books[who], site: 'https://180.ylarena.online' });
