// A person's own things about a day: water, how they feel, their rituals, and the private questions that a book can have.
// Every request that changes one of them gets that part of the page back, and public/daily.js puts it in its place.

import { DAYS } from './calendar.js';
import { answersPart, moodPart, ritualsPart, waterPart } from './daily-parts.js';
import { change, drawers } from './drawers.js';
import { lookName, reply } from './http.js';
import { MOODS, PLAN, TIMES } from './plan.js';

const GLASSES = 60; // in one day
const RITUALS = 30; // on one day
const LONGEST_RITUAL = 120;

const ID = /^[\w-]{1,24}$/;
const isId = (value) => typeof value === 'string' && ID.test(value);
const isWhole = (value, from, to) => Number.isInteger(value) && value >= from && value <= to;
/** What somebody can drink at once, in ml. */
export const isAmount = (ml) => isWhole(ml, 1, 1500);

/** What is in the drawer of a day that has one. All of it can be missing. */
const NOTHING = { water: [], mood: null, done: [], answers: {} };

/** The rituals that a person has on this day. */
const ritualsOn = (all, day) => all.filter(({ from, to }) => from <= day && (to === undefined || day < to));

/** Everything about one day: { day, real, plan, water, mood, rituals, done, answers, since, locked }. */
export async function dailyOf({ env, me: { who }, course, book }, day) {
  const [mine, plan, rituals, since] = await drawers(env, who, [`day-${day}`, 'plan', 'rituals', 'since']);
  return {
    day,
    real: course.realDay(day),
    ...NOTHING, ...mine.value,
    plan: { ...PLAN, ...plan.value },
    rituals: ritualsOn(rituals.value ?? [], day),
    since: since.value ?? {},
    questions: book?.questions,
    locked: { water: mine.locked, mood: mine.locked, rituals: mine.locked || rituals.locked, answers: mine.locked || since.locked },
  };
}

const PARTS = { water: waterPart, mood: moodPart, rituals: ritualsPart, answers: answersPart };

/** The parts of a day's page, as `look` has them: { water, mood, rituals, answers }, and this person's `plan`. The last one is nothing in a book without questions. */
export async function dailyParts(context, day, look) {
  const mine = await dailyOf(context, day);
  return { plan: mine.plan, ...Object.fromEntries(Object.entries(PARTS).map(([name, make]) => [name, make({ ...mine, now: context.now }, look)])) };
}

/**
 * Wraps what a request does. It has to be about a day that has begun; without one it's about today. `act` changes
 * something and returns the status of that, and the answer is the part of the page that shows it.
 */
const about = (part, act) => async (context) => {
  const { request, env, now, body, me, bookOf, course } = context;
  const day = body?.day === undefined ? course.current ?? 0 : body.day;
  if (body?.day !== undefined && !isWhole(day, 1, DAYS)) return reply(400);
  const all = { ...context, day, book: await bookOf(env, me.who) };
  const run = act(all);
  if (typeof run === 'number') return reply(run);
  if (day < 1 || day > course.reached) return reply(403);
  const { status } = await run();
  if (status !== 200) return reply(status);
  const mine = await dailyOf(all, day);
  return reply(200, { html: String(PARTS[part]({ ...mine, now, large: body.large === true }, lookName(request))) });
};

/** Changes what is in a day's drawer. One that has nothing in it any more is emptied. */
const changeDay = ({ env, me, day }, act) => change(env, me.who, `day-${day}`, (value) => {
  const next = act({ ...NOTHING, ...value });
  return JSON.stringify(next) === JSON.stringify(NOTHING) ? null : next;
});

/** Writes down a glass, unless this one is there already. Without an amount it's as large as this person's glass. */
export async function addWater(context, { id, ml }) {
  const { env, now, me } = context;
  const [plan] = ml === undefined ? await drawers(env, me.who, ['plan']) : [];
  return changeDay(context, (mine) => {
    if (mine.water.some((glass) => glass.id === id)) return mine; // the same tap, whose answer got lost
    if (mine.water.length >= GLASSES) return 409;
    return { ...mine, water: [...mine.water, { id, ml: ml ?? plan.value?.glass ?? PLAN.glass, at: now }] };
  });
}

const water = about('water', (context) => {
  const { id, on, ml } = context.body;
  if (!isId(id) || typeof on !== 'boolean' || (ml !== undefined && !isAmount(ml))) return 400;
  return () => (on ? addWater(context, { id, ml })
    : changeDay(context, (mine) => ({ ...mine, water: mine.water.filter((glass) => glass.id !== id) })));
});

const mood = about('mood', (context) => {
  const { mood: name } = context.body;
  if (name !== null && !Object.hasOwn(MOODS, String(name))) return 400;
  return () => changeDay(context, (mine) => ({ ...mine, mood: name }));
});

/** Ticks one of the rituals of a day, or takes that back. */
export async function tickRitual(context, id, on) {
  const { env, me, day } = context;
  const [{ value }] = await drawers(env, me.who, ['rituals']);
  if (!ritualsOn(value ?? [], day).some((one) => one.id === id)) return { status: 404 };
  return changeDay(context, (mine) => ({ ...mine, done: [...mine.done.filter((other) => other !== id), ...(on ? [id] : [])] }));
}

const ritual = about('rituals', (context) => {
  const { id, on } = context.body;
  if (!isId(id) || typeof on !== 'boolean') return 400;
  return () => tickRitual(context, id, on);
});

/** Adds one to the list from this day on, takes one away from this day on, or brings it back. */
export function changeRituals({ env, me, day }, { add, remove, back }) {
  return change(env, me.who, 'rituals', (value) => {
    const all = value ?? [];
    if (add) {
      if (all.some(({ id }) => id === add.id)) return all; // the same tap, whose answer got lost
      if (all.filter(({ to }) => to === undefined).length >= RITUALS) return 409;
      return [...all, { id: add.id, title: add.title.trim(), time: add.time, from: day }];
    }
    const one = all.find(({ id }) => id === (remove ?? back));
    if (!one) return 404;
    return all.map((other) => {
      if (other !== one) return other;
      const { to, ...rest } = one;
      return remove ? { ...rest, to: day } : rest;
    });
  });
}

/** True for a ritual as somebody can add it. */
export const isRitual = (add) => isId(add?.id) && typeof add.title === 'string' && add.title.trim() !== ''
  && add.title.length <= LONGEST_RITUAL && Object.hasOwn(TIMES, String(add.time));

const rituals = about('rituals', (context) => {
  const { add, remove, back } = context.body;
  if (!(isRitual(add) || isId(remove) || isId(back))) return 400;
  return () => changeRituals(context, { add: isRitual(add) ? add : undefined, remove, back });
});

/** Answers one of the private questions. Some count the days since the last time. */
const answer = about('answers', (context) => {
  const { env, body: { question, answer: number }, me, day, book } = context;
  const asked = book.questions?.list.find(({ id }) => id === question);
  if (!asked || (number !== null && !isWhole(number, 0, asked.answers.length - 1))) return 400;
  return async () => {
    if (asked.since) {
      const counted = await change(env, me.who, 'since', (value) => {
        const others = (value?.[question] ?? []).filter((other) => other !== day);
        return { ...value, [question]: number === null ? others : [...others, day].sort((a, b) => a - b) };
      });
      if (counted.status !== 200) return counted;
    }
    return changeDay(context, ({ answers: { [question]: _, ...answers }, ...mine }) =>
      ({ ...mine, answers: number === null ? answers : { ...answers, [question]: number } }));
  };
});

/** Requests that need a login; handlers get it as `me`. */
export const members = {
  '/api/water': water, '/api/mood': mood, '/api/ritual': ritual, '/api/rituals': rituals, '/api/answer': answer,
};
