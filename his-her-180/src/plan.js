// What a person can set for themselves: the size of their glass, their goal, when they are reminded to drink, whether the
// companion may know about their days, and what the other person sees: their progress (`together`), and where somebody is
// in their `cycle`. And the names of what can be chosen on a day's page.

/** What everybody begins with. Times are minutes since midnight in Bangladesh, and `times` is how often in between. */
export const PLAN = { glass: 250, goal: 3000, first: 8 * 60, last: 21 * 60 + 30, times: 10, share: false, together: true, cycle: false };

/** How somebody can feel. */
export const MOODS = { low: 'Low', quiet: 'Quiet', okay: 'Okay', good: 'Good', radiant: 'Radiant' };

/** When a ritual has its place. */
export const TIMES = { morning: 'Morning', any: 'Any time', evening: 'Evening' };

/** The smallest and the largest of each. */
export const LIMITS = { glass: [50, 1500], goal: [500, 5000], first: [0, 1439], last: [0, 1439], times: [1, 20] };
