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

  const [salt, key] = [secret(16), secret()];
  const fresh = await api.account('her', { salt, key });
  assert.equal(await loggedIn(old), false);
  assert.ok(await loggedIn(fresh));
  assert.ok(await loggedIn(his), 'the other person stays logged in');
  const withOld = await api.post('/api/login', { who: 'her', key: oldKey });
  assert.equal(withOld.status, 401);
  assert.deepEqual(await withOld.json(), { salt });
  assert.equal((await api.post('/api/login', { who: 'her', key })).status, 200, 'the new password works');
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
  assert.deepEqual(await right.json(), { who: 'his', given: false });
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
  for (const [after, minutes] of [[5 * MINUTE, 10], [5 * MINUTE + 1, 10], [6 * MINUTE, 9], [15 * MINUTE - 1, 1]]) {
    await api.setNow(START + after);
    const eleventh = await wrong('198.51.100.7');
    assert.equal(eleventh.status, 429);
    assert.deepEqual(await eleventh.json(), { minutes }, `after ${after} ms`);
  }
  assert.equal((await wrong('198.51.100.8')).status, 401, 'another address can still try');
  await api.setNow(START + 15 * MINUTE);
  for (let i = 0; i < 10; i++) assert.equal((await wrong('198.51.100.7')).status, 401, 'after 15 minutes it has ten tries again');
  assert.equal((await wrong('198.51.100.7')).status, 429);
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

// Strangers

/** Uses up every try at an account, from as many addresses as that takes. */
async function useUp(who) {
  for (let i = 0; i < 100; i++) await api.post('/api/login', { who, key: secret() }, { ip: `198.51.100.${i % 20}` });
  assert.equal((await api.post('/api/login', { who, key: secret() }, { ip: '192.0.2.1' })).status, 429);
}

test('strangers can’t keep out a device that has logged in before', async () => {
  const key = secret();
  for (const phone of [
    await api.account('his', { key }),
    cookieOf(await api.post('/api/login', { who: 'his', key })),
  ]) {
    await api.post('/api/logout', {}, { cookie: phone });
    await useUp('his');
    assert.equal((await api.post('/api/login', { who: 'his', key })).status, 429, 'a new device has to wait');
    const again = await api.post('/api/login', { who: 'his', key }, { cookie: phone });
    assert.equal(again.status, 200);
    assert.ok(await loggedIn(cookieOf(again)));
    await api.setNow(START + 60 * MINUTE);
  }
});

test('a device that has logged in before has ten tries of its own', async () => {
  const key = secret();
  const phone = await api.account('his', { key });
  const wrong = (cookie, ip) => api.post('/api/login', { who: 'his', key: secret() }, { cookie, ip });
  for (let i = 0; i < 10; i++) assert.equal((await wrong(phone, `198.51.100.${i}`)).status, 401);
  const eleventh = await wrong(phone, '198.51.100.99');
  assert.equal(eleventh.status, 429);
  assert.deepEqual(await eleventh.json(), { minutes: 15 });
  assert.equal((await wrong(null, '198.51.100.99')).status, 401, 'others are not affected');
  await api.setNow(START + 15 * MINUTE);
  assert.equal((await api.post('/api/login', { who: 'his', key }, { cookie: phone })).status, 200);
});

test('a device is only known to the accounts that logged in on it', async () => {
  const key = secret();
  await api.account('her', { key });
  const his = await api.account('his');
  await useUp('her');
  assert.equal((await api.post('/api/login', { who: 'her', key }, { cookie: his })).status, 429);

  // One phone for both: her login doesn't make the phone forget him.
  await api.setNow(START + 60 * MINUTE);
  const both = await api.post('/api/login', { who: 'her', key }, { cookie: his });
  assert.equal(both.status, 200);
  await useUp('his');
  await useUp('her');
  for (const who of ['his', 'her']) {
    assert.equal((await api.post('/api/login', { who, key: secret() }, { cookie: cookieOf(both) })).status, 401, who);
  }
});

test('a device is forgotten a year after its last login', async () => {
  const key = secret();
  const phone = await api.account('his', { key });
  const logIn = () => api.post('/api/login', { who: 'his', key }, { cookie: phone });
  await api.setNow(START + 365 * DAY - 1);
  await useUp('his');
  assert.equal((await logIn()).status, 200, 'still known');

  await api.setNow(START + 730 * DAY);
  await useUp('his');
  assert.equal((await logIn()).status, 429, 'a stranger again');
  await api.setNow(START + 730 * DAY + 60 * MINUTE);
  assert.equal((await logIn()).status, 200);
  for (const [table, rows] of [['devices', 1], ['sessions', 1], ['attempts', 1]]) {
    assert.equal(await api.db.prepare(`SELECT count(*) AS n FROM ${table}`).first('n'), rows, `nothing old stays in ${table}`);
  }
});

test('a made-up device has no tries of its own', async () => {
  const key = secret();
  await api.account('his', { key });
  // Someone could have put it there. What a device is known by from now on is a secret of this login.
  const madeUp = `__Host-hh180-device=${secret()}`;
  const response = await api.post('/api/login', { who: 'his', key }, { cookie: madeUp });
  assert.equal(response.status, 200);
  assert.equal(cookieOf(response).includes(madeUp), false);

  const wrong = () => api.post('/api/login', { who: 'his', key: secret() }, { cookie: `__Host-hh180-device=${secret()}` });
  for (let i = 0; i < 10; i++) assert.equal((await wrong()).status, 401);
  assert.equal((await wrong()).status, 429);
});

test('strangers can’t stop someone who is logged in from changing the password', async () => {
  const key = secret();
  const cookie = await api.account('her', { key });
  await useUp('her');
  assert.equal((await api.post('/api/password', { key, salt: secret(16), newKey: secret() }, { cookie })).status, 200);
});

test('however many tries strangers make, they can’t use up the database’s free allowance', async () => {
  await api.account('his');
  const wrong = (n) => api.post('/api/login', { who: 'his', key: secret() }, { ip: `2001:db8:0:${n.toString(16)}::1` });
  await Promise.all(Array.from({ length: 95 }, (_, n) => wrong(n)));
  await api.rows();
  assert.equal((await wrong(95)).status, 401);
  assert.ok((await api.rows()).read <= 20, 'a try doesn’t look at every other one');
  for (let n = 96; n < 100; n++) await wrong(n);
  await api.rows();
  for (let n = 100; n < 150; n++) assert.equal((await wrong(n)).status, 429);
  assert.equal((await api.rows()).written, 0, 'once an account has no tries left, nothing more is written');
});

test('phones on the same IPv6 network share their tries', async () => {
  await api.account('his');
  const wrong = (ip) => api.post('/api/login', { who: 'his', key: secret() }, { ip });
  for (let i = 0; i < 10; i++) assert.equal((await wrong(`2001:db8:1:2::${i}`)).status, 401);
  assert.equal((await wrong('2001:db8:1:2:a:b:c:d')).status, 429);
  assert.equal((await wrong('2001:db8:1:3::1')).status, 401);

  // An address can be written shorter where it has zeros, and is still the same one.
  for (const [network, others] of [
    [['2001:db8:5::1', '2001:db8:5::2', '2001:db8:5:0:a:b:c:d'], ['2001:db8:5:1::1', '2001:db8:0:5::1']],
    [['2001:db8::1:2:3:4:5', '2001:db8:0:1::9'], ['2001:db8::1', '2001:db8:0:2::9', '2a00:db8:0:1::9']],
    [['2001:db8:1:23::1', '2001:db8:1:23:4::'], ['2001:db8:12:3::1']],
  ]) {
    await api.db.prepare('DELETE FROM attempts').run();
    for (let i = 0; i < 10; i++) assert.equal((await wrong(network[i % network.length])).status, 401);
    for (const ip of network) assert.equal((await wrong(ip)).status, 429, ip);
    for (const ip of others) assert.equal((await wrong(ip)).status, 401, ip);
  }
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

test('the same password change sent twice counts once', async () => {
  // What happens when the first answer gets lost and the button is tapped again.
  const [key, newKey, salt] = [secret(), secret(), secret(16)];
  const cookie = await api.account('her', { key });
  const change = () => api.post('/api/password', { key, salt, newKey }, { cookie });
  assert.equal((await change()).status, 200);
  assert.equal((await change()).status, 200);
  assert.equal((await api.post('/api/login', { who: 'her', key: newKey })).status, 200);

  const other = await api.post('/api/password', { key, salt, newKey: secret() }, { cookie });
  assert.equal(other.status, 403, 'the old password is no way in, even right after');
  assert.deepEqual(await other.json(), { salt }, 'the page may not know which salt is in use');
  assert.equal((await api.post('/api/login', { who: 'her', key: newKey })).status, 200);
});

test('guessing the old password in settings is limited too', async () => {
  let key = secret();
  const cookie = await api.account('her', { key });
  const guess = () => api.post('/api/password', { key: secret(), salt: secret(16), newKey: secret() }, { cookie });
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < 9; i++) assert.equal((await guess()).status, 403);
    const newKey = secret();
    assert.equal((await api.post('/api/password', { key, salt: secret(16), newKey }, { cookie })).status, 200, 'the right one clears the wrong tries');
    key = newKey;
  }
  for (let i = 0; i < 10; i++) assert.equal((await guess()).status, 403);
  const eleventh = await guess();
  assert.equal(eleventh.status, 429);
  assert.deepEqual(await eleventh.json(), { minutes: 15 });
  await api.setNow(START + 15 * MINUTE);
  assert.equal((await guess()).status, 403);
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
  const cookies = cookieOf(start).split('; ').map((cookie) => cookie.split('=')[1]);
  assert.equal(cookies.length, 2);
  const unused = await api.link('his');
  const all = await api.everything();
  for (const hidden of [token, key, ...cookies, unused]) assert.ok(!all.includes(hidden));
});

test('cookies can’t be read by scripts, sent insecurely or set by a sister site', async () => {
  const start = await api.post('/api/start', { token: await api.link('her'), salt: secret(16), key: secret() });
  const cookies = start.headers.getSetCookie().map((cookie) => cookie.split('; '));
  assert.deepEqual(cookies.map(([first]) => first.split('=')[0]), ['__Host-hh180', '__Host-hh180-device']);
  for (const [first, ...parts] of cookies) {
    assert.match(first, /=[\w-]{43}$/);
    for (const part of ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Max-Age=31536000']) {
      assert.ok(parts.includes(part), part);
    }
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
  await api.setNow(at('2027-12-26 10:00') - 1);
  assert.ok(await loggedIn(cookie));
  await api.setNow(at('2027-12-26 10:00'));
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

test('a request that is longer than any this site makes is not read', async () => {
  const cookie = await api.account('his');
  for (const stream of [false, true]) {
    const send = (letters) => api.post('/api/note', { page: 'day-1', text: 'a', rev: 0, more: 'a'.repeat(letters) }, { cookie, stream });
    assert.equal((await send(60_000)).status, 413, `stream: ${stream}`);
    assert.equal((await send(40_000)).status, 200, `stream: ${stream}`);
    await api.db.prepare('DELETE FROM notes').run();
  }
});

test('malformed requests are refused and change nothing', async () => {
  const token = await api.link('her');
  const good = { token, salt: secret(16), key: secret() };
  for (const body of [
    { ...good, key: 'short' }, { ...good, salt: '' }, { ...good, salt: secret(17) }, { ...good, key: undefined },
    { ...good, key: { toString: 'x' } }, { ...good, token: 5 }, null, [], 'text', 7,
  ]) assert.equal((await api.post('/api/start', body)).status, 400, JSON.stringify(body));
  // One letter more, in front or behind, is not the same thing.
  const key = secret();
  const his = await api.account('his', { key });
  for (const [to, body, options] of [
    ['/api/start', good],
    ['/api/start/look', { token }],
    ['/api/login', { who: 'his', key }],
    ['/api/password', { key, salt: secret(16), newKey: secret() }, { cookie: his }],
  ]) {
    for (const [name, value] of Object.entries(body)) {
      for (const odd of [`a${value}`, `${value}a`, `${value}\n`, `\n${value}`, '', null, undefined]) {
        // Without the password they have, only whoever has just logged in with the one they were given can choose another.
        const status = to === '/api/password' && name === 'key' && odd === undefined ? 403 : 400;
        assert.equal((await api.post(to, { ...body, [name]: odd }, options)).status, status, `${to}, ${name}: ${JSON.stringify(odd)}`);
      }
    }
  }
  assert.equal(await api.db.prepare('SELECT count(*) AS n FROM attempts').first('n'), 0, 'none of these is a try');
  assert.equal((await api.post('/api/login', { who: 'them', key: secret() })).status, 400);
  assert.equal((await api.post('/api/start/look', { token })).status, 200, 'the link still works');
  assert.equal((await api.post('/api/nothing', {})).status, 404);
  assert.equal((await api.get('/api/login')).status, 404);
});
