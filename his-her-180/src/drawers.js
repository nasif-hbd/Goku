// What a person keeps besides coloured days and notes: small things with a name, in one table. Each is a value as JSON,
// sealed for its person and its name.
//
//   day-10      what they drank, how they felt, which rituals they ticked and what they answered on Day 10
//   rituals     their own list of them
//   since       the days on which a question was answered that counts from one time to the next
//   cycle       when periods began and ended, and what was written down about them, see src/cycle-days.js
//   plan        glass, goal and reminders, and whether the companion and the other person may know about their days
//   pages-0…7   their notebook, see src/entries.js
//   chats       a list of their conversations with the companion, and chat-… is each of them

import { seal, unseal } from './seal.js';

const about = (who, name) => `${who} keeps ${name}`;

/** { rev, value, locked }. The value is null if there is none, and also if it's locked: there, but sealed with another key. */
async function opened(env, who, { name, rev, sealed }) {
  if (!sealed) return { name, rev, value: null, locked: false };
  const bytes = await unseal(env.NOTE_KEY, about(who, name), sealed);
  return { name, rev, value: bytes && JSON.parse(new TextDecoder().decode(bytes)), locked: bytes === null };
}

const NONE = { rev: 0, value: null, locked: false };

/** The drawers with these names, in the same order. */
export async function drawers(env, who, names) {
  const { results } = await env.DB.prepare('SELECT name, rev, sealed FROM drawers WHERE who = ? AND name IN (SELECT value FROM json_each(?))')
    .bind(who, JSON.stringify(names)).all();
  const found = new Map(await Promise.all(results.map(async (row) => [row.name, await opened(env, who, row)])));
  return names.map((name) => found.get(name) ?? { name, ...NONE });
}

/** The names of all of a kind that have something in them, such as every day, in no particular order. */
export async function namesOf(env, who, kind) {
  const { results } = await env.DB.prepare("SELECT name FROM drawers WHERE who = ? AND name GLOB ? AND sealed <> ''").bind(who, `${kind}-*`).all();
  return results.map(({ name }) => name);
}

/**
 * Changes one of them. `act` gets what is in it and returns what is to be there instead, null for nothing at all, or a
 * number to give up with as the answer's status. It may run again: another device can have been faster, and then it has
 * to build on that. Returns { status, value }. A drawer that can't be opened is left as it is, with status 409.
 */
export async function change(env, who, name, act) {
  if (!env.NOTE_KEY) return { status: 503 };
  for (let tries = 0; tries < 20; tries++) {
    const [{ rev, value, locked }] = await drawers(env, who, [name]);
    if (locked) return { status: 409 };
    const next = act(structuredClone(value));
    if (typeof next === 'number') return { status: next };
    const text = JSON.stringify(next);
    if (text === JSON.stringify(value)) return { status: 200, value: next };
    const saved = await env.DB.prepare(
      `INSERT INTO drawers (who, name, rev, sealed) VALUES (?1, ?2, ?3 + 1, ?4)
       ON CONFLICT (who, name) DO UPDATE SET rev = excluded.rev, sealed = excluded.sealed WHERE drawers.rev = ?3 RETURNING rev`)
      .bind(who, name, rev, next === null ? '' : await seal(env.NOTE_KEY, about(who, name), new TextEncoder().encode(text))).first();
    if (saved) return { status: 200, value: next };
  }
  throw new Error(`${name} is being changed from too many places at once.`);
}
