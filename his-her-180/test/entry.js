// What the tests run: the site with made-up books.

import { books } from './fixture.js';
import { testWorker } from './worker.js';

export default testWorker(books);
