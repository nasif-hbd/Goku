import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { at, cookieOf, DAY, secret, startApi } from './helpers.js';

let api;
const START = at('2027-01-10 12:00');
const MINUTE = 60_000;

before(async () => { api = await startApi({ now: START }); });
beforeEach(async () => { await api.clear(); await api.setNow(START); });
after(() => api.stop());

/** Sends an incomplete request that needs a login: 400 with one, 401 without. It changes nothing. */
const loggedIn = async (cookie) => {
  const { status } = await api.post('/api/password', {}, { cookie });
  assert.ok(status === 400 || status === 401, `unexpected ${status}`);
  return status === 400;
};

test('a set-up link works once', async () => {
  const token = await api.link('her');
  const look = await api.post('/api/start/look', { token });
  assert.equal(look.status, 200);
  assert.deepEqual(await look.json(), { who: 'her' });

  const start = await api.post('/api/start', { token, salt: secret(16), key: secret() });
  assert.equal(start.status, 200);
  assert.deepEqual(await start.json(), { who: 'her' });
  assert.ok(await loggedIn(cookieOf(start)));

  assert.equal((await api.post('/api/start', { token, salt: secret(16), key: secret() })).status, 410);
  assert.equal((await api.post('/api/start/look', { token })).status, 410);
});

test('opening a set-up link twice at the same moment sets one password', async () => {
  const token = await api.link('her');
  const tries = await Promise.all(Array.from({ length: 5 }, () =>
    api.post('/api/start', { token, salt: secret(16), key: secret() })));
  assert.deepEqual(tries.map((r) => r.status).sort(), [200, 410, 410, 410, 410]);
  assert.ok(await loggedIn(cookieOf(tries.find((r) => r.status === 200))));
});

test('a set-up link expires after 14 days', async () => {
  const token = await api.link('his');
  await api.setNow(START + 14 * DAY - 1);
  assert.equal((await api.post('/api/start/look', { token })).status, 200);
  await api.setNow(START + 14 * DAY);
  assert.equal((await api.post('/api/start/look', { token })).status, 410);
  assert.equal((await api.post('/api/start', { token, salt: secret(16), key: secret() })).status, 410);
});

test('a new link resets the password and logs every phone out', async () => {
  const oldKey = secret();
  const old = await api.account('her', { key: oldKey });
  const his = await api.account('his');
  await api.db.prepare("UPDATE accounts SET flower_open = 1 WHERE who = 'her'").run();
  const spare = await api.link('her');

  const fresh = await api.account('her');
  assert.equal(await loggedIn(old), false);
  assert.ok(await loggedIn(fresh));
  assert.ok(await loggedIn(his), 'the other person stays logged in');
  assert.equal((await api.post('/api/login', { who: 'her', key: oldKey })).status, 401);
  assert.equal((await api.post('/api/start/look', { token: spare })).status, 410, 'her other links stop working too');
  const { flower_open } = await api.db.prepare("SELECT flower_open FROM accounts WHERE who = 'her'").first();
  assert.equal(flower_open, 1);
});

test('login needs the right key', async () => {
  const [key, salt] = [secret(), secret(16)];
  await api.account('his', { key, salt });

  const wrong = await api.post('/api/login', { who: 'his', key: secret() });
  assert.equal(wrong.status, 401);
  assert.deepEqual(await wrong.json(), { salt }, 'a login page may be older than the password');
  assert.equal(cookieOf(wrong), null);

  const right = await api.post('/api/login', { who: 'his', key });
  assert.equal(right.status, 200);
  assert.deepEqual(await right.json(), { who: 'his' });
  assert.ok(await loggedIn(cookieOf(right)));
});

test('his key does not open hers', async () => {
  const key = secret();
  await api.account('his', { key });
  await api.account('her');
  assert.equal((await api.post('/api/login', { who: 'her', key })).status, 401);
});

test('logging in before being set up is refused like a wrong password', async () => {
  assert.equal((await api.post('/api/login', { who: 'her', key: secret() })).status, 401);
});

test('the eleventh try from one address waits', async () => {
  await api.account('his');
  const wrong = (ip) => api.post('/api/login', { who: 'his', key: secret() }, { ip });
  for (let i = 0; i < 10; i++) assert.equal((await wrong('198.51.100.7')).status, 401);
  await api.setNow(START + 5 * MINUTE);
  const eleventh = await wrong('198.51.100.7');
  assert.equal(eleventh.status, 429);
  assert.deepEqual(await eleventh.json(), { minutes: 10 });
  assert.equal((await wrong('198.51.100.8')).status, 401, 'another address can still try');
  await api.setNow(START + 15 * MINUTE);
  assert.equal((await wrong('198.51.100.7')).status, 401, 'after 15 minutes it can try again');
});

test('one address cannot use up the tries of everyone else', async () => {
  const key = secret();
  await api.account('his', { key });
  for (let i = 0; i < 120; i++) await api.post('/api/login', { who: 'his', key: secret() }, { ip: '198.51.100.7' });
  assert.equal((await api.post('/api/login', { who: 'his', key }, { ip: '198.51.100.8' })).status, 200);
});

test('an account stops after 100 tries in an hour from any number of addresses', async () => {
  const key = secret();
  await api.account('his', { key });
  await api.account('her');
  const wrong = (n) => api.post('/api/login', { who: 'his', key: secret() }, { ip: `198.51.100.${n % 20}` });
  for (let i = 0; i < 100; i++) assert.equal((await wrong(i)).status, 401);
  assert.equal((await api.post('/api/login', { who: 'his', key })).status, 429);
  assert.equal((await api.post('/api/login', { who: 'her', key: secret() })).status, 401, 'the other account is not affected');
  await api.setNow(START + 60 * MINUTE);
  assert.equal((await api.post('/api/login', { who: 'his', key })).status, 200);
});

test('phones on the same IPv6 network share their tries', async () => {
  await api.account('his');
  const wrong = (ip) => api.post('/api/login', { who: 'his', key: secret() }, { ip });
  for (let i = 0; i < 10; i++) assert.equal((await wrong(`2001:db8:1:2::${i}`)).status, 401);
  assert.equal((await wrong('2001:db8:1:2:a:b:c:d')).status, 429);
  assert.equal((await wrong('2001:db8:1:3::1')).status, 401);
});

test('parallel tries are all counted', async () => {
  await api.account('her');
  const tries = await Promise.all(Array.from({ length: 30 }, () =>
    api.post('/api/login', { who: 'her', key: secret() })));
  const refused = tries.filter((r) => r.status === 401).length;
  assert.equal(refused, 10);
  assert.equal(tries.filter((r) => r.status === 429).length, 20);
});

test('logging in clears that address’s wrong tries', async () => {
  const key = secret();
  await api.account('his', { key });
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 9; i++) await api.post('/api/login', { who: 'his', key: secret() });
    assert.equal((await api.post('/api/login', { who: 'his', key })).status, 200);
  }
});

test('changing the password needs the old one and logs the other phones out', async () => {
  const key = secret();
  const newKey = secret();
  const here = await api.account('her', { key });
  const there = cookieOf(await api.post('/api/login', { who: 'her', key }));

  const wrong = await api.post('/api/password', { key: secret(), salt: secret(16), newKey }, { cookie: here });
  assert.equal(wrong.status, 403);
  assert.ok(await loggedIn(there), 'a wrong try changes nothing');
  assert.equal((await api.post('/api/password', { key, salt: secret(16), newKey })).status, 401);

  assert.equal((await api.post('/api/password', { key, salt: secret(16), newKey }, { cookie: here })).status, 200);
  assert.ok(await loggedIn(here));
  assert.equal(await loggedIn(there), false);
  assert.equal((await api.post('/api/login', { who: 'her', key })).status, 401);
  assert.equal((await api.post('/api/login', { who: 'her', key: newKey })).status, 200);
});

test('guessing the old password in settings is limited too', async () => {
  const cookie = await api.account('her');
  const guess = () => api.post('/api/password', { key: secret(), salt: secret(16), newKey: secret() }, { cookie });
  for (let i = 0; i < 10; i++) assert.equal((await guess()).status, 403);
  assert.equal((await guess()).status, 429);
});

test('logging out ends this login and no other', async () => {
  const key = secret();
  const here = await api.account('his', { key });
  const there = cookieOf(await api.post('/api/login', { who: 'his', key }));
  const out = await api.post('/api/logout', {}, { cookie: here });
  assert.equal(out.status, 200);
  assert.match(out.headers.get('Set-Cookie'), /^__Host-hh180=; .*Max-Age=0/);
  assert.equal(await loggedIn(here), false);
  assert.ok(await loggedIn(there));
});

test('logging out everywhere else keeps this login', async () => {
  const key = secret();
  const here = await api.account('his', { key });
  const there = cookieOf(await api.post('/api/login', { who: 'his', key }));
  const her = await api.account('her');
  assert.equal((await api.post('/api/logout-others', {}, { cookie: here })).status, 200);
  assert.ok(await loggedIn(here));
  assert.equal(await loggedIn(there), false);
  assert.ok(await loggedIn(her), 'the other person stays logged in');
});

test('nothing secret is stored readable', async () => {
  const token = await api.link('her');
  const key = secret();
  const start = await api.post('/api/start', { token, salt: secret(16), key });
  const cookie = cookieOf(start).split('=')[1];
  const unused = await api.link('his');
  const all = await api.everything();
  for (const hidden of [token, key, cookie, unused]) assert.ok(!all.includes(hidden));
});

test('the login cookie can’t be read by scripts, sent insecurely or set by a sister site', async () => {
  const start = await api.post('/api/start', { token: await api.link('her'), salt: secret(16), key: secret() });
  const parts = start.headers.get('Set-Cookie').split('; ');
  assert.match(parts[0], /^__Host-hh180=[\w-]{43}$/);
  for (const part of ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Max-Age=31536000']) {
    assert.ok(parts.includes(part), part);
  }
});

test('writes from another site are refused', async () => {
  const cookie = await api.account('her');
  for (const origin of ['https://example.com', 'null', 'http://site.test', '']) {
    const response = await api.post('/api/logout-others', {}, { cookie, origin });
    assert.equal(response.status, 403, `origin ${origin}`);
  }
});

test('a session lasts the whole 180 days', async () => {
  await api.setNow(at('2026-12-26 10:00'));
  const cookie = await api.account('her');
  await api.setNow(at('2027-06-29 23:59'));
  assert.ok(await loggedIn(cookie));
  await api.setNow(at('2027-12-27 10:00'));
  assert.equal(await loggedIn(cookie), false, 'and ends after a year');
});

test('answers are never kept by the browser', async () => {
  const cookie = await api.account('her');
  for (const response of [
    await api.post('/api/logout-others', {}, { cookie }),
    await api.post('/api/logout-others', {}),
    await api.post('/api/login', { who: 'her', key: secret() }),
  ]) assert.equal(response.headers.get('Cache-Control'), 'no-store');
});

test('malformed requests are refused and change nothing', async () => {
  const token = await api.link('her');
  const good = { token, salt: secret(16), key: secret() };
  for (const body of [
    { ...good, key: 'short' }, { ...good, salt: '' }, { ...good, salt: secret(17) }, { ...good, key: undefined },
    { ...good, key: { toString: 'x' } }, { ...good, token: 5 }, null, [], 'text', 7,
  ]) assert.equal((await api.post('/api/start', body)).status, 400, JSON.stringify(body));
  assert.equal((await api.post('/api/login', { who: 'them', key: secret() })).status, 400);
  assert.equal((await api.post('/api/start/look', { token })).status, 200, 'the link still works');
  assert.equal((await api.post('/api/nothing', {})).status, 404);
  assert.equal((await api.get('/api/login')).status, 404);
});
