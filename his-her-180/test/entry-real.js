// What test/books.test.js runs: the site with the real books.

import her from '../private/her.json';
import his from '../private/his.json';
import { testWorker } from './worker.js';

export default testWorker({ his, her });
