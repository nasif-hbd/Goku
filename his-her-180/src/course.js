// Each person's own way through the 180 days: the day they started on, and the pauses in which their days stand still.
// src/pace.js is where they change that.
//
// Two kinds of numbers are days here. A plan's day is what the book calls Day 1 to Day 180. A real day is one of the
// calendar, counted from 1 January 2027 as in src/calendar.js. Without a pause and with a start on that date they are
// the same, as in the printed books.

import { DAYS, dateOf, today, weekDays } from './calendar.js';

/** The Day 1 of everyone who hasn't chosen another: Friday 15 January 2027. The book's weeks begin on a Friday too. */
export const FIRST_DAY = 15;

/**
 * Where somebody is at this moment. `mine` is what src/pace.js keeps, { start, pauses }, or null for somebody who hasn't
 * chosen anything yet.
 *
 *   start     the real day of their Day 1
 *   reached   how many of the days have come: 0 or less before Day 1, above 180 afterwards. In a pause it stands still
 *   current   the day that is today, or null before Day 1, in a pause and after Day 180
 *   paused    { from, to, next } in a pause: from and to are real days, and next is the day that waits
 *   coming    the same for a pause that begins tomorrow
 *   dateOf    the date of a day. For one that is still to come it's the date without another pause
 */
export function courseOf(mine, now) {
  const real = today(now);
  const { start = FIRST_DAY, pauses = [] } = mine ?? {};
  // Nobody knows how long a pause without an end will be. It is at least today, or the day on which it begins.
  const known = pauses.map(([from, to]) => [from, to ?? Math.max(from, real) + 1]);

  const realDay = (day) => known.reduce((on, [from, to]) => (on >= from ? on + to - from : on), start + day - 1);
  const lost = known.reduce((sum, [from, to]) => sum + Math.max(0, Math.min(to, real + 1) - from), 0);
  const reached = real - start + 1 - lost;
  const last = pauses.at(-1);
  const pause = last && (last[1] === null || last[1] > real) ? { from: last[0], to: last[1], next: reached + 1 } : null;
  const paused = pause && pause.from <= real ? pause : null;
  return {
    real, start, pauses, reached, realDay,
    current: !paused && reached >= 1 && reached <= DAYS ? reached : null,
    paused,
    coming: paused ? null : pause,
    dateOf: (day) => dateOf(realDay(day)),
  };
}

/** What a row of the table `courses` says, or null for somebody who has none. */
export const startOf = ({ start, pauses }) => (start === null ? null : { start, pauses: JSON.parse(pauses) });

/** "8 to 14 January", or "29 January to 4 February": the dates from one day to another, as the books write them. */
export function datesOf(course, from, to) {
  const [a, b] = [course.dateOf(from), course.dateOf(to)];
  return `${a.date}${a.month === b.month ? '' : ` ${a.month}`} to ${b.date} ${b.month}`;
}
export const weekDates = (course, week) => datesOf(course, weekDays(week)[0], weekDays(week).at(-1));

/** "Day 3, Sunday 10 January", or what else to say while no day is open. */
export const dateLine = ({ current, dateOf: dated }, otherwise) => (current === null ? otherwise : `Day ${current}, ${dated(current).long}`);

// The books name dates and weekdays of their own. Where somebody has other ones, their pages say so.

export const asPrinted = (course, day) => (course.realDay(day) === day ? null : `In the book, Day ${day} is ${dateOf(day).long}.`);

export function weekAsPrinted(course, week) {
  const all = weekDays(week);
  if (all.every((day) => course.realDay(day) === day)) return null;
  const own = all.every((day) => course.dateOf(day).weekday === dateOf(day).weekday);
  const [from, to] = [all[0], all.at(-1)].map(dateOf);
  return `In the book, Week ${week} is ${from.date}${from.month === to.month ? '' : ` ${from.month}`} to ${to.date} ${to.month}${own ? '.'
    : `, and begins on a ${from.weekday}. Yours begins on a ${course.dateOf(all[0]).weekday}, so a weekday it names is another one for you.`}`;
}
