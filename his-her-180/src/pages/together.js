import { days } from '../calendar.js';
import { flower } from '../flower.js';

/** Both flowers, for the page that shows them side by side. `done` has the coloured days of each, or null. */
export const pictures = (done, today) => Object.fromEntries(['his', 'her'].map((who) => [who,
  done[who] && flower({ who, done: done[who], today, label: `${who}180, ${done[who].size} ${days(done[who].size)} coloured in` })]));
