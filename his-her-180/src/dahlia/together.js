import { dahlia } from './petals.js';

/** One flower for both: the half of somebody who isn't sharing is only an outline. `done` has the coloured days of each, or null. */
export const pictures = (done, today) => ({ both: dahlia({ ...done, today, again: true }) });
