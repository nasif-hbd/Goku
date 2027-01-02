// Who may come in: set-up links, passwords, logins and the limit on tries.
//
// The browser stretches a password into a key (PBKDF2, public/account.js), as
// that is too slow for the free plan's 10 ms. Here only a hash of the key is
// kept, so the database holds nothing anyone could log in with.

import { startOf } from './course.js';
import { fits, reply } from './http.js';

const MINUTE = 60_000;
const YEAR = 365 * 86_400_000;
const JUST_NOW = 15 * MINUTE;

// Cookies
const LOGIN = '__Host-hh180';
const DEVICE = '__Host-hh180-device'; // stays after logging out

const WHO = /^(his|her)$/;
const KEY = /^[\w-]{43}$/; // 32 bytes in base64url
const SALT = /^[\w-]{22}$/; // 16 bytes

export async function digest(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const verifier = (salt, key) => digest(`${salt}.${key}`);

/** A new random secret for a cookie, and the digest that goes in the database. */
async function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace('=', '');
  return { token, id: await digest(token) };
}

const tokenIn = (request, name) =>
  request.headers.get('Cookie')?.match(new RegExp(`(?:^|;\\s*)${name}=([\\w-]{43})(?:;|$)`))?.[1];

const cookie = (name, value, seconds) =>
  `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;

/** The login a request carries, or null: { who, digest }, and `since`, when it began. */
export async function session(request, env, now) {
  const token = tokenIn(request, LOGIN);
  if (!token) return null;
  const id = await digest(token);
  const row = await env.DB.prepare('SELECT who, expires_at, start, pauses FROM sessions LEFT JOIN courses USING (who) WHERE digest = ? AND expires_at > ?').bind(id, now).first();
  return row && { who: row.who, digest: id, since: row.expires_at - YEAR, course: startOf(row) };
}

/**
 * What this browser is known by, also after logging out: { token, id, knows }. `knows` says who has
 * logged in on it. One that isn't known yet gets a new secret, which counts from its first login.
 */
async function deviceOf({ request, env, now }) {
  const token = tokenIn(request, DEVICE);
  if (token) {
    const id = await digest(token);
    const { results } = await env.DB.prepare('SELECT who FROM devices WHERE digest = ? AND expires_at > ?').bind(id, now).all();
    if (results.length) return { token, id, knows: results.map(({ who }) => who) };
  }
  return { ...await newToken(), knows: [] };
}

const loggedIn = (login, device) => [cookie(LOGIN, login.token, YEAR / 1000), cookie(DEVICE, device.token, YEAR / 1000)];

// Set-up links

const LINK = 'FROM links WHERE digest = ?1 AND expires_at > ?2';

async function look({ env, now, body, onLink }) {
  if (!fits(body, { token: KEY })) return reply(400);
  if (!await onLink(env, body.token)) return reply(410);
  const link = await env.DB.prepare(`SELECT who ${LINK}`).bind(await digest(body.token), now).first();
  return link ? reply(200, { who: link.who }) : reply(410);
}

/** Sets the password. One transaction, and every part needs the link to be unused. */
async function start(context) {
  const { env, now, body, onLink } = context;
  if (!fits(body, { token: KEY, salt: SALT, key: KEY })) return reply(400);
  if (!await onLink(env, body.token)) return reply(410);
  const [link, login, device] = await Promise.all([digest(body.token), newToken(), deviceOf(context)]);
  const run = (sql, ...values) => env.DB.prepare(sql).bind(link, now, ...values);
  const results = await env.DB.batch([
    run(`INSERT INTO accounts (who, salt, verifier) SELECT who, ?3, ?4 ${LINK}
         ON CONFLICT (who) DO UPDATE SET salt = excluded.salt, verifier = excluded.verifier`,
    body.salt, await verifier(body.salt, body.key)),
    run(`DELETE FROM sessions WHERE who = (SELECT who ${LINK})`),
    run(`INSERT INTO sessions (digest, who, expires_at) SELECT ?3, who, ?4 ${LINK}`, login.id, now + YEAR),
    run(`INSERT OR REPLACE INTO devices (digest, who, expires_at) SELECT ?3, who, ?4 ${LINK}`, device.id, now + YEAR),
    run(`DELETE FROM links WHERE who = (SELECT who ${LINK}) RETURNING who`),
  ]);
  const used = results.at(-1).results[0];
  return used ? reply(200, { who: used.who }, loggedIn(login, device)) : reply(410);
}

// Passwords

/** The part of an address one home or phone keeps: all of IPv4, the first half of IPv6. */
function network(ip) {
  if (!ip.includes(':')) return ip;
  const [left, right] = ip.split('::').map((half) => half.split(':').filter(Boolean));
  const gap = right ? Array(8 - left.length - right.length).fill('0') : [];
  return [...left, ...gap, ...(right ?? [])].slice(0, 4).join(':');
}

// Where tries are counted: [name, how many, in how many minutes]. Strangers share those of the
// account. Whoever is known here has their own, so no stranger can use them up.
const byAddress = (request) => [`address ${network(request.headers.get('CF-Connecting-IP') ?? '')}`, 10, 15];
const byAccount = (who) => [`account ${who}`, 100, 60];
const byDevice = ({ id }) => [`device ${id}`, 10, 15];
const byLogin = (me) => [`login ${me.digest}`, 10, 15];

/**
 * Counts a try before the password is looked at, so tries made at the same moment can't slip past.
 * If one of the limits is reached it returns the minutes to wait and counts nothing: one address can't
 * use up an account's tries, and a flood of tries can't use up what the free plan lets a database write.
 */
async function countTry({ env, now }, limits) {
  const list = JSON.stringify(limits);
  const reached = `SELECT max(resets_at) AS ends FROM json_each(?1) CROSS JOIN attempts
                   ON bucket = value ->> 0 AND count >= value ->> 1 AND resets_at > ?2`;
  const [{ results: [{ ends }] }] = await env.DB.batch([
    env.DB.prepare(reached).bind(list, now),
    env.DB.prepare(`INSERT INTO attempts (bucket, count, resets_at)
                    SELECT value ->> 0, 1, ?2 + (value ->> 2) * ${MINUTE} FROM json_each(?1) WHERE (${reached}) IS NULL
                    ON CONFLICT (bucket) DO UPDATE SET count = iif(resets_at > ?2, count + 1, 1),
                                                       resets_at = iif(resets_at > ?2, resets_at, excluded.resets_at)`)
      .bind(list, now),
  ]);
  return ends ? Math.ceil((ends - now) / MINUTE) : 0;
}

const forgetTries = ({ env }, [[name]]) => env.DB.prepare('DELETE FROM attempts WHERE bucket = ?').bind(name);

const saltOf = (env, who) => env.DB.prepare('SELECT salt FROM accounts WHERE who = ?').bind(who).first('salt');

/** The salts of everyone who has a password: { his, her }. */
export async function saltsOf(env) {
  const { results } = await env.DB.prepare('SELECT who, salt FROM accounts').all();
  return Object.fromEntries(results.map(({ who, salt }) => [who, salt]));
}

/**
 * How far the two accounts are: { salts, missing, fresh }. The missing ones have no password yet, and the fresh ones
 * still have the one that came with the site, so somebody can sign up for them.
 */
export async function accountsOf({ env, given }) {
  const salts = await saltsOf(env);
  const both = ['his', 'her'];
  return { salts, missing: both.filter((who) => !salts[who]), fresh: both.filter((who) => salts[who] && salts[who] === given[who]) };
}

async function login(context) {
  const { env, now, body, request, onLogin, given } = context;
  if (!fits(body, { who: WHO, key: KEY })) return reply(400);
  const [made, device] = await Promise.all([newToken(), deviceOf(context)]);
  const limits = device.knows.includes(body.who) ? [byDevice(device)] : [byAddress(request), byAccount(body.who)];
  const minutes = await countTry(context, limits);
  if (minutes) return reply(429, { minutes });
  await onLogin(env, body.who, body.key);

  // Compared as it is stored, so a password changed at this moment can't leave the old one logged in.
  const salt = await saltOf(env, body.who);
  const row = await env.DB.prepare(
    `INSERT INTO sessions (digest, who, expires_at)
     SELECT ?, who, ? FROM accounts WHERE who = ? AND verifier = ? RETURNING who`)
    .bind(made.id, now + YEAR, body.who, await verifier(salt, body.key)).first();
  if (!row) return reply(401, { salt }); // the browser may have used the one from before a new password
  await env.DB.batch([
    forgetTries(context, limits),
    env.DB.prepare('INSERT OR REPLACE INTO devices (digest, who, expires_at) VALUES (?, ?, ?)').bind(device.id, row.who, now + YEAR),
    ...['sessions WHERE expires_at', 'devices WHERE expires_at', 'attempts WHERE resets_at']
      .map((old) => env.DB.prepare(`DELETE FROM ${old} <= ?`).bind(now)),
    env.DB.prepare('DELETE FROM pushes WHERE session NOT IN (SELECT digest FROM sessions)'), // see src/reminders.js
  ]);
  return reply(200, { who: row.who, given: salt === given[row.who] }, loggedIn(made, device));
}

/** True for whoever has just logged in, and with the password that came with the site. Only they needn't type it again to choose another. */
export const canChoose = async ({ env, now, me, given }) => now - me.since < JUST_NOW && await saltOf(env, me.who) === given[me.who];

/** Another password for whoever `me` is, if `may` still holds for the account when it's written. True if it's the one they have now. */
async function changeTo({ env, body, me }, may, value) {
  const next = await verifier(body.salt, body.newKey);
  const changed = 'SELECT 1 FROM accounts WHERE who = ?1 AND verifier = ?2';
  const results = await env.DB.batch([
    env.DB.prepare(`UPDATE accounts SET salt = ?, verifier = ? WHERE who = ? AND ${may} = ?`).bind(body.salt, next, me.who, value),
    env.DB.prepare(`DELETE FROM sessions WHERE who = ?1 AND digest <> ?3 AND EXISTS (${changed})`).bind(me.who, next, me.digest),
    // Also true when it was changed by the same request before, whose answer got lost.
    env.DB.prepare(changed).bind(me.who, next),
  ]);
  return results.at(-1).results.length > 0;
}

/** A first password of their own, right after logging in with the one they were given. */
async function choose(context) {
  const { now, me, given } = context;
  const isNow = now - me.since < JUST_NOW && given[me.who] !== undefined;
  return reply(isNow && await changeTo(context, 'salt', given[me.who]) ? 200 : 403);
}

/** Asks for the password of whoever `me` is once more, before something that can't be undone. Returns what to answer if `key` isn't it, or null. */
export async function confirmed(context) {
  const { env, body, me } = context;
  if (!fits(body, { key: KEY })) return reply(400);
  const limits = [byLogin(me)];
  const minutes = await countTry(context, limits);
  if (minutes) return reply(429, { minutes });
  const salt = await saltOf(env, me.who);
  const isIt = await env.DB.prepare('SELECT 1 AS yes FROM accounts WHERE who = ? AND verifier = ?').bind(me.who, await verifier(salt, body.key)).first('yes');
  if (!isIt) return reply(403, { salt });
  await forgetTries(context, limits).run();
  return null;
}

async function password(context) {
  const { env, body, me } = context;
  if (!fits(body, { salt: SALT, newKey: KEY })) return reply(400);
  if (body.key === undefined) return choose(context);
  if (!fits(body, { key: KEY })) return reply(400);
  const limits = [byLogin(me)];
  const minutes = await countTry(context, limits);
  if (minutes) return reply(429, { minutes });

  const salt = await saltOf(env, me.who);
  if (!await changeTo(context, 'verifier', await verifier(salt, body.key))) return reply(403, { salt });
  await forgetTries(context, limits).run();
  return reply(200);
}

async function logout({ env, me }) {
  if (me) await env.DB.prepare('DELETE FROM sessions WHERE digest = ?').bind(me.digest).run();
  return reply(200, {}, [cookie(LOGIN, '', 0)]);
}

async function logoutOthers({ env, me }) {
  await env.DB.prepare('DELETE FROM sessions WHERE who = ? AND digest <> ?').bind(me.who, me.digest).run();
  return reply(200);
}

/** Requests that work without a login. */
export const open = {
  '/api/start/look': look, '/api/start': start, '/api/login': login, '/api/logout': logout,
};

/** Requests that need one; handlers get it as `me`. */
export const members = { '/api/password': password, '/api/logout-others': logoutOthers };
