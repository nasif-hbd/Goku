// Both books start on Friday 1 January 2027 and last 180 days. Here a day is one of the calendar, counted from there.
// Which of the book's days that is for somebody is in src/course.js.
// "Today" follows Bangladesh, which is always six hours ahead of UTC.

export const DAYS = 180;
export const WEEKS = 26;
export const PHOTO_DAYS = [1, 30, 60, 90, 120, 150, 180];
/** The parts of the flower, in the order in which it grows: thirty days each. */
export const CHAPTERS = ['The stem', 'The leaves', 'The first petal', 'The second petal', 'The third petal', 'The fourth petal']
  .map((name, i) => ({ name, first: i * 30 + 1, last: i * 30 + 30 }));

const DAY_MS = 86_400_000;
export const BANGLADESH_MS = 6 * 3_600_000;
const DAY_ONE = Date.UTC(2027, 0, 1);

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

/** The day at this moment. 1 is 1 January 2027, and the days before it have 0 and less. */
export function today(ms) {
  return Math.floor((ms + BANGLADESH_MS - DAY_ONE) / DAY_MS) + 1;
}

/** The moment at which a day begins in Bangladesh. */
export const startOfDay = (day) => DAY_ONE + (day - 1) * DAY_MS - BANGLADESH_MS;

export function dateOf(day) {
  const d = new Date(DAY_ONE + (day - 1) * DAY_MS);
  const weekday = WEEKDAYS[d.getUTCDay()];
  const date = d.getUTCDate();
  const month = MONTHS[d.getUTCMonth()];
  return { weekday, date, month, year: d.getUTCFullYear(), short: weekday.slice(0, 3), long: `${weekday} ${date} ${month}` };
}

/** The date in Bangladesh at this moment, as in 2027-01-10. */
export const isoDate = (ms) => new Date(ms + BANGLADESH_MS).toISOString().slice(0, 10);

/** The day of a date like 2027-01-10, or null if there is no such date. */
export function dayOf(date) {
  const ms = typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) ? Date.parse(date) : NaN;
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date) return null; // some make 1 March of 29 February
  return Math.round((ms - DAY_ONE) / DAY_MS) + 1;
}

/** The word that goes with a number of days. */
export const days = (n) => (n === 1 ? 'day' : 'days');

// How a day looks and is called. `now` says where somebody is, as src/course.js has it, and which days are `done`.

/** What a link to a day says to someone who can't see it. The part about the colour comes last: public/record.js changes it. */
export const saysOf = (day, now) => `Day ${day}${moreOf(day, now)}`;
/** Only what is special about it: ", today, photo day, coloured in". */
export const moreOf = (day, { current, done }) =>
  [day === current && ', today', PHOTO_DAYS.includes(day) && ', photo day', done.has(day) && ', coloured in'].filter(Boolean).join('');

/**
 * What a day looks like, as names for the style. On a day's own page that day is "here", and public/record.js colours it
 * in or not. Everywhere else today is the one that stands out.
 */
export const lookOf = (day, { reached, current, done, here }) => [
  day > reached ? 'later' : 'off', PHOTO_DAYS.includes(day) && 'photo', day === (here ?? current) && (here ? 'here' : 'now'), done.has(day) && 'on',
].filter(Boolean).join(' ');

export function weekOf(day) {
  return Math.ceil(day / 7);
}

export function weekDays(week) {
  const first = (week - 1) * 7 + 1;
  return Array.from({ length: Math.min(7, DAYS - first + 1) }, (_, i) => first + i);
}
