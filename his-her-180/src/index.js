// The site, with the real books and the real clock.

import her from '../private/her.json';
import his from '../private/his.json';
import { createApp } from './app.js';

export default createApp({ books: { his, her } });
