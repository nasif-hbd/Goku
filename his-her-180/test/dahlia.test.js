// The second look, Dahlia. Everything that isn't about how a page looks has to be the same in both looks, so most of
// this compares the two. In a browser, `LOOK=dahlia npm test` logs in and saves in the second one.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dateOf, DAYS, PHOTO_DAYS } from '../src/calendar.js';
import * as dahlia from '../src/dahlia/index.js';
import * as garden from '../src/pages/index.js';
import { books } from './fixture.js';
import { at, startApi } from './helpers.js';
import { assertSays, assertSound, bookTexts, crawl, linksOf, nameOf, tagsOf, textOf } from './html.js';

let api;
let his;
let her;
const DAY_TEN = at('2027-01-10 12:00');
const CHOSEN = 'hh180-style=dahlia';

before(async () => { api = await startApi({ now: DAY_TEN }); });
beforeEach(async () => {
  await api.clear();
  await api.setNow(DAY_TEN);
  [his, her] = await Promise.all([api.account('his'), api.account('her')]);
});
after(() => api.stop());

const all = (...cookies) => cookies.filter(Boolean).join('; ');
/** A page in the second look, and the same page in the first. */
const open = async (path, ...cookies) => (await api.get(path, { cookie: all(CHOSEN, ...cookies) })).text();
const inFirst = async (path, ...cookies) => (await api.get(path, { cookie: all(...cookies) })).text();

const ok = async (request) => assert.equal((await request).status, 200);
const mark = (cookie, day, what = 'done') => ok(api.post('/api/mark', { day, what, on: true }, { cookie }));
const save = (cookie, page, text, rev = 0) => ok(api.post('/api/note', { page, text, rev }, { cookie }));
const showFlower = (cookie, on = true) => ok(api.post('/api/flower', { on }, { cookie }));

const part = (html, tag) => new RegExp(`<${tag}\\b[^>]*>[^]*?</${tag}>`).exec(html)?.[0] ?? '';
const says = (markup) => textOf(`<body>${markup}`);
const having = (html, attribute) => tagsOf(html).filter((t) => attribute in t.attrs);
const has = (tag, name) => (tag.attrs.class ?? '').split(' ').includes(name);
/** The petals that are coloured in, in a drawing or a whole page. */
const coloured = (html) => tagsOf(html).filter((t) => t.name === 'use' && has(t, 'on')).length;
const drawing = (html, name) => new RegExp(`<svg class="${name}"[^]*?</svg>`).exec(html)?.[0] ?? '';

const INSIDE = ['/today', '/day/3', '/day/30', '/day/99', '/week/2', '/week/5', '/flower', '/book', '/book/how', '/book/opening', '/cover', '/closing', '/notes', '/settings'];
const FOR_ALL = ['/', '/login', '/start', '/nope'];

const style = readFileSync(new URL('../public/dahlia.css', import.meta.url), 'utf8').replace(/\/\*[^]*?\*\//g, '');

// Choosing it

/** Which style a page has, and what the site asks the browser to keep. */
async function lookOf(path, cookie) {
  const response = await api.get(path, { cookie });
  const style = tagsOf(await response.text()).find((t) => t.attrs.rel === 'stylesheet').attrs.href;
  return [style.split('/').at(-1), ...response.headers.getSetCookie().map((set) => set.split(';')[0])];
}

test('both looks have every page of the site', () => {
  assert.deepEqual(Object.keys(dahlia).sort(), Object.keys(garden).sort());
});

test('every page has the first look until a device has chosen the second, and keeps to that', async () => {
  for (const [path, login] of [['/'], ['/login'], ['/start'], ['/nope'], ['/today', her], ['/settings', his], ['/book/nope', his]]) {
    assert.deepEqual(await lookOf(path, all('a=b', login)), ['app.css'], path);
    for (const other of ['hh180-style=', 'hh180-style=garden', 'hh180-style=dahlias', 'xhh180-style=dahlia', 'other=hh180-style=dahlia', 'hh180-look=dahlia']) {
      assert.deepEqual(await lookOf(path, all(login, other)), ['app.css'], `${path} ${other}`);
    }
    // Safari forgets within a week what a script has kept, unless the site says it again.
    assert.deepEqual(await lookOf(path, all(login, CHOSEN)), ['dahlia.css', CHOSEN], path);
    assert.deepEqual(await lookOf(path, all('a=b', CHOSEN, login, 'hh180-look=dark')), ['dahlia.css', 'hh180-look=dark', CHOSEN], path);
  }
  const response = await api.get('/', { cookie: CHOSEN });
  assert.deepEqual(response.headers.getSetCookie(), [`${CHOSEN}; Max-Age=31536000; Path=/; Secure; SameSite=Lax`]);
  await response.text();
});

test('a page that can’t be shown has the look of the others', async () => {
  await api.db.prepare('ALTER TABLE days RENAME TO elsewhere').run();
  try {
    assert.deepEqual(await lookOf('/day/1', her), ['app.css']);
    assert.deepEqual(await lookOf('/day/1', all(her, CHOSEN)), ['dahlia.css', CHOSEN]);
  } finally {
    await api.db.prepare('ALTER TABLE elsewhere RENAME TO days').run();
  }
});

test('from each look there is a way to the other: where anyone can go, and in the settings', async () => {
  const ways = (html) => tagsOf(html).filter((t) => 'data-style' in t.attrs).map(({ name, attrs }) => [name, attrs.type, attrs['data-style']]);
  for (const path of FOR_ALL) {
    assert.deepEqual(ways(await inFirst(path)), [['button', 'button', 'dahlia']], path);
    assert.deepEqual(ways(await open(path)), [['button', 'button', 'garden']], path);
  }
  for (const path of INSIDE) {
    assert.deepEqual(ways(await inFirst(path, her)), path === '/settings' ? [['button', 'button', 'dahlia']] : [], path);
    // In the second look every page has it at its foot.
    assert.deepEqual(ways(part(await open(path, her), 'footer')), [['button', 'button', 'garden']], path);
  }
  assert.equal(ways(part(await open('/settings', her), 'main')).length, 1);
});

// The same in both

/** What the scripts find on a page: every button, box and form, and everything they need to know about it. */
function controlsOf(html) {
  const aboutTheLook = ['data-look', 'data-style'];
  return tagsOf(html).filter(({ attrs }) => Object.keys(attrs).some((key) => key.startsWith('data-') && !aboutTheLook.includes(key)))
    .map(({ name, attrs: { class: _, id: __, ...attrs } }) =>
      JSON.stringify(['data-count' in attrs ? 'a number' : name, ...Object.entries(attrs).sort()])).sort();
}
const titleOf = (html) => /<title>([^<]*)<\/title>/.exec(html)[1];

test('every page of a book is there in both looks, with the same words from the book and the same things to do', async () => {
  for (const [who, cookie] of [['his', his], ['her', her]]) {
    for (const day of [1, 3, 9, 10]) await mark(cookie, day);
    await mark(cookie, 9, 'skin');
    await mark(cookie, 10, 'mind');
    await save(cookie, 'day-9', '\n\nLine </textarea><b>"three"</b>\n');
    if (who === 'her') await save(cookie, 'opening', '1 Jan\t"5" Jan\t<fine>\n\t\tlater');
    await showFlower(cookie);

    const [first, second] = await Promise.all([[], [CHOSEN]].map((look) => crawl((path) => api.get(path, { cookie: all(cookie, ...look) }), '/flower')));
    assert.deepEqual([...second.keys()].sort(), [...first.keys()].sort());
    for (const [path, html] of second) {
      assertSound(html, `${who} ${path}`);
      assert.deepEqual(controlsOf(html), controlsOf(first.get(path)), `${who} ${path}`);
      assert.equal(titleOf(html), titleOf(first.get(path)), `${who} ${path}`);
    }
    for (const [path, texts] of bookTexts(books[who], { titlesFirst: true })) assertSays(second.get(path), texts, `${who} ${path}`);
  }
});

test('the pages that anyone can open let people in the same way in both looks', async () => {
  const compare = async (when) => {
    for (const path of [...FOR_ALL, '/login?to=/week/2']) {
      const [first, second] = [await inFirst(path), await open(path)];
      assertSound(second, `${when}: ${path}`);
      assert.deepEqual(controlsOf(second), controlsOf(first), `${when}: ${path}`);
      assert.equal(titleOf(second), titleOf(first), `${when}: ${path}`);
      const fields = (html) => tagsOf(part(html, 'form')).filter((t) => t.name === 'input').map(({ attrs: { id: _, ...attrs } }) => attrs);
      assert.deepEqual(fields(second), fields(first), `${when}: ${path}`);
      // The one without an address leads to a first password, once a script has found it in the zip.
      for (const to of linksOf(second)) assert.ok(['/', '/login', undefined].includes(to), `${path} links to ${to}`);
      assert.deepEqual(linksOf(second).filter((to) => !to), linksOf(first).filter((to) => !to), path);
    }
  };
  await compare('both have a password');
  await api.clear();
  await compare('nobody has one');
  await api.account('her');
  await compare('she has one');
});

test('no page costs more in the second look', async () => {
  await showFlower(her);
  for (const day of [1, 9]) await mark(her, day);
  await save(her, 'day-9', 'a thought');
  await save(her, 'opening', 'a\tb');
  for (const path of [...FOR_ALL, ...INSIDE, '/day/9']) {
    const cookie = FOR_ALL.includes(path) ? undefined : her;
    await api.rows();
    await inFirst(path, cookie);
    const first = await api.rows();
    await open(path, cookie);
    assert.deepEqual(await api.rows(), first, path);
  }
});

test('notes are found in the same places in both looks', async () => {
  await api.setNow(at('2027-06-29 12:00'));
  for (const [page, text] of [['day-180', 'the last'], ['day-32', 'in February'], ['day-10', 'to someone@example.com'], ['day-9', 'ninth\nday'], ['opening', '1 Jan\t\tfine']]) await save(her, page, text);
  await mark(her, 9);
  const waysOf = (html) => tagsOf(part(html, 'main')).filter((t) => t.name === 'a' && /^\/(?:notes|day|book)\b/.test(t.attrs.href))
    .map(({ attrs }) => [attrs.href, attrs.rel, attrs['aria-current']]).sort();
  const written = (html) => html.match(/<!--email_off-->[^]*?<!--\/email_off-->/g);
  for (const path of ['/notes', '/notes/filled-in-pages', '/notes/january', '/notes/february', '/notes/march', '/notes/june']) {
    const [first, second] = [await inFirst(path, her), await open(path, her)];
    assert.deepEqual(waysOf(second), waysOf(first), path);
    assert.deepEqual(written(second), written(first), path);
    assertSound(second, path);
  }
  assertSays(await open('/notes/january', her), ['My notes', 'Only shown to you', 'Day 9', 'Saturday 9 January', 'coloured in', 'ninth day', 'Day 10'], 'January');
  assert.match(textOf(await open('/notes/march', her)), /Nothing written here yet/);
  assert.match(textOf(await open('/notes', his)), /Nothing written here yet/);
  for (const path of ['/notes/december', '/notes/January', '/notes/day-9', '/day/181', '/week/27', '/book/his-only']) {
    const response = await api.get(path, { cookie: all(her, CHOSEN) });
    assert.equal(response.status, 404, path);
    assert.match(await response.text(), /There’s no page here/, path);
  }
});

// Around every page

test('every page has the menu, the mark and the foot, and says where it is', async () => {
  for (const [who, cookie] of [['his', his], ['her', her]]) {
    for (const path of INSIDE) {
      const html = await open(path, cookie);
      const header = part(html, 'header');
      assert.equal(linksOf(html)[0], '#main', `${path}: past the menu first`);
      assert.deepEqual(linksOf(header), ['/cover', '/today', '/week/2', '/flower', '/notes', '/book', '/settings'], path);
      assert.equal(says(header), `${who}180 Today Week 180 days Notes Book Settings`, path);
      assert.equal(says(part(html, 'footer')), 'My 180 days Only your login opens this book. Both flowers Dark colours Garden look', path);
      assert.equal(tagsOf(html).find((t) => t.name === 'body').attrs.class.split(' ')[0], who, 'the side that the flower grows from');
    }
  }
});

test('the menu marks the page that is open', async () => {
  const marked = async (path) => tagsOf(part(await open(path, her), 'header')).filter((t) => t.attrs['aria-current']).map((t) => [t.attrs.href, t.attrs['aria-current']]);
  for (const path of ['/today', '/flower', '/notes', '/book', '/settings', '/week/2']) assert.deepEqual(await marked(path), [[path, 'page']], path);
  assert.deepEqual(await marked('/day/10'), [['/today', 'page']], 'today at its own address');
  for (const path of ['/book/opening', '/book/how']) assert.deepEqual(await marked(path), [['/book', 'true']], path);
  for (const path of ['/day/9', '/week/3', '/cover', '/closing']) assert.deepEqual(await marked(path), [], path);
});

test('the menu leads to the week that it is now', async () => {
  for (const [moment, week] of [['2026-12-29 12:00', 1], ['2027-01-07 23:59', 1], ['2027-01-08 00:00', 2], ['2027-06-29 23:59', 26], ['2027-06-30 00:00', 26]]) {
    await api.setNow(at(moment));
    assert.ok(linksOf(part(await open('/settings', her), 'header')).includes(`/week/${week}`), moment);
  }
});

test('dark colours can be switched on wherever they change something', async () => {
  const switches = (html) => tagsOf(html).filter((t) => 'data-look' in t.attrs).map(({ name, attrs }) => [name, attrs.type, attrs.role, attrs['aria-checked']]);
  const isDark = (html) => tagsOf(html).find((t) => t.name === 'html').attrs.class === 'dark';
  for (const path of [...FOR_ALL, ...INSIDE]) {
    for (const dark of [false, true]) {
      const html = await open(path, FOR_ALL.includes(path) ? undefined : her, dark && 'hh180-look=dark');
      assert.equal(isDark(html), dark, path);
      // The pages for everyone are as green in the light as in the dark.
      const count = FOR_ALL.includes(path) ? 0 : path === '/settings' ? 2 : 1;
      assert.deepEqual(switches(html), Array(count).fill(['button', 'button', 'switch', String(dark)]), path);
    }
  }
});

test('no browser translates the names his180 and her180', async () => {
  for (const [path, cookie] of [['/'], ['/login'], ['/start'], ['/today', her], ['/cover', his], ['/settings', her]]) {
    const html = (await open(path, cookie)).replace(/<title>[^<]*<\/title>/, '');
    const free = html.replace(/<(bdi|b|p|span)\b[^>]*translate="no"[^>]*>[^]*?<\/\1>/g, '').replace(/<[^>]*>/g, '');
    assert.doesNotMatch(free, /\b(?:his|her)\s*180\b/, path);
  }
});

// The open page

test('the open page says which day it is, or when Day 1 is', async () => {
  for (const [moment, first, then] of [
    ['2026-12-25 12:00', '7 days to go', 'Day 1 is Friday 1 January.'],
    ['2026-12-31 23:59', '1 day to go', 'Day 1 is Friday 1 January.'],
    ['2027-01-01 00:00', 'Day 1', 'Friday 1 January'],
    ['2027-02-11 09:00', 'Day 42', 'Thursday 11 February'],
    ['2027-06-29 23:59', 'Day 180', 'Tuesday 29 June'],
    ['2027-06-30 00:00', 'Day 180', 'The last day was Tuesday 29 June.'],
  ]) {
    await api.setNow(at(moment));
    assert.equal(textOf(await open('/')), `his & her 180 Garden look ${first} his180 Kept private her180 Kept private ${then} Log in`, moment);
  }
  assert.ok(linksOf(await open('/', her)).includes('/today'), 'someone logged in goes on to their own page');
});

test('the open page shows the days of those who show them, and nothing else about anybody', async () => {
  for (const day of [3, 5]) await mark(his, day);
  await mark(his, 6, 'mind');
  await save(his, 'day-3', 'a private thought');
  await mark(her, 3);
  assert.equal(coloured(await open('/')), 360, 'a flower in bloom, which says nothing about their days');

  await showFlower(his);
  const one = await open('/');
  assert.equal(coloured(one), 2);
  assert.match(textOf(one), /his180 2 days coloured in her180 Kept private/);

  await showFlower(her);
  const both = await open('/');
  assert.equal(coloured(both), 3);
  assert.match(textOf(both), /his180 2 days coloured in her180 1 day coloured in/);
  assert.doesNotMatch(both, /private thought/);
  // To be heard, not seen: two numbers side by side would be a score.
  assert.deepEqual(both.match(/<span class="hide">[^<]*<\/span>/g), ['<span class="hide">2 days coloured in</span>', '<span class="hide">1 day coloured in</span>']);
});

test('on the login page each half of the flower is a book to choose', async () => {
  const html = await open('/login');
  const [form] = /<form[^]*?<\/form>/.exec(html);
  const radios = tagsOf(form).filter((t) => t.attrs.type === 'radio').map((t) => t.attrs);
  const labels = tagsOf(form).filter((t) => t.name === 'label' && has(t, 'pick')).map((t) => [t.attrs.for, t.attrs.class]);
  assert.deepEqual(labels, radios.map(({ id, value }) => [id, `pick ${value}`]));
  assert.deepEqual(radios.map(({ value, disabled }) => [value, disabled]), [['his', undefined], ['her', undefined]]);
  assert.equal(coloured(drawing(form, 'flower')), 360);
  // The style turns the other half green, and that works only for what comes after the choice.
  assert.ok(form.lastIndexOf('type="radio"') < form.indexOf('<svg'));
  assert.equal(tagsOf(form).find((t) => t.name === 'fieldset').attrs['aria-labelledby'], tagsOf(html).find((t) => t.name === 'h1').attrs.id);

  await api.clear();
  await api.account('her');
  const one = await open('/login');
  assert.deepEqual(tagsOf(one).filter((t) => t.attrs.type === 'radio').map((t) => 'disabled' in t.attrs), [true, false]);
  assert.match(textOf(one), /his180 has no password yet/);
});

test('the phone’s own bar at the top has the colour that a page begins with', async () => {
  const theme = async (path, ...cookies) => tagsOf(await open(path, ...cookies)).find((t) => t.attrs.name === 'theme-color').attrs.content;
  const inStyle = (selector, name) => new RegExp(`[\\n}] ?${selector.replaceAll('.', '\\.')}(?:, [^{]*)? \\{[^}]*${name}: ([^;]+);`).exec(style)?.[1];
  assert.equal(inStyle('.photo-day.photo-day', '--ground'), 'var(--on)');
  for (const dark of [false, true]) {
    for (const [who, cookie] of [['his', his], ['her', her]]) {
      const look = dark && 'hh180-look=dark';
      for (const path of [...FOR_ALL, ...INSIDE]) {
        const photo = path === '/day/30';
        const expected = !photo ? inStyle(':root', '--ground') : dark ? inStyle(`.dark .${who}.photo-day`, '--ground') : inStyle(`.${who}`, '--on');
        assert.match(expected, /^#\w{6}$/);
        assert.equal(await theme(path, FOR_ALL.includes(path) ? undefined : cookie, look), expected, `${who} ${path} ${dark ? 'at night' : 'by day'}`);
      }
    }
  }
});

// A day

test('a day’s own petal is the button that colours it in, between the days before and after', async () => {
  for (const day of [3, 9]) await mark(her, day);
  const html = await open('/day/10', her);
  const wheel = drawing(html, 'wheel');
  assert.deepEqual(linksOf(wheel), [3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17].map((day) => `/day/${day}`));
  assert.deepEqual([nameOf(html, '/day/9'), nameOf(html, '/day/8'), nameOf(html, '/day/11')], ['Day 9, coloured in', 'Day 8', 'Day 11']);
  assert.ok(tagsOf(html).find((t) => 'data-mark' in t.attrs && has(t, 'petal')).attrs['data-mark'] === 'done');
  assert.match(textOf(html), /Colour in Day 10/);

  // The small flower in the middle has all days, and public/record.js colours in the one that is "here".
  const heart = drawing(html, 'half');
  assert.equal(coloured(heart), 2);
  assert.equal(tagsOf(heart).filter((t) => t.name === 'use').length, DAYS);
  assert.equal(tagsOf(html).filter((t) => has(t, 'here')).length, 1);
  const own = /<use class="[^"]*\bhere\b[^"]*"[^>]*>/;
  assert.doesNotMatch(own.exec(heart)[0], /\bon\b/);
  await mark(her, 10);
  assert.match(own.exec(await open('/day/10', her))[0], /\bon\b/);
});

test('the number of coloured days stands where the script looks for it', async () => {
  for (const [days, words] of [[[], '0 days coloured in'], [[3], '1 day coloured in'], [[9, 10], '3 days coloured in']]) {
    for (const day of days) await mark(his, day);
    const html = await open('/day/10', his);
    const [count] = /<p class="count">[^]*?<\/p>/.exec(html);
    assert.equal(says(count), words);
    assert.match(count, /<b data-count="(\d+)">\1<\/b> <span>days?<\/span>/);
    assert.ok(says(await open('/flower', his)).includes(words));
  }
});

test('a day to come is closed, and says from when it can be coloured in', async () => {
  const html = await open('/day/11', her);
  assertSays(html, ['Day 11', 'Monday 11 January', 'Colour it in from 11 January', 'her title 11', 'her body 11', 'Your note', 'from Monday 11 January'], '/day/11');
  assert.equal(having(html, 'data-mark').length + having(html, 'data-note').length, 0);
  assert.ok(!tagsOf(html).some((t) => t.name === 'button' && has(t, 'petal')));
});

test('a photo day says so, and its page has the colour of the flower', async () => {
  await api.setNow(at('2027-02-01 12:00'));
  for (const day of [1, 2, 29, 30, 31, 60]) {
    const html = await open(`/day/${day}`, her);
    assert.equal(has(tagsOf(html).find((t) => t.name === 'body'), 'photo-day'), PHOTO_DAYS.includes(day), `Day ${day}`);
    assert.equal(/ Photo day /.test(textOf(html)), PHOTO_DAYS.includes(day), `Day ${day}`);
  }
  assertSays(await open('/day/31', her), ['The next photo day is Day 60, Monday 1 March.'], '/day/31');
});

test('a day’s page leads to its week, to the days around it and to the next photo day', async () => {
  const html = await open('/day/10', his);
  const main = linksOf(part(html, 'main'));
  for (const to of ['/week/2', '/day/9', '/day/11', '/day/30', '/flower']) assert.ok(main.includes(to), to);
  assertSays(html, ['Week 2', books.his.weeks[1].title[0], 'Together: his question 2?'], '/day/10');
  const beside = async (path, rel) => tagsOf(await open(path, his)).find((t) => t.attrs.rel === rel)?.attrs.href;
  for (const [path, before, next] of [['/day/1', undefined, '/day/2'], ['/day/10', '/day/9', '/day/11'], ['/day/180', '/day/179', '/closing'], ['/week/1', undefined, '/week/2'],
    ['/week/26', '/week/25', undefined], ['/book/how', '/cover', '/book/before'], ['/book/his-only', '/book/second', '/week/1']]) {
    assert.deepEqual([await beside(path, 'prev'), await beside(path, 'next')], [before, next], path);
  }
});

test('today moves through before, the days and after', async () => {
  const today = async (moment) => { await api.setNow(at(moment)); return open('/today', her); };
  const week = await today('2026-12-25 12:00');
  assertSays(week, ['7 days to go', 'Friday 25 December', 'Read Day 1', 'Day 1 opens here on Friday 1 January', 'her few jobs.', 'her before kicker', 'her before text'], 'a week before');
  assertSound(week, 'a week before');
  assert.deepEqual(linksOf(drawing(week, 'wheel')), [2, 3, 4, 5, 6, 7, 8].map((day) => `/day/${day}`));
  assertSays(await today('2026-12-31 23:59'), ['1 day to go'], 'the evening before');
  assertSays(await today('2027-01-01 00:00'), ['Day 1', 'Friday 1 January', 'her body 1'], 'midnight');
  assertSays(await today('2027-06-29 23:59'), ['Day 180', 'her title 180'], 'the last evening');
  assertSays(await today('2027-06-30 00:00'), ['her closing words'], 'the day after');
});

// All days

test('all days are there twice, in the flower and in the calendars, and both say the same', async () => {
  await api.setNow(at('2027-03-18 12:00'));
  for (const day of [1, 2, 45, 77]) await mark(her, day);
  const html = await open('/flower', her);
  const links = (name) => [...html.matchAll(/<a class="([^"]*)" href="\/day\/(\d+)" aria-label="([^"]*)"/g)].filter(([, look]) => look.split(' ')[0] === name);
  const [dots, cells] = [links('dot'), links('cell')];
  assert.deepEqual(dots.map(([, , day]) => Number(day)), Array.from({ length: DAYS }, (_, i) => i + 1));
  assert.deepEqual(cells.map(([, , day]) => day), dots.map(([, , day]) => day));
  for (const [i, [, look, , label]] of cells.entries()) {
    const { date, month } = dateOf(i + 1);
    assert.equal(label, `${date} ${month}, ${dots[i][3]}`);
    assert.deepEqual(look.split(' ').slice(1), dots[i][1].split(' ').slice(1), label);
  }
  assert.equal(dots[76][3], 'Day 77, today, coloured in');

  // A month begins below its own weekday; the weeks of the book begin on a Friday.
  const months = [...html.matchAll(/<section class="month">([^]*?)<\/section>/g)].map(([, month]) => month);
  assert.deepEqual(months.map((month) => says(/<h3>[^]*?<\/h3>/.exec(month)[0])), ['January', 'February', 'March', 'April', 'May', 'June']);
  const starts = months.map((month) => Number(/<li class="from-(\d)">/.exec(month)?.[1] ?? 1));
  assert.deepEqual(starts, ['01', '02', '03', '04', '05', '06'].map((m) => (new Date(`2027-${m}-01T00:00Z`).getUTCDay() + 2) % 7 + 1));
});

test('a week’s page shows its days as petals, and which of them are coloured in', async () => {
  for (const day of [8, 10]) await mark(her, day);
  const html = await open('/week/2', her);
  const days = tagsOf(html).filter((t) => t.name === 'a' && has(t, 'long'));
  assert.deepEqual(days.map((t) => [t.attrs.href, nameOf(html, t.attrs.href)]), [
    ['/day/8', 'her title 8 Friday, Day 8, coloured in'], ['/day/9', 'her title 9 Saturday, Day 9'], ['/day/10', 'her title 10 Sunday, Day 10, today, coloured in'],
    ['/day/11', 'her title 11 Monday, Day 11'], ['/day/12', 'her title 12 Tuesday, Day 12'], ['/day/13', 'her title 13 Wednesday, Day 13'], ['/day/14', 'her title 14 Thursday, Day 14']]);
  assert.deepEqual(days.filter((t) => has(t, 'on')).map((t) => t.attrs.href), ['/day/8', '/day/10']);
  assert.equal(tagsOf(await open('/week/26', her)).filter((t) => t.name === 'a' && has(t, 'long')).length, 5);
});

test('the list of all pages marks the week it is now, and none before Day 1 or after Day 180', async () => {
  for (const [moment, week] of [['2026-12-31 23:59', []], ['2027-01-01 00:00', ['/week/1']], ['2027-01-10 12:00', ['/week/2']], ['2027-06-30 00:00', []]]) {
    await api.setNow(at(moment));
    assert.deepEqual(tagsOf(part(await open('/book', her), 'main')).filter((t) => has(t, 'now') && t.name === 'a').map((t) => t.attrs.href), week, moment);
  }
});

test('the cover shows the person’s half in bloom, and the last page shows it as it has become', async () => {
  for (const day of [1, 9]) await mark(her, day);
  assert.equal(coloured(drawing(await open('/cover', her), 'half')), DAYS);
  assert.equal(coloured(drawing(await open('/closing', her), 'half')), 2);
  assert.equal(coloured(drawing(await open('/closing', his), 'half')), 0);
  assert.ok(linksOf(part(await open('/cover', her), 'main')).includes('/book/how'), 'and the cover leads to the first page');
});

// The style

test('the style keeps clear of what old browsers get wrong', () => {
  // Chrome 114 to 120 tears words if this is written in its short form.
  assert.match(style, /text-wrap-style: balance/);
  assert.doesNotMatch(style, /text-wrap: balance/);
  // Older Safaris let go of the bar at the foot, or leave out words.
  assert.doesNotMatch(style, /overflow(?:-[xy])?: clip/);
  // Safari before 16.4 draws outlines with square corners. They are only for the focus.
  for (const [, selector] of style.matchAll(/([^{}]*)\{[^{}]*outline: (?!none|0)[^{}]*\}/g)) assert.match(selector, /:focus|forced|\[aria-current\]/, selector.trim());
  // These need Safari 16 to 17.5, which older iPhones never get.
  assert.doesNotMatch(style, /subgrid|color-mix|@container|&:|light-dark|@scope/);
});

test('a page asks for its own style and font first, and for the same scripts as in the first look', async () => {
  const filesOf = (html) => tagsOf(html).filter((t) => t.name === 'link' || t.name === 'script').map(({ attrs }) => attrs.href ?? attrs.src);
  const swap = (files) => files.map((file) => file.replace(/\bapp\.css$/, 'dahlia.css').replace('/dm-sans.', '/anek-latin.'));
  for (const [path, cookie] of [['/'], ['/login'], ['/start'], ['/nope'], ['/today', her], ['/settings', his]]) {
    const [first, second] = [filesOf(await inFirst(path, cookie)), filesOf(await open(path, cookie))];
    assert.deepEqual(second, swap(first), path);
    assert.notDeepEqual(second, first, path);
    for (const file of second) assert.equal((await api.get(file)).status, 200, file);
  }
});

test('the style asks nothing of other sites, and all its files are there', () => {
  const files = [...style.matchAll(/url\(([^)]*)\)/g)].map(([, to]) => to);
  assert.ok(files.length >= 5);
  for (const to of files) {
    assert.match(to, /^\/fonts\/[\w-]+\.woff2$/);
    assert.ok(readFileSync(new URL(`../public${to}`, import.meta.url)).length > 1000, to);
  }
});
