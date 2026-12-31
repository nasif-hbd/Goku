// Counting for the period tracker. Days are those of the book, so Day 1 is 1 January 2027, 0 is the day before it, and
// so on, as far back as somebody remembers. Nothing here knows about pages or about how it's kept.

/** What the drawer `cycle` has in it: when periods began and ended, what was written down about days, and usual lengths. */
export const EMPTY = { periods: [], days: {}, usual: 28, long: 5 };

/** What can be written down about a day. Of the first two one at a time, of the last as many as there are. */
export const ABOUT = {
  flow: { ask: 'Flow', values: { spotting: 'Spotting', light: 'Light', medium: 'Medium', heavy: 'Heavy' } },
  pain: { ask: 'Pain', values: { none: 'None', mild: 'Mild', medium: 'Medium', strong: 'Strong' } },
  signs: { ask: 'Also', values: { headache: 'Headache', tired: 'Tired', bloated: 'Bloated', skin: 'Spots', tender: 'Sore breasts', back: 'Sore back', moody: 'Up and down' } },
};

export const FIRST = -365; // about a year before the book begins
export const LONGEST = 15; // days that a period can have. One without an end counts as over after that.
export const USUAL = [15, 60]; // days from one start to the next that count as a cycle
const LAST = 6; // cycles that an estimate is made from

const sorted = (periods) => periods.toSorted((a, b) => a.start - b.start);
/** The last day on which a period can still be going on. */
const until = ({ start, end }) => end ?? start + LONGEST - 1;

/** The period that is going on on this day, if one is. */
export const periodOn = (periods, day) => periods.find((one) => one.start <= day && day <= until(one)) ?? null;

/** What to expect after the last start: { day, from, to, known }. `known` is how many of her own cycles it goes by. */
function expected({ periods, usual }) {
  const starts = sorted(periods).map(({ start }) => start);
  if (!starts.length) return null;
  const lengths = starts.slice(1).map((start, i) => start - starts[i]).filter((length) => length >= USUAL[0] && length <= USUAL[1]).slice(-LAST);
  const some = lengths.length ? lengths : [usual];
  const last = starts.at(-1);
  return {
    day: last + Math.round(some.reduce((sum, length) => sum + length, 0) / some.length),
    from: last + Math.min(...some), to: last + Math.max(...some), known: lengths.length,
  };
}

/** How things stand on a day, by what had begun until then: { day, period, next }. `day` is the day of the cycle. */
export function stateOf(cycle, on) {
  const periods = sorted(cycle.periods.filter(({ start }) => start <= on));
  const last = periods.at(-1);
  return { day: last ? on - last.start + 1 : null, period: periodOn(periods, on), next: expected({ ...cycle, periods }) };
}

/** All periods, the last one first, each with the days since the one before: { start, end, after }. */
export const history = ({ periods }) => sorted(periods).map((one, i, all) => ({ ...one, after: i > 0 ? one.start - all[i - 1].start : null })).reverse();

// Each of these returns what is to be kept instead, or a status if that can't be.

const without = (periods, start) => periods.filter((one) => one.start !== start);
const put = (cycle, periods) => ({ ...cycle, periods: sorted(periods) });

/** Whether a period is on days that another one has. One without an end has only its first day and those until it was given up. */
const clashes = (periods, { start, end }) => periods.some((one) => one.start <= (end ?? start) && start <= until(one));

export function begin(cycle, day, on) {
  if (!on) return put(cycle, without(cycle.periods, day));
  if (cycle.periods.some(({ start }) => start === day)) return cycle;
  return clashes(cycle.periods, { start: day }) ? 409 : put(cycle, [...cycle.periods, { start: day }]);
}

export function finish(cycle, day, on) {
  const one = periodOn(cycle.periods, day);
  if (!one) return on ? 400 : cycle;
  if (!on && one.end !== day) return cycle;
  return put(cycle, [...without(cycle.periods, one.start), on ? { start: one.start, end: day } : { start: one.start }]);
}

/** Writes down a whole period. One that began on the same day is replaced. */
export function add(cycle, start, end) {
  const others = without(cycle.periods, start);
  const one = end === undefined ? { start } : { start, end };
  return clashes(others, one) ? 409 : put(cycle, [...others, one]);
}

/** Writes down something about a day. `value` is nothing to take it back, and a sign comes with whether it's there. */
export function note({ days, ...cycle }, day, what, value, on) {
  const mine = { ...days[day] };
  if (what === 'signs') mine.signs = [...(mine.signs ?? []).filter((sign) => sign !== value), ...(on ? [value] : [])];
  else mine[what] = value;
  if (!mine.signs?.length) delete mine.signs;
  if (mine[what] === null) delete mine[what];
  const { [day]: _, ...others } = days;
  return { ...cycle, days: Object.keys(mine).length ? { ...others, [day]: mine } : others };
}

/** What was answered to the questions that her book had before: days on which one began, and answers by day. */
export function fromBefore(starts, answers) {
  const [flow, pain] = [['light', 'medium', 'heavy'], ['none', 'mild', 'medium', 'strong']];
  let cycle = EMPTY;
  for (const day of starts) {
    const next = begin(cycle, day, true);
    if (typeof next !== 'number') cycle = next; // said on two days in a row, it was one period
  }
  for (const [day, mine] of answers) {
    if (flow[mine?.flow]) cycle = note(cycle, day, 'flow', flow[mine.flow]);
    if (pain[mine?.pain]) cycle = note(cycle, day, 'pain', pain[mine.pain]);
  }
  return cycle;
}
