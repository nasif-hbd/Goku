// What each person records: coloured days, ticks and private notes.

import { DAYS, today } from './calendar.js';
import { reply } from './http.js';

const MARKS = ['done', 'skin', 'move', 'mind'];
export const LONGEST_NOTE = 4000; // as a text box counts them

const asMarks = (row) => Object.fromEntries(MARKS.map((name) => [name, row[name] === 1]));

/** A person's recorded days: Map of day to { done, skin, move, mind }. */
export async function marks(env, who) {
  const { results } = await env.DB.prepare(`SELECT day, ${MARKS} FROM days WHERE who = ? ORDER BY day`).bind(who).all();
  return new Map(results.map((row) => [row.day, asMarks(row)]));
}

/** A person's coloured days, where nothing else about them matters. */
export async function coloured(env, who) {
  return new Set(JSON.parse(await env.DB.prepare('SELECT coloured FROM accounts WHERE who = ?').bind(who).first('coloured')));
}

/** The coloured days of each flower that its owner has switched on, or null. */
export async function openFlowers(env) {
  const { results } = await env.DB.prepare('SELECT who, coloured FROM accounts WHERE flower_open = 1').all();
  const open = { his: null, her: null };
  for (const { who, coloured } of results) open[who] = new Set(JSON.parse(coloured));
  return open;
}

/** True if this person shows their flower on the open page. */
export async function flowerIsOn(env, who) {
  return await env.DB.prepare('SELECT flower_open FROM accounts WHERE who = ?').bind(who).first('flower_open') === 1;
}

async function mark({ env, now, body, me }) {
  const { day, what, on } = body ?? {};
  if (!Number.isInteger(day) || day < 1 || day > DAYS || !MARKS.includes(what) || typeof on !== 'boolean') return reply(400);
  if (day > today(now)) return reply(403);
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

// Notes are encrypted with NOTE_KEY, which is not in the database. Each one is
// tied to its person and page, so it can't be opened in anyone else's place.

const IV_BYTES = 12;

const cipher = (iv, who, page) =>
  ({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(`${who}|${page}`) });

const noteKey = (env, use) =>
  crypto.subtle.importKey('raw', Uint8Array.fromBase64(env.NOTE_KEY, { alphabet: 'base64url' }), 'AES-GCM', false, [use]);

async function seal(env, who, page, text) {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const body = await crypto.subtle.encrypt(cipher(iv, who, page), await noteKey(env, 'encrypt'), new TextEncoder().encode(text));
  const all = new Uint8Array(IV_BYTES + body.byteLength);
  all.set(iv);
  all.set(new Uint8Array(body), IV_BYTES);
  return all.toBase64();
}

/** The text, or null if it can't be opened with this key, person and page. */
async function unseal(env, who, page, sealed) {
  if (!sealed) return '';
  try {
    const all = Uint8Array.fromBase64(sealed);
    const text = await crypto.subtle.decrypt(
      cipher(all.subarray(0, IV_BYTES), who, page), await noteKey(env, 'decrypt'), all.subarray(IV_BYTES));
    return new TextDecoder().decode(text);
  } catch {
    return null;
  }
}

/** One note: { text, rev, locked }. rev is 0 if there is none; locked means it's there but can't be opened. */
export async function note(env, who, page) {
  const row = await env.DB.prepare('SELECT rev, sealed FROM notes WHERE who = ? AND page = ?').bind(who, page).first();
  if (!row) return { text: '', rev: 0, locked: false };
  const text = await unseal(env, who, page, row.sealed);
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
    const text = await unseal(env, who, page, sealed);
    return text === null ? { page, text: '', locked: true } : { page, text };
  }));
}

/** True if this person's book has something to write on that page. */
function takesNote(book, page) {
  const day = /^day-([1-9]\d*)$/.exec(page);
  if (day) return Number(day[1]) <= DAYS;
  return Object.hasOwn(book.pages, page) && book.pages[page].blocks.some((block) => block.t === 'fill');
}

async function saveNote({ env, now, body, me, books }) {
  const { page, text, rev } = body ?? {};
  if (typeof page !== 'string' || typeof text !== 'string' || !Number.isSafeInteger(rev) || rev < 0) return reply(400);
  if (text.length > LONGEST_NOTE) return reply(413);
  if (!takesNote(books[me.who], page)) return reply(404);
  if (page.startsWith('day-') && Number(page.slice(4)) > today(now)) return reply(403);
  if (!env.NOTE_KEY) return reply(503);

  const old = await note(env, me.who, page);
  if (old.locked) return reply(409, old);
  const saved = await env.DB.prepare(
    `INSERT INTO notes (who, page, rev, sealed) VALUES (?1, ?2, ?3 + 1, ?4)
     ON CONFLICT (who, page) DO UPDATE SET rev = excluded.rev, sealed = excluded.sealed WHERE notes.rev = ?3
     RETURNING rev`)
    .bind(me.who, page, rev, text && await seal(env, me.who, page, text)).first();
  if (saved) return reply(200, { rev: saved.rev });
  const { text: newer, rev: newerRev } = await note(env, me.who, page);
  return reply(409, { text: newer, rev: newerRev });
}

/** Requests that need a login; handlers get it as `me`. */
export const members = { '/api/mark': mark, '/api/note': saveNote, '/api/flower': flower };
