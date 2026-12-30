// The site has two looks, and every device chooses its own. A look is a set of pages with the same names. What they
// say about a day, what is saved, and who can read it is the same in both.

import * as dahlia from './dahlia/index.js';
import { chosen } from './http.js';
import * as garden from './pages/index.js';

/** The pages in the look that this device has chosen. */
export const pagesFor = (request) => (chosen(request).includes('dahlia') ? dahlia : garden);
