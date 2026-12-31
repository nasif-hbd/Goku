// What each person records: coloured days, ticks and private notes.

import { DAYS } from './calendar.js';
import { courseOf, startOf } from './course.js';
import { reply } from './http.js';
import { seal, unseal } from './seal.js';

const MARKS = ['done', 'skin', 'move', 'mind'];
export const LONGEST_NOTE = 4000; // as a text box counts them

const asMarks = (row) => Object.fromEntries(MARKS.map((name) => [name, row[name] === 1]));

/** A person's recorded days: Map of day to { done, skin, move, mind }. */
export async function marks(env, who) {
  const { results } = await env.DB.prepare(`SELECT day, ${MARKS} FROM days WHERE who = ? ORDER BY day`).bind(who).all();
  return new Map(results.map((row) => [row.day, asMarks(row)]));
}

/** What a day has where nothing is recorded. */
export const UNMARKED = asMarks({});
/** The coloured ones of a person's recorded days. */
export const doneDays = (all) => new Set([...all].filter(([, mine]) => mine.done).map(([day]) => day));

/** A person's coloured days, where nothing else about them matters. */
export async function coloured(env, who) {
  return new Set(JSON.parse(await env.DB.prepare('SELECT coloured FROM accounts WHERE who = ?').bind(who).first('coloured')));
}

/** Each flower that its owner has switched on, as { done, course }: its coloured days, and where they are. Or null. */
export async function openFlowers(env, now) {
  const { results } = await env.DB.prepare('SELECT who, coloured, start, pauses FROM accounts LEFT JOIN courses USING (who) WHERE flower_open = 1').all();
  const open = { his: null, her: null };
  for (const { who, coloured, ...row } of results) open[who] = { done: new Set(JSON.parse(coloured)), course: courseOf(startOf(row), now) };
  return open;
}

/** How far both are, whoever shows it: { his, her }, each as { done, course }. For the page that only the two of them can open. */
export async function bothOf(env, now) {
  const { results } = await env.DB.prepare('SELECT who, coloured, start, pauses FROM accounts LEFT JOIN courses USING (who)').all();
  const none = { done: new Set(), course: courseOf(null, now) };
  return { his: none, her: none, ...Object.fromEntries(results.map(({ who, coloured, ...row }) =>
    [who, { done: new Set(JSON.parse(coloured)), course: courseOf(startOf(row), now) }])) };
}

/** True if this person shows their flower on the open page. */
export async function flowerIsOn(env, who) {
  return await env.DB.prepare('SELECT flower_open FROM accounts WHERE who = ?').bind(who).first('flower_open') === 1;
}

async function mark({ env, course, body, me }) {
  const { day, what, on } = body ?? {};
  if (!Number.isInteger(day) || day < 1 || day > DAYS || !MARKS.includes(what) || typeof on !== 'boolean') return reply(400);
  if (day > course.reached) return reply(403);
  const [{ results: [row] }] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO days (who, day, ${what}) VALUES (?, ?, ?)
       ON CONFLICT (who, day) DO UPDATE SET ${what} = excluded.${what} RETURNING ${MARKS}`)
      .bind(me.who, day, Number(on)),
    // The open page's list. Made anew each time, so it can't drift away from the days.
    ...(what === 'done' ? [env.DB.prepare(
      `UPDATE accounts SET coloured = (SELECT json_group_array(day) FROM days WHERE who = ?1 AND done = 1) WHERE who = ?1`)
      .bind(me.who)] : []),
  ]);
  return reply(200, asMarks(row));
}

async function flower({ env, body, me }) {
  if (typeof body?.on !== 'boolean') return reply(400);
  await env.DB.prepare('UPDATE accounts SET flower_open = ? WHERE who = ?').bind(Number(body.on), me.who).run();
  return reply(200);
}

// Notes are sealed with NOTE_KEY, each one for its person and page.

const place = (who, page) => `${who}|${page}`;

/** The text, or null if it can't be opened with this key, person and page. */
async function opened(env, who, page, sealed) {
  if (!sealed) return '';
  const text = await unseal(env.NOTE_KEY, place(who, page), sealed);
  return text && new TextDecoder().decode(text);
}

/** One note: { text, rev, locked }. rev is 0 if there is none; locked means it's there but can't be opened. */
export async function note(env, who, page) {
  const row = await env.DB.prepare('SELECT rev, sealed FROM notes WHERE who = ? AND page = ?').bind(who, page).first();
  if (!row) return { text: '', rev: 0, locked: false };
  const text = await opened(env, who, page, row.sealed);
  return { text: text ?? '', rev: row.rev, locked: text === null };
}

/** Every page this person has written on, in no particular order. */
export async function written(env, who) {
  const { results } = await env.DB.prepare("SELECT page FROM notes WHERE who = ? AND sealed <> ''").bind(who).all();
  return results.map(({ page }) => page);
}

/** The notes on these pages, in the same order, as { page, text }, plus locked: true where one can't be opened. */
export async function notes(env, who, pages) {
  const { results } = await env.DB.prepare(
    "SELECT page, sealed FROM notes WHERE who = ? AND sealed <> '' AND page IN (SELECT value FROM json_each(?))")
    .bind(who, JSON.stringify(pages)).all();
  results.sort((a, b) => pages.indexOf(a.page) - pages.indexOf(b.page));
  return Promise.all(results.map(async ({ page, sealed }) => {
    const text = await opened(env, who, page, sealed);
    return text === null ? { page, text: '', locked: true } : { page, text };
  }));
}

/** True if this person's book has something to write on that page. */
function takesNote(book, page) {
  const day = /^day-([1-9]\d*)$/.exec(page);
  if (day) return Number(day[1]) <= DAYS;
  return Object.hasOwn(book.pages, page) && book.pages[page].blocks.some((block) => block.t === 'fill');
}

async function saveNote({ env, course, body, me, bookOf }) {
  const { page, text, rev } = body ?? {};
  if (typeof page !== 'string' || typeof text !== 'string' || !Number.isSafeInteger(rev) || rev < 0) return reply(400);
  if (text.length > LONGEST_NOTE) return reply(413);
  const book = await bookOf(env, me.who);
  if (!env.NOTE_KEY) return reply(503);
  if (!takesNote(book, page)) return reply(404);
  if (page.startsWith('day-') && Number(page.slice(4)) > course.reached) return reply(403);

  const old = await note(env, me.who, page);
  if (old.locked) return reply(409, old);
  const saved = await env.DB.prepare(
    `INSERT INTO notes (who, page, rev, sealed) VALUES (?1, ?2, ?3 + 1, ?4)
     ON CONFLICT (who, page) DO UPDATE SET rev = excluded.rev, sealed = excluded.sealed WHERE notes.rev = ?3
     RETURNING rev`)
    .bind(me.who, page, rev, text && await seal(env.NOTE_KEY, place(me.who, page), new TextEncoder().encode(text))).first();
  if (saved) return reply(200, { rev: saved.rev });
  const { text: newer, rev: newerRev } = await note(env, me.who, page);
  return reply(409, { text: newer, rev: newerRev });
}

/** Requests that need a login; handlers get it as `me`. */
export const members = { '/api/mark': mark, '/api/note': saveNote, '/api/flower': flower };
