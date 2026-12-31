// The site has four looks, and every device chooses its own. A look is a set of pages with the same names. What they
// say about a day, what is saved, and who can read it is the same in all of them.

import * as coffee from './coffee/index.js';
import * as dahlia from './dahlia/index.js';
import { lookName } from './http.js';
import * as garden from './pages/index.js';
import * as pine from './pine/index.js';

/** By their names in src/http.js. */
const LOOKS = { pine, garden, dahlia, coffee };

/** The pages in the look that this device has chosen. */
export const pagesFor = (request) => LOOKS[lookName(request)];
