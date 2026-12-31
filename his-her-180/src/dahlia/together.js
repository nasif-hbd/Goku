import { dahlia } from './petals.js';

/** One flower for both: the half of somebody who isn't sharing is only an outline. `both` has { done, course } of each, or null. */
export const pictures = (both) => ({ both: dahlia({ ...both, again: true }) });
