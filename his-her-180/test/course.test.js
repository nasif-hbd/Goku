// Each person's own way through the 180 days: when they started, and when they paused.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { asPrinted, courseOf, weekAsPrinted, weekDates } from '../src/course.js';
import { at, LOOKS, startApi } from './helpers.js';
import { assertSays, assertSound, tagsOf, textOf } from './html.js';

// Counting

const noon = (date) => at(`${date} 12:00`);
/** Day N and its date, for some moments. */
const seen = (course) => (date) => { const { reached, current, paused } = courseOf(course, noon(date)); return [reached, current, Boolean(paused)]; };

test('whoever hasn’t chosen a Day 1 has Friday 15 January 2027, which begins by itself', () => {
  assert.deepEqual(['2027-01-02', '2027-01-14', '2027-01-15', '2027-01-16', '2027-07-13', '2027-07-14'].map(seen(null)),
    [[-12, null, false], [0, null, false], [1, 1, false], [2, 2, false], [180, 180, false], [181, null, false]]);
  assert.equal(courseOf(null, noon('2027-01-02')).dateOf(1).long, 'Friday 15 January');
});

test('the days count from the start, at midnight in Bangladesh', () => {
  const course = { start: 10, pauses: [] }; // 10 January
  assert.deepEqual(['2027-01-07', '2027-01-09', '2027-01-10', '2027-01-11', '2027-07-08', '2027-07-09'].map(seen(course)),
    [[-2, null, false], [0, null, false], [1, 1, false], [2, 2, false], [180, 180, false], [181, null, false]]);
  assert.equal(courseOf(course, at('2027-01-11 23:59')).current, 2);
  assert.equal(courseOf(course, at('2027-01-12 00:00')).current, 3);
  assert.equal(courseOf(course, 0).dateOf(3).long, 'Tuesday 12 January');
});

test('a pause stands still, and goes on where it stopped', () => {
  const course = { start: 1, pauses: [[4, 7]] }; // 4, 5 and 6 January
  assert.deepEqual([3, 4, 5, 6, 7, 8].map((date) => seen(course)(`2027-01-0${date}`)),
    [[3, 3, false], [3, null, true], [3, null, true], [3, null, true], [4, 4, false], [5, 5, false]]);
  const now = courseOf(course, noon('2027-01-05'));
  assert.deepEqual(now.paused, { from: 4, to: 7, next: 4 });
  assert.deepEqual([3, 4, 180].map((day) => now.dateOf(day).long), ['Sunday 3 January', 'Thursday 7 January', 'Friday 2 July']);
  assert.deepEqual([3, 4].map(now.realDay), [3, 7]);
});

test('one without an end goes on until somebody says so', () => {
  const course = { start: 1, pauses: [[2, 3], [5, null]] };
  assert.deepEqual(seen(course)('2027-01-31'), [3, null, true]); // 1, 3 and 4 January
  const now = courseOf(course, noon('2027-01-31'));
  assert.equal(now.dateOf(4).long, 'Monday 1 February', 'if they go on tomorrow');
  assert.deepEqual(seen(course)('2027-01-04'), [3, 3, false], 'the day before it begins');
  assert.equal(courseOf(course, noon('2027-01-04')).dateOf(4).long, 'Wednesday 6 January');
});

test('where somebody’s dates aren’t those of the printed book, it says what the book has', () => {
  const on = (course) => courseOf(course, noon('2027-01-20'));
  const same = on({ start: 1, pauses: [] });
  assert.deepEqual([asPrinted(same, 10), weekAsPrinted(same, 2)], [null, null]);
  const paused = on({ start: 1, pauses: [[9, 11]] });
  assert.deepEqual([asPrinted(paused, 8), weekAsPrinted(paused, 1)], [null, null], 'what was before the pause is as printed');
  assert.equal(asPrinted(paused, 9), 'In the book, Day 9 is Saturday 9 January.');
  assert.equal(weekAsPrinted(on({ start: 8, pauses: [] }), 5), 'In the book, Week 5 is 29 January to 4 February.');
  assert.equal(weekAsPrinted(on({ start: 4, pauses: [] }), 2),
    'In the book, Week 2 is 8 to 14 January, and begins on a Friday. Yours begins on a Monday, so a weekday it names is another one for you.');
  assert.equal(weekDates(on({ start: 4, pauses: [] }), 4), '25 to 31 January');
  assert.equal(weekDates(on({ start: 1, pauses: [[31, 33]] }), 5), '29 January to 6 February');
});

// On the site

let api;
let his;
let her;
before(async () => { api = await startApi({ now: noon('2027-01-10') }); });
beforeEach(async () => {
  await api.clear();
  await api.setNow(noon('2027-01-10'));
  [his, her] = await Promise.all([api.account('his', { start: null }), api.account('her', { start: null })]);
});
after(() => api.stop());

const post = (cookie, to, body) => api.post(`/api/${to}`, body, { cookie });
const course = (cookie, body) => post(cookie, 'course', body);
const open = async (cookie, path = '/today') => { const response = await api.get(path, { cookie }); return { status: response.status, html: await response.text() }; };
const h1 = (html) => /<h1[^>]*>([^]*?)<\/h1>/.exec(html)?.[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const mark = (cookie, day, what = 'done') => post(cookie, 'mark', { day, what, on: true });

test('the days begin on 15 January, or earlier for whoever starts earlier', async () => {
  for (const [look, chosen] of Object.entries(LOOKS)) {
    const { html } = await open(her + chosen);
    assertSound(html, look);
    assertSays(html, ['Friday 15 January', 'start earlier'], look);
    assert.match(textOf(html), /5 days to go/, look);
    assert.equal(tagsOf(html).filter((t) => t.attrs['data-do'] === 'start').length, 1, look);
    assert.equal((await open(her + chosen, '/day/1')).status, 200, 'every page can be read');
    assert.doesNotMatch((await open(her + chosen, '/day/1')).html, /data-mark/, look);
  }
  assert.equal((await mark(her, 1)).status, 403);
  assert.equal((await post(her, 'water', { id: 'a', on: true })).status, 403);

  assert.equal((await course(her, { start: 'today' })).status, 200);
  assert.match(textOf((await open(her)).html), /Day 1 of 180|Day 1/);
  assert.equal((await mark(her, 1)).status, 200);
  assert.equal((await mark(her, 2)).status, 403);
  assert.match((await open(his)).html, /data-do="start"/, 'he hasn’t');
  await api.setNow(noon('2027-01-12'));
  assert.equal((await mark(her, 3)).status, 200);
  assert.match((await open(her)).html, /data-mark="done" data-day="3"/);
  assert.match(textOf((await open(her)).html), /Tuesday 12 January/);
  await api.setNow(noon('2027-01-16'));
  assert.equal((await mark(his, 2)).status, 200, 'his began without a tap');
  assert.equal((await mark(his, 3)).status, 403);
});

test('somebody can say which day was Day 1, or will be', async () => {
  assert.equal((await course(her, { start: '2027-01-08' })).status, 200);
  assert.match((await open(her)).html, /data-day="3"/);
  assert.equal((await course(his, { start: '2027-01-15' })).status, 200);
  assert.match(textOf((await open(his)).html), /5 days to go/);
  assert.match(textOf((await open(his)).html), /Friday 15 January/);
  await api.setNow(noon('2027-01-15'));
  assert.match((await open(his)).html, /data-day="1"/);
  for (const start of ['2026-07-01', '2027-06-01', '2027-02-30', 'soon', 5, null]) assert.equal((await course(his, { start })).status, 400, String(start));
});

test('Day 1 can be moved as long as nothing would be left in the future', async () => {
  await course(her, { start: '2027-01-05' });
  await mark(her, 4);
  assert.equal((await course(her, { start: '2027-01-01' })).status, 200);
  assert.match((await open(her)).html, /data-day="10"/);
  assert.deepEqual(await (await course(her, { start: '2027-01-09' })).json(), { day: 4 });
  assert.equal((await course(her, { start: '2027-01-09' })).status, 409);
  assert.match((await open(her)).html, /data-day="10"/, 'nothing has changed');
  assert.equal((await course(her, { start: '2027-01-07' })).status, 200);
  assert.deepEqual(Object.keys((await api.read('her')).marks), ['4'], 'what is recorded keeps its day');
});

test('a pause of some days: the day waits, nothing can be recorded for it, and the row goes on afterwards', async () => {
  await course(her, { start: '2027-01-08' });
  await mark(her, 1);
  await mark(her, 2);
  assert.equal((await course(her, { pause: 3 })).status, 200);
  for (const [look, chosen] of Object.entries(LOOKS)) {
    const { html } = await open(her + chosen);
    assertSound(html, look);
    assertSays(html, ['Day 3', 'Wednesday 13 January'], look);
    assert.match(textOf(html), /[Pp]aused/, look);
    assert.equal(tagsOf(html).filter((t) => t.attrs['data-do'] === 'go-on').length, 1, look);
    assert.doesNotMatch(html, /data-mark/, look);
  }
  assert.equal((await mark(her, 3)).status, 403);
  assert.equal((await post(her, 'water', { id: 'a', on: true })).status, 403);
  assert.equal((await mark(her, 1, 'skin')).status, 200, 'days that have been are open as ever');
  await api.setNow(noon('2027-01-13'));
  assert.match((await open(her)).html, /data-day="3"/);
  await mark(her, 3);
  assert.match(textOf((await open(her)).html), /3 days in a row/);
});

test('a day that has something in it still counts, and the pause begins the day after', async () => {
  for (const [who, record] of [[her, () => mark(her, 1, 'skin')], [his, () => post(his, 'water', { id: 'a', on: true })]]) {
    await course(who, { start: 'today' });
    await record();
    assert.equal((await course(who, { pause: 2 })).status, 200);
    assert.match((await open(who)).html, /data-day="1"/, 'today is still there');
    assertSays((await open(who, '/plan')).html, ['Monday 11 January'], 'and it says when the pause begins');
  }
  await api.setNow(noon('2027-01-11'));
  assert.match(textOf((await open(her)).html), /[Pp]aused/);
  await api.setNow(noon('2027-01-13'));
  assert.match((await open(her)).html, /data-day="2"/);
});

test('somebody can pause until they go on, and go on earlier than they thought', async () => {
  await course(her, { start: '2027-01-08' });
  assert.equal((await course(her, { pause: 0 })).status, 200);
  await api.setNow(noon('2027-02-20'));
  assert.match(textOf((await open(her)).html), /[Pp]aused/);
  assert.equal((await course(her, { on: true })).status, 200);
  assert.match((await open(her)).html, /data-day="3"/);
  assert.match(textOf((await open(her)).html), /Saturday 20 February/);
  // One that has only just begun leaves nothing behind.
  await course(her, { pause: 5 });
  await course(her, { on: true });
  assert.match((await open(her)).html, /data-day="3"/);
  assert.deepEqual(await api.db.prepare('SELECT start, pauses FROM courses WHERE who = ?').bind('her').first(), { start: 8, pauses: '[[10,51]]' });
  // And one can be made longer or shorter while it lasts.
  await course(her, { pause: 5 });
  await api.setNow(noon('2027-02-22'));
  await course(her, { pause: 1 });
  await api.setNow(noon('2027-02-23'));
  assert.match((await open(her)).html, /data-day="3"/);
});

test('only a plan that is running can be paused, and only a pause can end', async () => {
  assert.equal((await course(her, { pause: 3 })).status, 403);
  assert.equal((await course(her, { on: true })).status, 403);
  await course(her, { start: '2027-01-20' });
  assert.equal((await course(her, { pause: 3 })).status, 403, 'not before Day 1');
  await course(her, { start: 'today' });
  assert.equal((await course(her, { on: true })).status, 403);
  for (const pause of [-1, 1.5, 366, '3', null]) assert.equal((await course(her, { pause })).status, 400, String(pause));
  assert.equal((await course(her, {})).status, 400);
  assert.equal((await api.post('/api/course', { start: 'today' })).status, 401);
});

test('one person’s pause is nobody else’s', async () => {
  for (const who of [his, her]) await course(who, { start: '2027-01-08' });
  await course(her, { pause: 3 });
  assert.match((await open(his)).html, /data-day="3"/);
  assert.equal((await mark(his, 3)).status, 200);
});

test('the page about it says where somebody is in every state', async () => {
  const says = async (texts, name) => {
    for (const [look, chosen] of Object.entries(LOOKS)) {
      const { html } = await open(her + chosen, '/plan');
      assertSound(html, `${name}, ${look}`);
      assertSays(html, texts, `${name}, ${look}`);
    }
  };
  await says(['5 days to go', 'Friday 15 January'], 'nothing chosen');
  await course(her, { start: '2027-01-20' });
  await says(['10 days to go', 'Wednesday 20 January'], 'before');
  await course(her, { start: '2027-01-08' });
  await says(['Day 3 of 180', 'Friday 8 January', 'Tuesday 6 July'], 'running');
  await course(her, { pause: 3 });
  await says(['Day 3 waits for you', 'Wednesday 13 January'], 'paused');
  await course(her, { on: true });
  await api.setNow(noon('2027-08-01'));
  await says(['The 180 days are over.'], 'over');
});

test('the length offered for a pause is three days at first, and then what is left of the one that is set', async () => {
  const offered = async () => /<option value="(\d+)" selected>([^<]+)</.exec((await open(her, '/plan')).html).slice(1);
  await course(her, { start: '2027-01-08' });
  assert.deepEqual(await offered(), ['3', '3 days']);
  await course(her, { pause: 10 });
  assert.deepEqual(await offered(), ['10', '10 days']);
  await api.setNow(noon('2027-01-12'));
  assert.deepEqual(await offered(), ['8', '8 days'], 'counted from today, two days later');
  await course(her, { pause: 0 });
  assert.deepEqual(await offered(), ['0', 'Until I go on']);
});

test('the page before Day 1 has the date in the book’s heading only for whoever starts on that date', async () => {
  for (const [look, chosen] of Object.entries(LOOKS)) {
    await api.setNow(noon('2027-01-10'));
    const { html } = await open(her + chosen, '/today');
    assertSound(html, look);
    for (const text of ['Before Day 1', 'her few jobs.']) assertSays(html, [text], `${look}, not started`);
    assert.doesNotMatch(textOf(html), /her before kicker/, look);
  }
  await course(her, { start: '2027-01-20' });
  for (const [look, chosen] of Object.entries(LOOKS)) assert.doesNotMatch(textOf((await open(her + chosen, '/today')).html), /her before kicker/, `${look}, on another day`);
  await course(her, { start: '2027-01-01' });
  await api.setNow(noon('2026-12-30'));
  for (const [look, chosen] of Object.entries(LOOKS)) assertSays((await open(her + chosen, '/today')).html, ['her before kicker'], `${look}, on 1 January`);
});

test('whoever recorded something before anybody could start by themselves goes on as before', async () => {
  // The change of the database itself, on what it had before.
  const { readFileSync } = await import('node:fs');
  const statements = readFileSync(new URL('../migrations/0006_courses.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map((s) => s.trim()).filter(Boolean);
  await api.db.prepare("INSERT INTO drawers (who, name, rev, sealed) VALUES ('her', 'day-1', 1, 'x'), ('his', 'plan', 1, 'x')").run();
  await api.db.batch(['DROP TABLE courses', ...statements].map((sql) => api.db.prepare(sql)));
  assert.deepEqual((await api.db.prepare('SELECT who, start, pauses FROM courses').all()).results, [{ who: 'her', start: 1, pauses: '[]' }]);
});
