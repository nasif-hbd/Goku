import { days } from '../calendar.js';

/** The flowers, for the page that shows them side by side. `both` has { done, course } of each, or null. */
export const pictures = ({ drawing: { flower } }, both) => Object.fromEntries(['his', 'her'].map((who) => [who,
  both[who] && flower({ who, done: both[who].done, current: both[who].course.current, again: who === 'her' && Boolean(both.his), label: `${who}180, ${both[who].done.size} ${days(both[who].done.size)} coloured in` })]));
