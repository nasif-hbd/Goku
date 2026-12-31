// The site has three looks, and every device chooses its own. A look is a set of pages with the same names. What they
// say about a day, what is saved, and who can read it is the same in all of them.

import * as coffee from './coffee/index.js';
import * as dahlia from './dahlia/index.js';
import { chosen } from './http.js';
import * as garden from './pages/index.js';

/** The looks that can be chosen instead of the first, by their names in src/http.js. */
const OTHERS = { dahlia, coffee };

/** The pages in the look that this device has chosen. */
export const pagesFor = (request) => OTHERS[chosen(request).find((name) => name in OTHERS)] ?? garden;
