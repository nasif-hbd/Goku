// Who may come in: set-up links, passwords, logins and the limit on tries.
//
// The browser stretches a password into a key (PBKDF2, public/account.js), as
// that is too slow for the free plan's 10 ms. Here only a hash of the key is
// kept, so the database holds nothing anyone could log in with.

import { fits, reply } from './http.js';

const MINUTE = 60_000;
const YEAR = 365 * 86_400_000;
const COOKIE = '__Host-hh180';

const WHO = /^(his|her)$/;
const KEY = /^[\w-]{43}$/; // 32 bytes in base64url
const SALT = /^[\w-]{22}$/; // 16 bytes

const ADDRESS_LIMIT = 10; // in 15 minutes
const ACCOUNT_LIMIT = 100; // in an hour

export async function digest(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const verifier = (salt, key) => digest(`${salt}.${key}`);

/** The login a request carries: { who, digest }, or null. */
export async function session(request, env, now) {
  const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-hh180=([\w-]{43})(?:;|$)/)?.[1];
  if (!token) return null;
  const id = await digest(token);
  const row = await env.DB.prepare('SELECT who FROM sessions WHERE digest = ? AND expires_at > ?').bind(id, now).first();
  return row && { who: row.who, digest: id };
}

/** A new random login: its cookie, and the digest that goes in the database. */
async function newLogin() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace('=', '');
  return { cookie: setCookie(token, YEAR / 1000), id: await digest(token) };
}

const setCookie = (value, seconds) =>
  ({ 'Set-Cookie': `${COOKIE}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax` });

// Set-up links

const LINK = 'FROM links WHERE digest = ?1 AND expires_at > ?2';

async function look({ env, now, body }) {
  if (!fits(body, { token: KEY })) return reply(400);
  const link = await env.DB.prepare(`SELECT who ${LINK}`).bind(await digest(body.token), now).first();
  return link ? reply(200, { who: link.who }) : reply(410);
}

/** Sets the password. One transaction, and every part needs the link to be unused. */
async function start({ env, now, body }) {
  if (!fits(body, { token: KEY, salt: SALT, key: KEY })) return reply(400);
  const link = await digest(body.token);
  const login = await newLogin();
  const run = (sql, ...values) => env.DB.prepare(sql).bind(link, now, ...values);
  const results = await env.DB.batch([
    run(`INSERT INTO accounts (who, salt, verifier) SELECT who, ?3, ?4 ${LINK}
         ON CONFLICT (who) DO UPDATE SET salt = excluded.salt, verifier = excluded.verifier`,
    body.salt, await verifier(body.salt, body.key)),
    run(`DELETE FROM sessions WHERE who = (SELECT who ${LINK})`),
    run(`INSERT INTO sessions (digest, who, expires_at) SELECT ?3, who, ?4 ${LINK}`, login.id, now + YEAR),
    run(`DELETE FROM links WHERE who = (SELECT who ${LINK}) RETURNING who`),
  ]);
  const used = results.at(-1).results[0];
  return used ? reply(200, { who: used.who }, login.cookie) : reply(410);
}

// Passwords

/** The part of an address one home or phone keeps: all of IPv4, the first half of IPv6. */
function network(ip) {
  if (!ip.includes(':')) return ip;
  const [left, right] = ip.split('::').map((half) => half.split(':').filter(Boolean));
  const gap = right ? Array(8 - left.length - right.length).fill('0') : [];
  return [...left, ...gap, ...(right ?? [])].slice(0, 4).join(':');
}

const addressOf = (request) => `address ${network(request.headers.get('CF-Connecting-IP') ?? '')}`;

/**
 * Counts a try before the password is looked at, so tries made at the same
 * moment can't slip past. Returns the minutes to wait, or 0.
 */
async function countTry({ env, now, request }, who) {
  const address = addressOf(request);
  const count = 'ON CONFLICT (bucket) DO UPDATE SET count = count + 1 RETURNING count, resets_at';
  const [, ...counted] = await env.DB.batch([
    env.DB.prepare('DELETE FROM attempts WHERE resets_at <= ?').bind(now),
    env.DB.prepare(`INSERT INTO attempts (bucket, count, resets_at) VALUES (?, 1, ?) ${count}`)
      .bind(address, now + 15 * MINUTE),
    // An address over its limit doesn't count here, or it could lock the account for everyone.
    env.DB.prepare(`INSERT INTO attempts (bucket, count, resets_at)
                    SELECT ?1, 1, ?2 FROM attempts WHERE bucket = ?3 AND count <= ${ADDRESS_LIMIT} ${count}`)
      .bind(`account ${who}`, now + 60 * MINUTE, address),
  ]);
  const [byAddress, byAccount] = counted.map((r) => r.results[0]);
  const over = byAddress.count > ADDRESS_LIMIT ? byAddress : byAccount.count > ACCOUNT_LIMIT ? byAccount : null;
  return over ? Math.ceil((over.resets_at - now) / MINUTE) : 0;
}

const forgetTries = ({ env, request }) =>
  env.DB.prepare('DELETE FROM attempts WHERE bucket = ?').bind(addressOf(request));

const saltOf = (env, who) => env.DB.prepare('SELECT salt FROM accounts WHERE who = ?').bind(who).first('salt');

async function login(context) {
  const { env, now, body } = context;
  if (!fits(body, { who: WHO, key: KEY })) return reply(400);
  const minutes = await countTry(context, body.who);
  if (minutes) return reply(429, { minutes });

  const made = await newLogin();
  // Compared as it is stored, so a password changed at this moment can't leave the old one logged in.
  const salt = await saltOf(env, body.who);
  const row = await env.DB.prepare(
    `INSERT INTO sessions (digest, who, expires_at)
     SELECT ?, who, ? FROM accounts WHERE who = ? AND verifier = ? RETURNING who`)
    .bind(made.id, now + YEAR, body.who, await verifier(salt, body.key)).first();
  if (!row) return reply(401, { salt }); // the browser may have used the one from before a new password
  await env.DB.batch([
    forgetTries(context),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
  ]);
  return reply(200, { who: row.who }, made.cookie);
}

async function password(context) {
  const { env, body, me } = context;
  if (!fits(body, { key: KEY, salt: SALT, newKey: KEY })) return reply(400);
  const minutes = await countTry(context, me.who);
  if (minutes) return reply(429, { minutes });

  const old = await verifier(await saltOf(env, me.who), body.key);
  const next = await verifier(body.salt, body.newKey);
  const [changed] = await env.DB.batch([
    env.DB.prepare('UPDATE accounts SET salt = ?, verifier = ? WHERE who = ? AND verifier = ? RETURNING who')
      .bind(body.salt, next, me.who, old),
    env.DB.prepare(`DELETE FROM sessions WHERE who = ?1 AND digest <> ?2
                    AND EXISTS (SELECT 1 FROM accounts WHERE who = ?1 AND verifier = ?3)`)
      .bind(me.who, me.digest, next),
  ]);
  if (!changed.results.length) return reply(403);
  await forgetTries(context).run();
  return reply(200);
}

async function logout({ env, me }) {
  if (me) await env.DB.prepare('DELETE FROM sessions WHERE digest = ?').bind(me.digest).run();
  return reply(200, {}, setCookie('', 0));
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
