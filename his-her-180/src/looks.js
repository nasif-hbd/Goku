// The site has four looks, and every device chooses its own. A look is a set of pages with the same names. What they
// say about a day, what is saved, and who can read it is the same in all of them. Three of them share their pages.

import * as coffee from './coffee/index.js';
import { lookName } from './http.js';
import { lookWith } from './pages/index.js';
import { dahlia, garden, pine } from './skins.js';

/** By their names in src/http.js. */
export const LOOKS = { pine: lookWith(pine), garden: lookWith(garden), dahlia: lookWith(dahlia), coffee };

/** The pages in the look that this device has chosen. */
export const pagesFor = (request) => LOOKS[lookName(request)];
