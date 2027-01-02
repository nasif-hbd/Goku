// Reminders to drink water: when they are due, that each arrives once, and that only the phone it's for can read it.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import { dueAt, nextAfter, timesOf } from '../src/reminders.js';
import { PLAN } from '../src/plan.js';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { at, DAY, secret, SITE, startApi, UPLOAD } from './helpers.js';
import { assertSound, tagsOf, textOf } from './html.js';

let api;
let his;
let her;
const NOON = at('2027-01-10 12:00');

/** What the site has sent out: { url, headers, body }. */
let sent = [];
/** How the push services answer, by address. */
const answers = new Map();
const outside = async (request) => {
  sent.push({ url: request.url, headers: Object.fromEntries(request.headers), body: Buffer.from(await request.arrayBuffer()) });
  const answer = answers.get(request.url) ?? 201;
  if (answer === 'gone') throw new Error('nobody there');
  return new Response(null, { status: answer });
};

before(async () => { api = await startApi({ now: NOON, outside }); });
beforeEach(async () => {
  await api.clear();
  await api.setNow(NOON);
  answers.clear();
  sent = [];
  [his, her] = await Promise.all([api.account('his'), api.account('her')]);
});
after(() => api.stop());

const post = (cookie, to, body) => api.post(`/api/${to}`, body, { cookie });

/** A phone's subscription, as a browser makes it, and how that phone reads what comes in. */
function newPhone(host = 'https://push.example') {
  const pair = createECDH('prime256v1');
  pair.generateKeys();
  const auth = randomBytes(16);
  const endpoint = `${host}/send/${secret(12)}`;
  return {
    endpoint,
    body: { endpoint, p256dh: pair.getPublicKey('base64url'), auth: auth.toString('base64url') },
    /** RFC 8291, with nothing of the site's own code. */
    read(body) {
      const [salt, size, length] = [body.subarray(0, 16), body.readUInt32BE(16), body[20]];
      const [from, sealed] = [body.subarray(21, 21 + length), body.subarray(21 + length)];
      assert.ok(sealed.length <= size && length === 65);
      const shared = hkdfSync('sha256', pair.computeSecret(from), auth, Buffer.concat([Buffer.from('WebPush: info\0'), pair.getPublicKey(), from]), 32);
      const make = (what, bytes) => Buffer.from(hkdfSync('sha256', shared, salt, `Content-Encoding: ${what}\0`, bytes));
      const open = createDecipheriv('aes-128-gcm', make('aes128gcm', 16), make('nonce', 12)).setAuthTag(sealed.subarray(-16));
      const text = Buffer.concat([open.update(sealed.subarray(0, -16)), open.final()]);
      assert.equal(text.at(-1), 2, 'the last record');
      return JSON.parse(text.subarray(0, -1));
    },
  };
}
/** Switches a phone on, and forgets what it was sent for that. */
async function turnOn(cookie, phone = newPhone()) {
  assert.equal((await post(cookie, 'reminders', phone.body)).status, 200);
  sent = [];
  return phone;
}
/** The clock ticks at this time. Returns which phones were reminded. */
async function tick(time) {
  sent = [];
  await api.setNow(typeof time === 'number' ? time : at(time));
  const response = await api.get('/clock');
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'The clock has ticked.\n', 'it says nothing about anybody');
  return sent.map(({ url }) => url);
}
const clockOf = (minutes) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

// When

test('ten times a day to begin with, from 8:00 to 21:30', () => {
  assert.deepEqual(timesOf(PLAN).map(clockOf), ['8:00', '9:30', '11:00', '12:30', '14:00', '15:30', '17:00', '18:30', '20:00', '21:30']);
});

test('any hours and any number are spread evenly, also past midnight', () => {
  const times = (first, last, count) => timesOf({ first, last, times: count }).map(clockOf);
  assert.deepEqual(times(480, 1290, 1), ['8:00']);
  assert.deepEqual(times(480, 1290, 2), ['8:00', '21:30']);
  assert.deepEqual(times(540, 1080, 4), ['9:00', '12:00', '15:00', '18:00']);
  assert.deepEqual(times(1095, 255, 4), ['18:15', '21:35', '24:55', '28:15']);
  assert.deepEqual(times(600, 600, 5), ['10:00']);
  assert.deepEqual(times(600, 610, 20), ['10:00', '10:05', '10:10'], 'never more often than every five minutes');
});

test('a reminder is due from its time on, for half an hour', () => {
  const due = (time, plan = PLAN) => { const ms = dueAt(plan, at(time)); return ms && new Date(ms + 6 * 3_600_000).toISOString().slice(0, 16).replace('T', ' '); };
  assert.equal(due('2027-01-10 07:59'), null);
  assert.equal(due('2027-01-10 08:00'), '2027-01-10 08:00');
  assert.equal(due('2027-01-10 08:29'), '2027-01-10 08:00');
  assert.equal(due('2027-01-10 08:30'), null);
  assert.equal(due('2027-01-10 21:45'), '2027-01-10 21:30');
  const night = { first: 1080, last: 240, times: 6 }; // 18:00 to 4:00
  assert.equal(due('2027-01-11 02:03', night), '2027-01-11 02:00');
  assert.equal(due('2027-01-11 04:10', night), '2027-01-11 04:00');
  assert.equal(due('2027-01-11 06:00', night), null);
});

test('each says when the next one is', () => {
  assert.equal(nextAfter(PLAN, at('2027-01-10 08:00')), 'The next one is at 9:30.');
  assert.equal(nextAfter(PLAN, at('2027-01-10 21:30')), 'That’s the last one for today.');
  assert.equal(nextAfter({ first: 1080, last: 240, times: 6 }, at('2027-01-10 22:00')), 'The next one is at 0:00.');
});

test('whole days of ticks bring ten reminders a day, whenever the clock ticks', async () => {
  const phone = await turnOn(her);
  let count = 0;
  for (let time = at('2027-01-11 00:02'); time < at('2027-01-12 00:00'); time += 5 * 60_000) count += (await tick(time)).filter((url) => url === phone.endpoint).length;
  assert.equal(count, 10);
});

// How

test('switching on sends one right away, which only that phone can read', async () => {
  const phone = newPhone();
  const before = await api.everything();
  assert.equal((await post(her, 'reminders', phone.body)).status, 200);
  assert.equal(sent.length, 1);
  const [{ url, headers, body }] = sent;
  assert.equal(url, phone.endpoint);
  assert.deepEqual(phone.read(body), { title: 'Reminders are on', body: 'This is what they look like. The next one is at 12:30.', who: 'her', log: false });
  assert.throws(() => newPhone().read(body));
  assert.equal(headers['content-encoding'], 'aes128gcm');
  assert.equal(headers.topic, 'water');
  assert.equal(headers.urgency, 'high');
  assert.ok(Number(headers.ttl) <= 1800, 'an old one is worth nothing');

  // RFC 8292: who sends it, for whom, and until when, signed with the site's own key.
  const [, token, key] = /^vapid t=([\w.-]+), k=([\w-]+)$/.exec(headers.authorization);
  const [head, claims, signature] = token.split('.');
  const bytes = Buffer.from(key, 'base64url');
  const own = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: bytes.subarray(1, 33).toString('base64url'), y: bytes.subarray(33).toString('base64url') } });
  assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key: own, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
  assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url')), { typ: 'JWT', alg: 'ES256' });
  const { aud, exp, sub } = JSON.parse(Buffer.from(claims, 'base64url'));
  assert.equal(aud, 'https://push.example');
  assert.ok(exp > NOON / 1000 && exp <= NOON / 1000 + DAY / 1000);
  assert.match(sub, /^https:\/\//);
  assert.equal(tagsOf(await (await api.get('/water', { cookie: her })).text()).find((t) => 'data-key' in t.attrs).attrs['data-key'], key, 'the page gives the browser the same key');

  const stored = await api.everything();
  assert.notEqual(stored, before);
  for (const secretPart of [phone.endpoint, phone.body.auth, phone.body.p256dh]) assert.ok(!stored.includes(secretPart), 'the address is sealed');
});

test('a reminder says nothing about anybody', async () => {
  const phone = await turnOn(his);
  await tick('2027-01-10 12:32');
  const { who, log, ...shown } = phone.read(sent[0].body);
  assert.deepEqual(shown, { title: 'Time for a glass of water', body: 'The next one is at 14:00.' });
  assert.deepEqual([who, log], ['his', true]);
  await tick('2027-07-10 12:32');
  assert.equal(phone.read(sent[0].body).log, false, 'after the last day there is nothing to write it down in');
});

test('each one is sent once, however often the clock ticks', async () => {
  const phone = await turnOn(her);
  assert.deepEqual(await tick('2027-01-10 12:29'), []);
  const ticks = await Promise.all([1, 2, 3].map(() => api.setNow(at('2027-01-10 12:31')).then(() => api.get('/clock'))));
  assert.deepEqual(ticks.map(({ status }) => status), [200, 200, 200]);
  assert.equal(sent.length, 1);
  assert.deepEqual(await tick('2027-01-10 12:36'), []);
  assert.deepEqual(await tick('2027-01-10 14:01'), [phone.endpoint]);
});

test('switched on a moment after a time, the first one is the next', async () => {
  await api.setNow(at('2027-01-10 12:35'));
  const phone = await turnOn(her);
  assert.deepEqual(await tick('2027-01-10 12:40'), []);
  assert.deepEqual(await tick('2027-01-10 14:00'), [phone.endpoint]);
});

test('each person has their own hours, for all of their devices', async () => {
  const [phone, laptop, other] = [await turnOn(her), await turnOn(her), await turnOn(his)];
  assert.equal((await post(her, 'plan', { first: 1080, last: 240, times: 6 })).status, 200);
  assert.deepEqual(await tick('2027-01-10 14:00'), [other.endpoint]);
  assert.deepEqual((await tick('2027-01-10 18:03')).sort(), [phone.endpoint, laptop.endpoint].sort());
  assert.deepEqual((await tick('2027-01-11 02:03')).sort(), [phone.endpoint, laptop.endpoint].sort());
  for (const odd of [{ first: -1, last: 600, times: 5 }, { first: 0, last: 1440, times: 5 }, { first: 0, last: 600, times: 0 }, { first: 0, last: 600, times: 21 }, { first: 0, last: 600 }, { first: '8:00', last: 600, times: 3 }]) {
    assert.equal((await post(her, 'plan', odd)).status, 400, JSON.stringify(odd));
  }
});

test('the Android app is told when to remind, so that it can do that by itself', async () => {
  const planned = async (cookie) => (await post(cookie, 'reminders/plan', {})).json();
  const ms = (day) => at(`${new Date(Date.UTC(2027, 0, day)).toISOString().slice(0, 10)} 00:00`);
  const days = [ms(1), ms(181)];
  assert.deepEqual(await planned(her), { who: 'her', times: timesOf(PLAN), pauses: [], days });

  await post(his, 'plan', { first: 22 * 60, last: 60, times: 4 });
  const { times } = await planned(his);
  assert.deepEqual(times, [1320, 1380, 1440, 1500], 'a day may end after midnight');

  await post(her, 'course', { start: 'today' });
  await post(her, 'course', { pause: 3 });
  assert.deepEqual((await planned(her)).pauses, [[ms(10), ms(13)]]);
  await post(his, 'course', { start: 'today' });
  await post(his, 'course', { pause: 0 });
  assert.deepEqual((await planned(his)).pauses, [[ms(10), null]], 'nobody knows the end yet');
  assert.equal((await api.post('/api/reminders/plan', {})).status, 401);
});

test('they end when they are switched off, and when the login that switched them on ends', async () => {
  const phone = await turnOn(her);
  const look = async (cookie, { endpoint } = phone) => (await (await post(cookie, 'reminders/look', { endpoint })).json()).on;
  assert.deepEqual([await look(her), await look(his)], [true, false]);
  assert.equal((await post(his, 'reminders/off', { endpoint: phone.endpoint })).status, 200);
  assert.equal(await look(her), true, 'nobody else can switch them off');
  assert.equal((await post(her, 'reminders/off', { endpoint: phone.endpoint })).status, 200);
  assert.equal(await look(her), false);
  assert.deepEqual(await tick('2027-01-10 14:00'), []);

  await turnOn(her, phone);
  await post(her, 'logout', {});
  assert.deepEqual(await tick('2027-01-10 15:30'), []);
});

test('a phone that changes hands is only reminded for the one who switched it on last', async () => {
  const phone = await turnOn(her);
  await turnOn(his, phone);
  assert.deepEqual(await tick('2027-01-10 14:00'), [phone.endpoint]);
  assert.equal(phone.read(sent[0].body).who, 'his');
});

test('a phone that is gone is forgotten, and one that can’t be reached is tried again', async () => {
  const [gone, busy, broken] = [await turnOn(her), await turnOn(her), await turnOn(his)];
  answers.set(gone.endpoint, 410);
  answers.set(busy.endpoint, 503);
  answers.set(broken.endpoint, 'gone');
  assert.equal((await tick('2027-01-10 14:00')).length, 3);
  answers.clear();
  assert.deepEqual((await tick('2027-01-10 14:05')).sort(), [busy.endpoint, broken.endpoint].sort());
  assert.deepEqual(await tick('2027-01-10 14:10'), []);
});

test('where the first one can’t be sent, it says so and nothing is switched on', async () => {
  const phone = newPhone();
  answers.set(phone.endpoint, 403);
  assert.equal((await post(her, 'reminders', phone.body)).status, 424);
  answers.clear();
  assert.deepEqual(await tick('2027-01-10 14:00'), []);
});

test('a browser that got another address by itself says so, and nobody sees a message for that', async () => {
  const [before, now] = [await turnOn(her), newPhone()];
  assert.equal((await post(her, 'reminders', { ...now.body, renewed: true })).status, 200);
  assert.equal((await post(her, 'reminders/off', { endpoint: before.endpoint })).status, 200);
  assert.deepEqual(sent, []);
  assert.deepEqual(await tick('2027-01-10 14:00'), [now.endpoint]);
});

test('only what a browser would send is taken', async () => {
  const { body } = newPhone();
  for (const odd of [{ endpoint: 'http://push.example/x' }, { endpoint: 'push.example' }, { endpoint: `${SITE}/clock` }, { endpoint: `https://push.example/${'x'.repeat(2000)}` }, { endpoint: 5 }, { endpoint: undefined },
    { p256dh: 'short' }, { p256dh: undefined }, { p256dh: Buffer.alloc(65).toString('base64url') }, { auth: 'short' }, { auth: null }]) {
    assert.equal((await post(her, 'reminders', { ...body, ...odd })).status, 400, JSON.stringify(odd));
  }
  assert.equal((await api.post('/api/reminders', body)).status, 401);
  assert.equal(sent.length, 0);
});

test('a person has at most ten devices, and the oldest makes room', async () => {
  const phones = [];
  for (let i = 0; i < 12; i++) {
    await api.setNow(NOON + i * 1000);
    phones.push(await turnOn(her));
  }
  assert.deepEqual((await tick('2027-01-10 14:00')).sort(), phones.slice(2).map(({ endpoint }) => endpoint).sort());
});

test('the clock that the guide and the page tell somebody to make opens the site’s address', async () => {
  const guide = readFileSync(new URL('../START-HERE.md', import.meta.url), 'utf8');
  const code = /```js\n([^]*?)```/.exec(guide)[1].replace(/^ {3}/gm, '').trim();
  await api.db.prepare("DELETE FROM keys WHERE name = 'clock'").run();
  const html = await (await api.get('/water', { cookie: his })).text();
  assert.ok(html.replaceAll(SITE, 'https://180.ylarena.online').includes(`<code>${code}</code>`), 'both say the same');
  assert.ok(guide.includes('`*/5 * * * *`'));

  const opened = [];
  const clock = new Miniflare(convertV4MiniflareOptions({ modules: true, script: code, compatibilityDate: '2026-12-01',
    outboundService: async (request) => { opened.push([request.method, request.url]); return api.get(new URL(request.url).pathname); } }));
  try {
    const phone = await turnOn(her);
    await api.setNow(at('2027-01-10 14:02'));
    sent = [];
    await (await clock.getWorker()).scheduled({ cron: '*/5 * * * *' });
    assert.deepEqual(opened, [['GET', 'https://180.ylarena.online/clock']]);
    assert.deepEqual(sent.map(({ url }) => url), [phone.endpoint]);
  } finally {
    await clock.dispose();
  }
});

test('put online with a few commands, the site has a clock of its own', { skip: UPLOAD && 'an upload can’t have one' }, async () => {
  const phone = await turnOn(her);
  sent = [];
  await api.setNow(at('2027-01-10 14:02'));
  await api.wake();
  assert.deepEqual(sent.map(({ url }) => url), [phone.endpoint]);
  const { triggers, routes: [{ pattern }] } = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  assert.deepEqual(triggers, { crons: ['*/5 * * * *'] });
  assert.match(readFileSync(new URL('../src/index.js', import.meta.url), 'utf8'), new RegExp(`site: 'https://${pattern}'`));
});

// The page about water

test('the page about water has the day, the reminders and the size of a glass, in every look', async () => {
  await post(her, 'water', { id: 'glass-1', on: true });
  for (const chosen of ['', '; hh180-style=dahlia', '; hh180-style=coffee']) {
    const html = await (await api.get('/water', { cookie: her + chosen })).text();
    assertSound(html, `/water${chosen}`);
    assert.match(textOf(html), /0\.25 of 3 litres/);
    assert.match(textOf(html), /12:00 250 ml/, 'every glass with its time');
    assert.match(textOf(html), /10 times a day, from 8:00 to 21:30/);
    const values = Object.fromEntries(tagsOf(html).filter((t) => t.name === 'input' && t.attrs.name).map(({ attrs }) => [attrs.name, attrs.value]));
    assert.deepEqual([values.first, values.last, values.times, values.glass, values.goal], ['08:00', '21:30', '10', '250', '3000']);
  }
  assert.equal((await api.get('/water')).headers.get('Location'), '/login?to=%2Fwater');
});

test('before Day 1 and after the last day there is no day to fill in, but reminders all the same', async () => {
  for (const [moment, words] of [['2026-12-31 20:00', /Day 1/], ['2027-07-01 12:00', /days are over/]]) {
    await api.setNow(at(moment));
    const html = await (await api.get('/water', { cookie: her })).text();
    assertSound(html, moment);
    assert.match(textOf(html), words);
    assert.doesNotMatch(html, /data-do="drink"/);
    assert.match(html, /data-do="remind"/);
  }
});

test('as long as nothing makes the clock tick, the page says so, and how to change that', async () => {
  const page = async () => (await api.get('/water', { cookie: his })).text();
  await api.db.prepare("DELETE FROM keys WHERE name = 'clock'").run();
  const html = await page();
  assert.match(textOf(html), /Nothing makes the site’s clock tick yet/);
  assert.match(html, new RegExp(`${SITE.replaceAll('.', '\\.')}/clock`));
  assert.match(textOf(html), /\*\/5 \* \* \* \*/);
  await tick('2027-01-10 12:05');
  assert.match(textOf(await page()), /The site’s clock is ticking/);
  await api.setNow(at('2027-01-10 12:50'));
  assert.match(textOf(await page()), /hasn’t ticked since 12:05 on Sunday 10 January/);
});
