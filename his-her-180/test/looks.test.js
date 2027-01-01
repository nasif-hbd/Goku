// Every kind of page in Garden and in Coffee, letter for letter as it was when somebody last looked at it, and those of
// Pine and Dahlia where they aren't Garden's: their drawings. What was changed by mistake shows up here, also where
// nobody sees it: a label for a screen reader, a class, an icon.
//
// After a change that was meant, write them anew and read what `git diff` says about them:
//   LOOKS=new node --test test/looks.test.js

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { at, startApi } from './helpers.js';
import { tagsOf } from './html.js';

const LOOKS = new URL('./looks/', import.meta.url);

const NOW = at('2027-01-10 12:00');
const BEFORE = at('2026-12-30 12:00');
const AFTER = at('2027-07-01 12:00');

/** Where each one is, who looks at it, and when if not on Day 10. */
const PAGES = {
  open: ['/'],
  login: ['/login?to=/week/2'],
  start: ['/start'],
  lost: ['/nowhere'],
  cover: ['/cover', 'her'],
  'day-1': ['/day/1', 'his'],
  'day-8-locked': ['/day/8', 'her'],
  'day-10': ['/day/10', 'her'],
  'day-10-untouched': ['/day/10', 'his'],
  'day-30': ['/day/30', 'her'],
  'day-180': ['/day/180', 'his'],
  closing: ['/closing', 'his'],
  flower: ['/flower', 'her'],
  'week-2': ['/week/2', 'her'],
  'week-26': ['/week/26', 'his'],
  book: ['/book', 'his'],
  'book-first': ['/book/how', 'his'],
  'book-blocks': ['/book/opening', 'her'],
  'book-last': ['/book/his-only', 'his'],
  notes: ['/notes', 'her'],
  'notes-filled-in': ['/notes/filled-in-pages', 'her'],
  settings: ['/settings', 'his'],
  together: ['/together', 'her'],
  cycle: ['/cycle', 'her'],
  water: ['/water', 'her'],
  notebook: ['/notebook', 'her'],
  'notebook-new': ['/notebook/new', 'her'],
  'companion-no-key': ['/companion', 'her'],
  'open-before': ['/', null, BEFORE],
  before: ['/today', 'her', BEFORE],
  'together-before': ['/together', 'his', BEFORE],
  'water-before': ['/water', 'his', BEFORE],
  'open-after': ['/', null, AFTER],
  'flower-after': ['/flower', 'his', AFTER],
};
/** What the files of each look begin with, and what a device that has chosen it sends along. */
const CHOSEN = { 'pine-': undefined, '': 'hh180-style=garden', 'dahlia-': 'hh180-style=dahlia', 'coffee-': 'hh180-style=coffee' };
/** Pine and Dahlia have Garden's pages. These show all that is their own. */
const DRAWN = ['open', 'login', 'lost', 'cover', 'day-10', 'flower', 'week-2', 'together'];
const namesIn = (look) => (['pine-', 'dahlia-'].includes(look) ? DRAWN : Object.keys(PAGES));
/** The parts of the copy she can save: the top, the pages she filled in, and her first ten days. */
const COPY = ['copy-0', 'copy-1', 'copy-2'];

let api;
const cookies = {};

before(async () => {
  api = await startApi({ now: NOW });
  for (const [who, salt] of [['his', 'A'.repeat(22)], ['her', 'B'.repeat(22)]]) cookies[who] = await api.account(who, { salt });
  const say = async (who, to, body) => assert.equal((await api.post(to, body, { cookie: cookies[who] })).status, 200);
  for (const [who, days] of [['his', [1, 2, 9]], ['her', [1, 3, 8, 9, 10]]]) for (const day of days) await say(who, '/api/mark', { day, what: 'done', on: true });
  await say('his', '/api/mark', { day: 1, what: 'skin', on: true });
  await say('her', '/api/mark', { day: 10, what: 'mind', on: true });
  await say('his', '/api/note', { page: 'day-1', text: 'One <b>line</b> & "another"\n\nand a third', rev: 0 });
  await say('her', '/api/note', { page: 'day-1', text: 'A thought', rev: 0 });
  await say('her', '/api/note', { page: 'opening', text: 'one\ttwo\tthree\nfour\t\t', rev: 0 });
  await say('her', '/api/note', { page: 'day-8', text: 'Locked with a key that is gone', rev: 0 });
  await api.db.prepare("UPDATE notes SET sealed = 'AAAA' WHERE page = 'day-8'").run();
  await say('her', '/api/flower', { on: true });
  await say('her', '/api/water', { id: 'glass-1', on: true });
  await say('her', '/api/water', { id: 'glass-2', on: true, ml: 300 });
  await say('her', '/api/mood', { day: 10, mood: 'good' });
  await say('her', '/api/rituals', { day: 9, add: { id: 'ritual-1', title: 'Tea <first>', time: 'morning' } });
  await say('her', '/api/cycle', { from: '2026-12-12', to: '2026-12-16' });
  await say('her', '/api/cycle', { day: 9, start: true });
  await say('her', '/api/cycle', { day: 10, flow: 'light' });
  await say('her', '/api/plan', { cycle: true });
  await say('her', '/api/answer', { day: 3, question: 'rain', answer: 0 });
  await say('her', '/api/answer', { day: 10, question: 'rain', answer: 0 });
});
after(() => api.stop());

function asItWas(name, read) {
  test(`${name} is as it was`, async () => {
    // Made at random: the site's own key for reminders, and the names of what somebody adds.
    const html = (await read()).replace(/(data-key|data-id)="[\w-]{16,}"/g, '$1="…"');
    const file = new URL(`${name}.html`, LOOKS);
    if (process.env.LOOKS === 'new') writeFileSync(file, html);
    assert.equal(html, readFileSync(file, 'utf8'));
  });
}

for (const [look, chosen] of Object.entries(CHOSEN)) {
  for (const name of namesIn(look)) asItWas(look + name, async () => {
    const [path, who, now = NOW] = PAGES[name];
    await api.setNow(now);
    const answer = await api.get(path, { cookie: [cookies[who], chosen].filter(Boolean).join('; ') });
    await api.setNow(NOW);
    return answer.text();
  });
}
COPY.forEach((name, part) => asItWas(name, async () => (await (await api.post('/api/copy', { part }, { cookie: cookies.her })).json()).html));

test('no part of a page has a class that means a whole page somewhere else, or it would be drawn like that part', () => {
  for (const look of Object.keys(CHOSEN)) {
    const pages = namesIn(look).map((name) => tagsOf(readFileSync(new URL(`${look}${name}.html`, LOOKS), 'utf8')).map(({ name, attrs }) => [name, (attrs.class ?? '').split(' ')]));
    const whole = new Set(pages.flatMap((tags) => tags.find(([name]) => name === 'body')[1]));
    const parts = new Set(pages.flatMap((tags) => tags.filter(([name]) => name !== 'body' && name !== 'html').flatMap(([, classes]) => classes)));
    // Whose it is means the same on both: the colours of his180 or her180.
    assert.deepEqual([...whole].filter((name) => parts.has(name) && !['', 'his', 'her'].includes(name)), [], look);
  }
});

test('nothing is kept there that no test looks at', () => {
  const pages = Object.keys(CHOSEN).flatMap((look) => namesIn(look).map((name) => look + name));
  assert.deepEqual(readdirSync(LOOKS).sort(), [...pages, ...COPY].map((name) => `${name}.html`).sort());
});
