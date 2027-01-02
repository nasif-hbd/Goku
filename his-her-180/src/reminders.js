// Reminders to drink water: when they are due, and who gets them.
//
// Nothing on a phone runs by itself while the site is closed, so something has to tell the site that time has passed.
// Whatever opens /clock does, best every five minutes: START-HERE.md says how to set that up. Then the site sends each
// reminder that has become due since, once.

import { digest } from './accounts.js';
import { BANGLADESH_MS, DAYS, startOfDay } from './calendar.js';
import { courseOf, startOf } from './course.js';
import { drawers } from './drawers.js';
import { NO_WAY_ON, reply } from './http.js';
import { PLAN } from './plan.js';
import { newPair, push, sealFor, signer } from './push.js';
import { seal, unseal } from './seal.js';

const MINUTE = 60_000;
const DAY_MS = 86_400_000;
const LATE = 30 * MINUTE; // one that is later than that isn't sent any more
const DEVICES = 10; // of one person
const STEP = 5; // minutes

const planOf = async (env, who) => ({ ...PLAN, ...(await drawers(env, who, ['plan']))[0].value });

// When

/** The times of one day, in minutes since midnight. If the last is earlier than the first, they go on after midnight. */
export function timesOf({ first, last, times }) {
  const end = last < first ? last + 1440 : last;
  const at = (i) => first + Math.round((i * (end - first)) / (times - 1 || 1) / STEP) * STEP;
  return [...new Set(Array.from({ length: times }, (_, i) => at(i)))];
}

/** The times around this moment, as { ms, first }. The first of a day is marked. */
function around(plan, now) {
  const midnight = Math.floor((now + BANGLADESH_MS) / DAY_MS) * DAY_MS - BANGLADESH_MS;
  return [-1, 0, 1].flatMap((day) => timesOf(plan).map((minutes, i) => ({ ms: midnight + day * DAY_MS + minutes * MINUTE, first: i === 0 })));
}

/** When the reminder that is due now should have come, or null. */
export function dueAt(plan, now) {
  const last = Math.max(...around(plan, now).filter(({ ms }) => ms <= now).map(({ ms }) => ms));
  return now - last < LATE ? last : null;
}

const clockAt = (ms) => new Date(ms + BANGLADESH_MS).toISOString().slice(11, 16).replace(/^0/, '');
const following = (plan, now) => around(plan, now).filter(({ ms }) => ms > now).reduce((a, b) => (b.ms < a.ms ? b : a));

/** "The next one is at 9:30." */
const nextIs = (plan, now) => `The next one is at ${clockAt(following(plan, now).ms)}.`;
export const nextAfter = (plan, now) => (following(plan, now).first ? 'That’s the last one for today.' : nextIs(plan, now));

// Keys

const read = (env, name) => env.DB.prepare('SELECT value FROM keys WHERE name = ?').bind(name).first('value');

/** The site's own keys to sign with, made when the first person needs them. */
async function pairOf(env) {
  for (let tries = 0; tries < 2; tries++) {
    const kept = await read(env, 'push');
    const found = kept && await unseal(env.NOTE_KEY, 'push', kept);
    if (found) return JSON.parse(new TextDecoder().decode(found));
    // None yet, or one that this site can't open. Then it can't open the devices either.
    const made = await seal(env.NOTE_KEY, 'push', new TextEncoder().encode(JSON.stringify(await newPair())));
    await env.DB.prepare(`INSERT INTO keys (name, value) VALUES ('push', ?1) ON CONFLICT (name) DO UPDATE SET value = ?1 WHERE value IS ?2`)
      .bind(made, kept).run();
  }
  throw new Error('The keys for reminders keep changing.');
}

// Sending

const about = (who, id) => `${who} is reminded at ${id}`;
const options = async (env, site, now) => ({ sign: signer(await pairOf(env), site, now), seconds: LATE / 1000, topic: 'water' });

/** Sends everybody what is due, and returns when that is done. */
async function remind(env, site, now) {
  const { results: people } = await env.DB.prepare('SELECT DISTINCT who, start, pauses FROM pushes LEFT JOIN courses USING (who)').all();
  if (people.length === 0) return;
  const to = await options(env, site, now);
  await Promise.all(people.map(async ({ who, ...row }) => {
    const { current, paused } = courseOf(startOf(row), now);
    if (paused) return;
    const plan = await planOf(env, who);
    const due = dueAt(plan, now);
    if (due === null) return;
    // Taken before it's sent, so that two ticks at the same moment can't both send it.
    const { results } = await env.DB.prepare(
      `UPDATE pushes SET sent = ?2 WHERE who = ?1 AND sent < ?2
       AND EXISTS (SELECT 1 FROM sessions WHERE digest = pushes.session AND expires_at > ?3) RETURNING id, sealed`).bind(who, due, now).all();
    await Promise.all(results.map(async ({ id, sealed }) => {
      const found = await unseal(env.NOTE_KEY, about(who, id), sealed);
      const status = found ? await push(JSON.parse(new TextDecoder().decode(found)),
        { title: 'Time for a glass of water', body: nextAfter(plan, due), who, log: current !== null }, to) : 410;
      if (status === 404 || status === 410) await env.DB.prepare('DELETE FROM pushes WHERE id = ?').bind(id).run(); // switched off in the browser
      else if (status === 0 || status === 429 || status >= 500) await env.DB.prepare('UPDATE pushes SET sent = ?2 - 1 WHERE id = ?1 AND sent = ?2').bind(id, due).run();
    }));
  }));
}

/** The clock has ticked. Anyone may say so: it does nothing that isn't due, and says nothing about anybody. */
export async function tick(env, site, now) {
  await env.DB.prepare(`INSERT INTO keys (name, value) VALUES ('clock', ?1) ON CONFLICT (name) DO UPDATE
                        SET value = excluded.value WHERE CAST(value AS INTEGER) < ?2`).bind(String(now), now - 2 * MINUTE).run();
  await remind(env, site, now);
  return new Response('The clock has ticked.\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}

/** When it last did, or null. */
export const lastTick = async (env) => Number(await read(env, 'clock')) || null;

/** What a browser needs to know to be reminded. */
export const knownKey = async (env) => (env.NOTE_KEY ? (await pairOf(env)).known : null);

// Switching on and off

const isBytes = (text, length) => {
  try {
    return Uint8Array.fromBase64(text, { alphabet: 'base64url' }).length === length;
  } catch {
    return false;
  }
};
function isAddress(text, origin) {
  if (typeof text !== 'string' || text.length > 1000) return false;
  const url = URL.parse(text);
  return url?.protocol === 'https:' && url.origin !== origin;
}

/** What a browser says about itself, if a message could be sealed for it. */
async function deviceIn({ endpoint, p256dh, auth } = {}, origin) {
  if (!isAddress(endpoint, origin) || !isBytes(p256dh, 65) || !isBytes(auth, 16)) return null;
  const device = { endpoint, p256dh, auth };
  return sealFor(device, '').then(() => device, () => null);
}

/** From now on this device is reminded, as long as this login lasts. It gets a first message at once, as a proof. */
async function on({ env, now, body, me, origin }) {
  if (!env.NOTE_KEY) return reply(503);
  const device = await deviceIn(body ?? undefined, origin);
  if (!device) return reply(400);
  if (body.renewed !== true) { // then the browser has changed its address by itself, and nobody asked for a message
    const plan = await planOf(env, me.who);
    const status = await push(device, { title: 'Reminders are on', body: `This is what they look like. ${nextIs(plan, now)}`, who: me.who, log: false }, await options(env, origin, now));
    if (status < 200 || status > 299) return reply(NO_WAY_ON);
  }
  const id = await digest(device.endpoint);
  const sealed = await seal(env.NOTE_KEY, about(me.who, id), new TextEncoder().encode(JSON.stringify(device)));
  await env.DB.batch([
    env.DB.prepare('INSERT OR REPLACE INTO pushes (id, who, session, sealed, sent) VALUES (?, ?, ?, ?, ?)').bind(id, me.who, me.digest, sealed, now),
    env.DB.prepare('DELETE FROM pushes WHERE who = ?1 AND id NOT IN (SELECT id FROM pushes WHERE who = ?1 ORDER BY sent DESC LIMIT ?2)').bind(me.who, DEVICES),
  ]);
  return reply(200);
}

const isEndpoint = ({ body, origin }) => isAddress(body?.endpoint, origin);

async function off(context) {
  if (!isEndpoint(context)) return reply(400);
  await context.env.DB.prepare('DELETE FROM pushes WHERE id = ? AND who = ?').bind(await digest(context.body.endpoint), context.me.who).run();
  return reply(200);
}

/** Whether this device is reminded. If so, that hangs on the login it has now, and ends with it. */
async function look(context) {
  if (!isEndpoint(context)) return reply(400);
  const { env, body, me } = context;
  const row = await env.DB.prepare('UPDATE pushes SET session = ? WHERE id = ? AND who = ? RETURNING id').bind(me.digest, await digest(body.endpoint), me.who).first();
  return reply(200, { on: row !== null });
}

/** What the Android app goes by. It reminds by itself: see Reminders.java in apps/android, which says what this is. */
async function planned({ env, course, me }) {
  return reply(200, {
    who: me.who, times: timesOf(await planOf(env, me.who)),
    pauses: course.pauses.map(([from, to]) => [startOfDay(from), to === null ? null : startOfDay(to)]),
    days: [startOfDay(course.realDay(1)), startOfDay(course.realDay(DAYS) + 1)],
  });
}

/** Requests that need a login; handlers get it as `me`. */
export const members = { '/api/reminders/plan': planned, '/api/reminders': on, '/api/reminders/off': off, '/api/reminders/look': look };
