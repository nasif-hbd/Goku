import { days } from '../calendar.js';
import { flower } from '../flower.js';

/** Both flowers, for the page that shows them side by side. `both` has { done, course } of each, or null. */
export const pictures = (both) => Object.fromEntries(['his', 'her'].map((who) => [who,
  both[who] && flower({ who, done: both[who].done, current: both[who].course.current, label: `${who}180, ${both[who].done.size} ${days(both[who].done.size)} coloured in` })]));
