// The companion: what it is asked, what it gets to know, and what becomes of its answers.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { at, secret, startApi } from './helpers.js';
import { assertSays, assertSound, tagsOf, textOf } from './html.js';

let api;
let his;
let her;
const KEY = `key-${secret(12)}`;

/** What the site has asked, and what it is to hear. */
let asked = [];
let answer;
const says = (reply, actions = []) => () => Response.json({ candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: JSON.stringify({ reply, actions }) }] } }] });
const fails = (status, details) => () => Response.json({ error: { status: 'X', details } }, { status });
const outside = async (request) => {
  asked.push({ url: request.url, key: request.headers.get('x-goog-api-key'), body: await request.json() });
  return answer();
};

before(async () => { api = await startApi({ now: at('2027-01-10 12:00'), bindings: { GEMINI_API_KEY: KEY }, outside }); });
beforeEach(async () => {
  await api.clear();
  await api.setNow(at('2027-01-10 12:00'));
  asked = [];
  answer = says('Hello.');
  [his, her] = await Promise.all([api.account('his'), api.account('her')]);
});
after(() => api.stop());

const post = (cookie, to, body) => api.post(`/api/${to}`, body, { cookie });
const ask = (cookie, text, { chat = 'chat-1', id = secret(6) } = {}) => post(cookie, 'ask', { chat, id, text });
const read = async (path, cookie) => (await api.get(path, { cookie })).text();
const instructions = () => asked.at(-1).body.systemInstruction.parts[0].text;

test('a question gets an answer, and both stay', async () => {
  answer = says('Try <b>one</b> glass.\nThen another.');
  const response = await ask(her, 'What <i>now</i>?');
  assert.equal(response.status, 200);
  assertSays(`<body${(await response.json()).html}`, ['What <i>now</i>?', 'Try <b>one</b> glass.', 'Then another.'], 'the answer');
  const page = await read('/companion/chat-1', her);
  assertSound(page, 'the conversation');
  assertSays(page, ['What <i>now</i>?', 'Try <b>one</b> glass.', 'Then another.'], 'the conversation');
  const list = await read('/companion', her);
  assertSound(list, 'the list');
  assert.equal(tagsOf(list).filter((t) => t.attrs.href === '/companion/chat-1').length, 1);
  assert.doesNotMatch(await api.everything(), /glass|What/, 'sealed');
});

test('it’s asked in the way Google wants it, with the key where nobody else sees it', async () => {
  await ask(her, 'First');
  answer = says('Second answer.');
  await ask(her, 'Second');
  const [, { url, key, body }] = asked;
  assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent');
  assert.equal(key, KEY);
  assert.deepEqual(body.contents, [
    { role: 'user', parts: [{ text: 'First' }] }, { role: 'model', parts: [{ text: 'Hello.' }] }, { role: 'user', parts: [{ text: 'Second' }] },
  ]);
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  for (const path of ['/companion', '/companion/chat-1', '/settings']) assert.doesNotMatch(await read(path, her), new RegExp(KEY));
  await ask(her, 'Another', { chat: 'chat-2' });
  assert.equal(asked.at(-1).body.contents.length, 1, 'each conversation by itself');
  for (let i = 0; i < 12; i++) await ask(her, `More ${i}`);
  assert.equal(asked.at(-1).body.contents.length, 21, 'only the last ones of a long conversation');
  assert.equal(asked.at(-1).body.contents[0].role, 'user');
});

test('nothing about a person goes along until they allow it, and never what is most private', async () => {
  await post(her, 'note', { page: 'day-10', text: 'Peppermint note', rev: 0 });
  await post(her, 'page', { id: 'a', rev: 0, title: 'Lighthouse page', topic: '', link: '', text: 'Lighthouse text' });
  await post(her, 'answer', { day: 10, question: 'much', answer: 1 });
  await post(her, 'mark', { day: 10, what: 'skin', on: true });
  await post(her, 'water', { id: 'g', on: true, ml: 730 });
  await post(her, 'mood', { day: 10, mood: 'radiant' });
  await post(her, 'rituals', { day: 10, add: { id: 'stretch', title: 'Stretch slowly', time: 'evening' } });

  await ask(her, 'Hi');
  assert.doesNotMatch(JSON.stringify(asked), /her180|her title|730|adiant|Stretch slowly|Peppermint|Lighthouse|Weather|to rain|How much|"A lot/);
  assert.match(textOf(await read('/companion', her)), /It only knows what you write to it/);
  assert.equal((await post(her, 'plan', { share: true })).status, 200);
  await ask(her, 'Hi again');
  for (const known of [/Day 10/, /her title 10/, /her body 10, see that page/, /her tonight 10/, /730/, /Radiant/, /Stretch slowly/]) assert.match(instructions(), known);
  assert.doesNotMatch(JSON.stringify(asked), /Peppermint|Lighthouse|Weather|to rain|How much|"A lot/, 'notes, the notebook and the private questions stay here');
  await post(her, 'plan', { share: false });
  await ask(her, 'And now');
  assert.doesNotMatch(instructions(), /her title 10|730/);
  await ask(his, 'Hello');
  assert.doesNotMatch(JSON.stringify(asked.at(-1)), /her title|730|Radiant/);
});

test('what it offers to do happens only after a tap, and once', async () => {
  answer = says('I can do these.', [
    { type: 'add_ritual', title: 'Stretch', time: 'morning' }, { type: 'log_water', ml: 300 }, { type: 'add_page', title: 'Breakfasts', text: 'Oats, eggs' },
    { type: 'delete_everything' }, { type: 'log_water', ml: 99_999 }, { type: 'add_ritual', title: '', time: 'morning' }, 'nonsense', null,
  ]);
  const { html } = await (await ask(her, 'Help me', { id: 'turn-1' })).json();
  const offers = tagsOf(html).filter((t) => t.attrs['data-do'] === 'offer');
  assert.equal(offers.length, 3, 'what makes no sense isn’t offered');
  assert.match(textOf(`<body${html}`), /Add “Stretch” to your rituals.*Write down 300 ml of water.*Keep “Breakfasts” in your notebook/);
  assert.doesNotMatch(await read('/day/10', her), /Stretch/);

  const take = (action, cookie = her) => post(cookie, 'companion/do', { chat: 'chat-1', turn: 'turn-1', action });
  for (const action of [0, 1, 2, 0, 1, 2]) {
    const done = await take(action);
    assert.equal(done.status, 200);
    assert.match(textOf(`<body${(await done.json()).html}`), /Done/);
  }
  const day = await read('/day/10', her);
  assert.equal(tagsOf(day).filter((t) => t.attrs['data-do'] === 'ritual').length, 1);
  assert.match(textOf(day), /0\.3 of 3 litres/);
  assert.match(await read('/notebook', her), /Breakfasts/);
  assert.equal((await take(3)).status, 404);
  assert.equal((await take(0, his)).status, 404, 'nobody else’s');
  assert.doesNotMatch(await read('/day/10', his), /Stretch/);
});

test('a ritual can be ticked by it if it knows about them', async () => {
  await post(her, 'plan', { share: true });
  await post(her, 'rituals', { day: 10, add: { id: 'stretch', title: 'Stretch slowly', time: 'evening' } });
  answer = says('Well done.', [{ type: 'tick_ritual', title: 'Stretch slowly' }, { type: 'tick_ritual', title: 'Never heard of' }]);
  const { html } = await (await ask(her, 'I stretched', { id: 'turn-1' })).json();
  assert.equal(tagsOf(html).filter((t) => t.attrs['data-do'] === 'offer').length, 1);
  assert.equal((await post(her, 'companion/do', { chat: 'chat-1', turn: 'turn-1', action: 0 })).status, 200);
  assert.match(textOf(await read('/day/10', her)), /1 of 1 done/);
});

test('where no answer comes, the page can say why, and nothing is kept', async () => {
  const wrong = [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }];
  const far = () => Response.json({ error: { status: 'FAILED_PRECONDITION', message: 'User location is not supported for the API use.' } }, { status: 400 });
  for (const [make, why, code] of [
    [fails(400, wrong), 'key', 400], [fails(403), 'key', 403], [fails(401), 'key', 401], [fails(404), 'model', 404], [fails(429), 'busy', 429], [far, 'place', 400],
    [fails(400), 'later', 400], [fails(500), 'later', 500], [fails(503), 'later', 503], [() => { throw new Error('no way there'); }, 'later', 500],
    [() => Response.json({ promptFeedback: { blockReason: 'SAFETY' } }), 'words', undefined], [() => Response.json({ candidates: [{ finishReason: 'SAFETY' }] }), 'words', undefined],
    [() => new Response('not json'), 'later', 200],
  ]) {
    answer = make;
    const response = await ask(her, 'Hello?');
    // Not 502 or 504: Cloudflare shows a page of its own in place of those, and nobody would hear why.
    assert.equal(response.status, 424, String(make));
    const said = await response.json();
    assert.deepEqual([said.why, said.code], [why, code], String(make));
  }
  assert.equal((await api.get('/companion/chat-1', { cookie: her })).status, 404, 'nothing was kept');
  answer = () => Response.json({ candidates: [{ content: { parts: [{ text: 'Just words, not what was asked for' }] } }] });
  assertSays(`<body${(await (await ask(her, 'Hello?')).json()).html}`, ['Just words, not what was asked for'], 'an answer all the same');
});

test('where one model can’t answer, another one is asked', async () => {
  const model = ({ url }) => /models\/([^:]+):/.exec(url)[1];
  for (const first of [fails(404), fails(429), fails(503), () => { throw new Error('no way there'); }, () => new Response('not json')]) {
    asked = [];
    answer = () => (asked.length === 1 ? first() : says('Hello again.')());
    assert.equal((await ask(her, 'Hello?')).status, 200, String(first));
    assert.equal(asked.length, 2);
    assert.notEqual(model(asked[0]), model(asked[1]));
  }
  // One that doesn't understand how it was asked hears the same in a simpler way.
  asked = [];
  answer = () => (asked.length === 1 ? fails(400)() : says('Hello again.')());
  assert.equal((await ask(her, 'Hello?')).status, 200);
  assert.equal(model(asked[0]), model(asked[1]));
  assert.deepEqual([asked[0], asked[1]].map(({ body }) => Boolean(body.generationConfig.responseSchema)), [true, false]);
  // Another model has the same key.
  asked = [];
  answer = fails(403);
  await ask(her, 'Hello?');
  assert.equal(asked.length, 1);
});

test('a question whose answer got lost isn’t asked twice', async () => {
  const first = await (await ask(her, 'Once', { id: 'same' })).json();
  const again = await (await ask(her, 'Once', { id: 'same' })).json();
  assert.equal(asked.length, 1);
  assert.equal(again.html, first.html);
});

test('questions have a length, conversations an end, and both can be thrown away', async () => {
  for (const odd of ['', '   ', 'x'.repeat(2001), 5, null]) assert.equal((await ask(her, odd)).status, 400, String(odd).slice(0, 9));
  for (const odd of ['', 'a/b', null]) assert.equal((await ask(her, 'Hi', { chat: odd })).status, 400);
  assert.equal((await api.post('/api/ask', { chat: 'a', id: 'b', text: 'c' })).status, 401);
  assert.equal(asked.length, 0);
  for (let i = 0; i < 30; i++) assert.equal((await ask(her, `Question ${i}`)).status, 200);
  assert.equal((await ask(her, 'One more')).status, 413);
  assert.doesNotMatch(await read('/companion/chat-1', her), /data-daily="ask"/, 'it says so, and has no box any more');
  for (let i = 2; i <= 20; i++) assert.equal((await ask(her, 'Hi', { chat: `chat-${i}` })).status, 200);
  assert.equal((await ask(her, 'Hi', { chat: 'chat-21' })).status, 413);
  assert.equal((await post(her, 'companion/remove', { chat: 'chat-1' })).status, 200);
  assert.equal((await api.get('/companion/chat-1', { cookie: her })).status, 404);
  assert.equal((await ask(her, 'Hi', { chat: 'chat-21' })).status, 200);
  assert.equal((await api.get('/companion/chat-2', { cookie: his })).status, 404, 'nobody else’s');
});

test('every look has the companion', async () => {
  answer = says('Of course.', [{ type: 'log_water', ml: 300 }]);
  await ask(her, 'Hi');
  for (const chosen of ['', '; hh180-style=dahlia', '; hh180-style=coffee']) {
    for (const path of ['/companion', '/companion/chat-1']) assertSound(await read(path, her + chosen), path + chosen);
  }
});

test('without a key the companion says how to get one, and asks nobody', async () => {
  const other = await startApi({ now: at('2027-01-10 12:00') });
  try {
    const cookie = await other.account('her');
    const page = await (await other.get('/companion', { cookie })).text();
    assertSound(page, 'without a key');
    assert.match(textOf(page), /isn’t switched on yet.*GEMINI_API_KEY/);
    assert.doesNotMatch(page, /data-daily="ask"/);
    assert.equal((await other.post('/api/ask', { chat: 'a', id: 'b', text: 'Hi' }, { cookie })).status, 503);
  } finally {
    await other.stop();
  }
});
