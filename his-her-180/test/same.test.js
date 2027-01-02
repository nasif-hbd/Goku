// What has to be the same in every look of the site: which pages there are, what the books say on them, what can be done
// there and who can read it, and the one switch that changes the look. Garden is the measure for the others. Pine and
// Dahlia share its pages, which frame.test.js and pages.test.js look at in all three: see pine.test.js and dahlia.test.js.
// Coffee has pages of its own, and what only they have is in coffee.test.js.
//
// In a browser, `LOOK=garden npm test`, for one, logs in and saves in another look than Pine.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dateOf, DAYS } from '../src/calendar.js';
import { LOOKS } from '../src/looks.js';
import { books } from './fixture.js';
import { at, plain, startApi, WAYS_IN } from './helpers.js';
import { assertSays, assertSound, bookTexts, crawl, linksOf, SWITCH, tagsOf, textOf } from './html.js';

const GARDEN = 'hh180-style=garden';
/** The looks beside Garden, each with its styles, its font and the cookie of a device that has chosen it. Pine is what a device has that hasn't. */
const LATER = {
  pine: { css: ['app.css', 'pine.css'], font: 'dm-sans', cookie: '' },
  dahlia: { css: ['app.css', 'dahlia.css'], font: 'anek-latin', cookie: 'hh180-style=dahlia' },
  coffee: { css: ['coffee.css'], font: 'albert-sans', cookie: 'hh180-style=coffee' },
};
/** A test for each of them. */
const inEach = (name, run, looks = Object.keys(LATER)) => { for (const look of looks) test(`${look}: ${name}`, () => run(look, LATER[look].cookie)); };
/** What has pages of its own, which have to say in their way what pages.test.js looks for in Garden's. */
const BY_ITSELF = ['coffee'];
const DARK = 'hh180-look=dark';

let api;
let his;
let her;
const DAY_TEN = at('2027-01-10 12:00');

before(async () => { api = await startApi({ now: DAY_TEN }); });
beforeEach(async () => {
  await api.clear();
  await api.setNow(DAY_TEN);
  [his, her] = await Promise.all([api.account('his'), api.account('her')]);
});
after(() => api.stop());

const all = (...cookies) => cookies.filter(Boolean).join('; ');
const open = async (path, ...cookies) => (await api.get(path, { cookie: all(...cookies) })).text();

const ok = async (request) => assert.equal((await request).status, 200);
const mark = (cookie, day, what = 'done') => ok(api.post('/api/mark', { day, what, on: true }, { cookie }));
const save = (cookie, page, text, rev = 0) => ok(api.post('/api/note', { page, text, rev }, { cookie }));
const showFlower = (cookie, on = true) => ok(api.post('/api/flower', { on }, { cookie }));

const part = (html, tag) => new RegExp(`<${tag}\\b[^>]*>[^]*?</${tag}>`).exec(html)?.[0] ?? '';
const says = (markup) => textOf(`<body>${markup}`);
const having = (html, attribute) => tagsOf(html).filter((t) => attribute in t.attrs);
const has = (tag, name) => (tag.attrs.class ?? '').split(' ').includes(name);

const INSIDE = ['/today', '/day/3', '/day/30', '/day/99', '/week/2', '/week/5', '/flower', '/book', '/book/how', '/book/opening', '/cover', '/closing', '/notes', '/settings', '/water', '/notebook', '/notebook/new', '/companion'];
const FOR_ALL = ['/', ...WAYS_IN, '/start', '/nope'];

// Which look a page has

/** Which style a page has, the last one if it has two, and what the site asks the browser to keep. */
async function lookOf(path, cookie) {
  const response = await api.get(path, { cookie });
  const style = tagsOf(await response.text()).findLast((t) => t.attrs.rel === 'stylesheet').attrs.href;
  return [style.split('/').at(-1), ...response.headers.getSetCookie().map((set) => set.split(';')[0])];
}

test('every look has every page of the site', () => {
  assert.deepEqual(Object.keys(LOOKS), ['pine', 'garden', 'dahlia', 'coffee']);
  for (const look of Object.keys(LATER)) assert.deepEqual(Object.keys(LOOKS[look]).sort(), Object.keys(LOOKS.garden).sort(), look);
});

test('every page is in Pine until a device has chosen another look', async () => {
  for (const [path, login] of [['/'], ...WAYS_IN.map((path) => [path]), ['/start'], ['/nope'], ['/today', her], ['/settings', his], ['/book/nope', his]]) {
    assert.deepEqual(await lookOf(path, all('a=b', login)), ['pine.css'], path);
    for (const other of ['hh180-style=', 'hh180-style=pine', 'hh180-style=dahlias', 'hh180-style=cof', 'xhh180-style=coffee', 'other=hh180-style=dahlia', 'hh180-look=coffee']) {
      assert.deepEqual(await lookOf(path, all(login, other)), ['pine.css'], `${path} ${other}`);
    }
  }
});

for (const [look, style, chosen] of [['garden', 'app.css', GARDEN], ...['dahlia', 'coffee'].map((look) => [look, `${look}.css`, LATER[look].cookie])]) test(`${look}: a device that has chosen it gets it on every page, and is told to keep that for a year`, async () => {
  for (const [path, login] of [['/'], ...WAYS_IN.map((path) => [path]), ['/start'], ['/nope'], ['/today', her], ['/settings', his], ['/book/nope', his]]) {
    // Safari forgets within a week what a script has kept, unless the site says it again.
    assert.deepEqual(await lookOf(path, all(login, chosen)), [style, chosen], path);
    assert.deepEqual(await lookOf(path, all('a=b', chosen, login, DARK)), [style, DARK, chosen], path);
  }
  const response = await api.get('/', { cookie: chosen });
  assert.deepEqual(response.headers.getSetCookie(), [`${chosen}; Max-Age=31536000; Path=/; Secure; SameSite=Lax`]);
  await response.text();
});

inEach('a page that can’t be shown has the look of the others', async (look, chosen) => {
  await api.db.prepare('ALTER TABLE days RENAME TO elsewhere').run();
  try {
    assert.deepEqual(await lookOf('/day/1', all(her, GARDEN)), ['app.css', GARDEN]);
    assert.deepEqual(await lookOf('/day/1', all(her, chosen)), [`${look}.css`, chosen].filter(Boolean));
  } finally {
    await api.db.prepare('ALTER TABLE elsewhere RENAME TO days').run();
  }
});

// The switch

/** What it offers and what is chosen: [name, whether it's on], first the looks and then the colours. */
const offers = (markup) => [...markup.matchAll(/<button\b[^>]*data-(?:style|dark)=[^>]*>[^]*?<\/button>/g)].map(([button]) => {
  const { attrs } = tagsOf(button)[0];
  assert.equal(attrs.type, 'button');
  return [attrs['data-style'] ?? attrs['data-dark'], says(button), attrs['aria-pressed']].join(' ');
});
const offered = (look, isDark) => [['pine', 'Pine'], ['garden', 'Garden'], ['dahlia', 'Dahlia'], ['coffee', 'Coffee']].map(([name, label]) => `${name} ${label} ${name === look}`)
  .concat([`false Light ${!isDark}`, `true Dark ${isDark}`]);

test('one switch has all four looks, light and dark. It is the same on every page of every look, and says what is chosen', async () => {
  const forms = new Set();
  for (const [look, chosen] of [['garden', GARDEN], ...Object.entries(LATER).map(([look, { cookie }]) => [look, cookie])]) for (const isDark of [false, true]) {
    for (const path of [...FOR_ALL, ...INSIDE]) {
      const where = `${look} ${path}${isDark ? ', dark' : ''}`;
      const html = await open(path, FOR_ALL.includes(path) ? undefined : her, chosen, isDark && DARK);
      assert.equal(tagsOf(html).find((t) => t.name === 'html').attrs.class === 'dark', isDark, where);

      const switches = part(html, 'header').match(/<details\b[^]*?<\/details>/g);
      assert.equal(switches?.length, 1, `${where}: it is in the bar at the top`);
      assert.deepEqual(offers(switches[0]), offered(look, isDark), where);
      assert.equal(says(part(switches[0], 'summary')), 'Look', where);
      forms.add(switches[0].replaceAll(/aria-pressed="\w+"/g, ''));

      // In the settings the same stands open.
      const rest = html.replace(part(html, 'header'), '');
      assert.deepEqual(offers(rest), path === '/settings' ? offered(look, isDark) : [], where);
      assert.ok(!rest.includes('look-switch'), where);
    }
  }
  assert.equal(forms.size, 1, 'the same, letter for letter, but for what is chosen');
});

// The books, and what can be done

/** What the scripts find on a page: every button, box and form, and everything they need to know about it. */
function controlsOf(html) {
  const aboutTheLook = ['data-dark', 'data-style', 'data-solid'];
  return tagsOf(html).filter(({ attrs }) => Object.keys(attrs).some((key) => key.startsWith('data-') && !aboutTheLook.includes(key)))
    .map(({ name, attrs: { class: _, id: __, ...attrs } }) =>
      JSON.stringify(['data-count' in attrs ? 'a number' : name, ...Object.entries(attrs).sort()])).sort();
}
const titleOf = (html) => /<title>([^<]*)<\/title>/.exec(html)[1];

inEach('every page of a book is there, with the same words from the book and the same things to do', async (look, chosen) => {
  for (const [who, cookie] of [['his', his], ['her', her]]) {
    for (const day of [1, 3, 9, 10]) await mark(cookie, day);
    await mark(cookie, 9, 'skin');
    await mark(cookie, 10, 'mind');
    await save(cookie, 'day-9', '\n\nLine </textarea><b>"three"</b>\n');
    if (who === 'her') await save(cookie, 'opening', '1 Jan\t"5" Jan\t<fine>\n\t\tlater');
    await showFlower(cookie);

    const [first, second] = await Promise.all([GARDEN, chosen].map((one) => crawl((path) => api.get(path, { cookie: all(cookie, one) }), '/flower')));
    assert.deepEqual([...second.keys()].sort(), [...first.keys()].sort());
    for (const [path, html] of second) {
      assertSound(html, `${who} ${path}`);
      assert.deepEqual(controlsOf(html), controlsOf(first.get(path)), `${who} ${path}`);
      assert.equal(titleOf(html), titleOf(first.get(path)), `${who} ${path}`);
    }
    for (const [path, texts] of bookTexts(books[who], { titlesFirst: BY_ITSELF.includes(look) })) assertSays(second.get(path), texts, `${who} ${path}`);
  }
});

inEach('the pages that anyone can open let people in the same way', async (look, chosen) => {
  const compare = async (when) => {
    for (const path of [...FOR_ALL, '/login?to=/week/2']) {
      const [first, second] = [await open(path, GARDEN), await open(path, chosen)];
      assertSound(second, `${when}: ${path}`);
      assert.deepEqual(controlsOf(second), controlsOf(first), `${when}: ${path}`);
      assert.equal(titleOf(second), titleOf(first), `${when}: ${path}`);
      const fields = (html) => tagsOf(part(html, 'form')).filter((t) => t.name === 'input').map(({ attrs: { id: _, ...attrs } }) => attrs);
      assert.deepEqual(fields(second), fields(first), `${when}: ${path}`);
      for (const to of linksOf(second)) assert.ok(['/', ...WAYS_IN].includes(plain(to)), `${path} links to ${to}`);
    }
  };
  await compare('both have a password');
  await api.clear();
  await compare('nobody has one');
  await api.account('her');
  await compare('she has one');
});

inEach('no page costs more than in Garden', async (look, chosen) => {
  await showFlower(her);
  for (const day of [1, 9]) await mark(her, day);
  await save(her, 'day-9', 'a thought');
  await save(her, 'opening', 'a\tb');
  await open('/water', her); // the first time anybody opens it, the site makes its keys for reminders
  for (const path of [...FOR_ALL, ...INSIDE, '/day/9']) {
    const cookie = FOR_ALL.includes(path) ? undefined : her;
    await api.rows();
    await open(path, cookie, GARDEN);
    const first = await api.rows();
    await open(path, cookie, chosen);
    assert.deepEqual(await api.rows(), first, path);
  }
});

inEach('notes are found in the same places', async (look, chosen) => {
  await api.setNow(at('2027-06-29 12:00'));
  for (const [page, text] of [['day-180', 'the last'], ['day-32', 'in February'], ['day-10', 'to someone@example.com'], ['day-9', 'ninth\nday'], ['opening', '1 Jan\t\tfine']]) await save(her, page, text);
  await mark(her, 9);
  const waysOf = (html) => tagsOf(part(html, 'main')).filter((t) => t.name === 'a' && /^\/(?:notes|day|book)\b/.test(t.attrs.href))
    .map(({ attrs }) => [attrs.href, attrs.rel, attrs['aria-current']]).sort();
  const written = (html) => html.match(/<!--email_off-->[^]*?<!--\/email_off-->/g);
  for (const path of ['/notes', '/notes/filled-in-pages', '/notes/january', '/notes/february', '/notes/march', '/notes/june']) {
    const [first, second] = [await open(path, her, GARDEN), await open(path, her, chosen)];
    assert.deepEqual(waysOf(second), waysOf(first), path);
    assert.deepEqual(written(second), written(first), path);
    assertSound(second, path);
  }
  assertSays(await open('/notes/january', her, chosen), ['Day 9', 'Saturday 9 January', 'coloured in', 'ninth day', 'Day 10'], 'January');
  assert.match(textOf(await open('/notes/march', her, chosen)), /Nothing written here yet/);
  assert.match(textOf(await open('/notes', his, chosen)), /Nothing written here yet/);
  for (const path of ['/notes/december', '/notes/January', '/notes/day-9', '/day/181', '/week/27', '/book/his-only']) {
    const response = await api.get(path, { cookie: all(her, chosen) });
    assert.equal(response.status, 404, path);
    assert.match(await response.text(), /There’s no page here/, path);
  }
});

inEach('the open page says nothing about anybody but the days of those who show them', async (look, chosen) => {
  for (const day of [3, 5]) await mark(his, day);
  await mark(his, 6, 'mind');
  await save(his, 'day-3', 'a private thought');
  await mark(her, 3);
  assert.match(textOf(await open('/', chosen)), /his180 Kept private .*her180 Kept private/);
  await showFlower(his);
  assert.match(textOf(await open('/', chosen)), /his180 2 days coloured in .*her180 Kept private/);
  await showFlower(her);
  const both = await open('/', chosen);
  assert.match(textOf(both), /his180 2 days coloured in .*her180 1 day coloured in/);
  assert.doesNotMatch(both, /private thought/);
  // To be heard, not seen: two numbers side by side would be a score.
  assert.deepEqual(both.match(/<span class="hide">[^<]*coloured in<\/span>/g), ['<span class="hide">2 days coloured in</span>', '<span class="hide">1 day coloured in</span>']);
  assert.ok(linksOf(await open('/', her, chosen)).includes('/today'), 'someone logged in goes on to their own page');
}, BY_ITSELF);

inEach('no browser translates the names his180 and her180', async (look, chosen) => {
  for (const [path, cookie] of [['/'], ...WAYS_IN.map((path) => [path]), ['/start'], ['/today', her], ['/flower', her], ['/cover', his], ['/settings', her]]) {
    const html = (await open(path, cookie, chosen)).replace(/<title>[^<]*<\/title>/, '');
    const free = html.replace(/<(bdi|b|p|span)\b[^>]*translate="no"[^>]*>[^]*?<\/\1>/g, '').replace(/<[^>]*>/g, '');
    assert.doesNotMatch(free, /\b(?:his|her)\s*180\b/, path);
  }
});

// Around every page

inEach('every page has the menu, the mark and the foot', async (look, chosen) => {
  for (const [who, cookie] of [['his', his], ['her', her]]) {
    for (const path of INSIDE) {
      const html = await open(path, cookie, chosen);
      const header = part(html, 'header');
      assert.equal(linksOf(html)[0], '#main', `${path}: past the menu first`);
      const isHers = who === 'her'; // only her book has the page about the cycle
      assert.deepEqual(linksOf(header), ['/cover', '/today', '/week/2', '/flower', '/together', ...isHers ? ['/cycle'] : [], '/water', '/notes', '/notebook', '/companion', '/book', '/settings'], path);
      assert.equal(says(header), `${who}180 Today This week 180 days Together ${isHers ? 'Your cycle ' : ''}Water Notes Notebook Companion Book Settings ${SWITCH}`, path);
      assert.match(says(part(html, 'footer')), /Only your login opens this book\./, path);
      // A small screen has no room for all of these in its menu.
      for (const to of ['/week/2', '/together', '/notebook', '/companion', '/']) assert.ok(linksOf(part(html, 'footer')).includes(to), `${path}: the way to ${to}`);
      assert.equal(tagsOf(html).find((t) => t.name === 'body').attrs.class.split(' ')[0], who, 'whose it is, for the style');
    }
  }
}, BY_ITSELF);

inEach('the menu marks the page that is open, and the foot leads to the week that it is now', async (look, chosen) => {
  const marked = async (path) => tagsOf(part(await open(path, her, chosen), 'header')).filter((t) => t.attrs['aria-current']).map((t) => [t.attrs.href, t.attrs['aria-current']]);
  for (const path of ['/today', '/week/2', '/flower', '/together', '/cycle', '/water', '/notes', '/notebook', '/companion', '/book', '/settings']) assert.deepEqual(await marked(path), [[path, 'page']], path);
  assert.deepEqual(await marked('/day/10'), [['/today', 'page']], 'today at its own address');
  for (const path of ['/book/opening', '/book/how']) assert.deepEqual(await marked(path), [['/book', 'true']], path);
  for (const path of ['/day/9', '/week/3', '/cover', '/closing']) assert.deepEqual(await marked(path), [], path);
  for (const [moment, week] of [['2026-12-29 12:00', 1], ['2027-01-07 23:59', 1], ['2027-01-08 00:00', 2], ['2027-06-29 23:59', 26], ['2027-06-30 00:00', 26]]) {
    await api.setNow(at(moment));
    assert.ok(linksOf(part(await open('/settings', her, chosen), 'footer')).includes(`/week/${week}`), moment);
  }
}, BY_ITSELF);

// A day

inEach('the number of coloured days stands where the script looks for it', async (look, chosen) => {
  for (const [days, words] of [[[], '0 days coloured in'], [[3], '1 day coloured in'], [[9, 10], '3 days coloured in']]) {
    for (const day of days) await mark(his, day);
    const html = await open('/day/10', his, chosen);
    const [count] = /<p class="count">[^]*?<\/p>/.exec(html);
    assert.equal(says(count).replace(/ \d+ days in a row$/, ''), words);
    assert.match(count, /<b data-count="(\d+)">\1<\/b> <span>days?<\/span>/);
    assert.ok(says(await open('/flower', his, chosen)).includes(words));
  }
}, BY_ITSELF);

inEach('a day to come is closed, and says from when it can be coloured in', async (look, chosen) => {
  const html = await open('/day/11', her, chosen);
  assertSays(html, ['Day 11', 'Monday 11 January', 'Colour it in from 11 January', 'her title 11', 'her body 11', 'Your note', 'from Monday 11 January'], '/day/11');
  assert.equal(having(html, 'data-mark').length + having(html, 'data-note').length, 0);
}, BY_ITSELF);

inEach('a photo day says so, and every other day when the next one is', async (look, chosen) => {
  await api.setNow(at('2027-02-01 12:00'));
  for (const [day, isPhoto] of [[1, true], [2, false], [29, false], [30, true], [31, false], [60, true]]) {
    assert.equal(/ Photo day /.test(textOf(await open(`/day/${day}`, her, chosen))), isPhoto, `Day ${day}`);
  }
  assertSays(await open('/day/31', her, chosen), ['The next photo day is Day 60, Monday 1 March.'], '/day/31');
}, BY_ITSELF);

inEach('a day’s page leads to its week, to the days around it and to the next photo day', async (look, chosen) => {
  const html = await open('/day/10', his, chosen);
  const main = linksOf(part(html, 'main'));
  for (const to of ['/week/2', '/day/9', '/day/11', '/day/30', '/flower']) assert.ok(main.includes(to), to);
  assertSays(html, ['Week 2', books.his.weeks[1].title[0], 'Together: his question 2?'], '/day/10');
  const beside = async (path, rel) => tagsOf(await open(path, his, chosen)).find((t) => t.attrs.rel === rel)?.attrs.href;
  for (const [path, before, next] of [['/day/1', undefined, '/day/2'], ['/day/10', '/day/9', '/day/11'], ['/day/180', '/day/179', '/closing'], ['/week/1', undefined, '/week/2'],
    ['/week/26', '/week/25', undefined], ['/book/how', '/cover', '/book/before'], ['/book/his-only', '/book/second', '/week/1']]) {
    assert.deepEqual([await beside(path, 'prev'), await beside(path, 'next')], [before, next], path);
  }
}, BY_ITSELF);

inEach('today moves through before, the days and after', async (look, chosen) => {
  const today = async (moment) => { await api.setNow(at(moment)); return open('/today', her, chosen); };
  const week = await today('2026-12-25 12:00');
  assertSays(week, ['7 days to go', 'Friday 25 December', 'Read Day 1', 'Day 1 opens here on Friday 1 January', 'her few jobs.', 'her before kicker', 'her before text'], 'a week before');
  assertSound(week, 'a week before');
  assertSays(await today('2026-12-31 23:59'), ['1 day to go'], 'the evening before');
  assertSays(await today('2027-01-01 00:00'), ['Day 1', 'Friday 1 January', 'her body 1'], 'midnight');
  assertSays(await today('2027-06-29 23:59'), ['Day 180', 'her title 180'], 'the last evening');
  assertSays(await today('2027-06-30 00:00'), ['her closing words'], 'the day after');
}, BY_ITSELF);

inEach('all days are there twice, in the picture and in the calendars, and both say the same', async (look, chosen) => {
  await api.setNow(at('2027-03-18 12:00'));
  for (const day of [1, 2, 45, 77]) await mark(her, day);
  const html = await open('/flower', her, chosen);
  const links = (name) => tagsOf(html).filter((t) => t.name === 'a' && t.attrs.class?.split(' ')[0] === name)
    .map(({ attrs }) => [attrs.href, attrs.class, attrs.href.replace('/day/', ''), attrs['aria-label']]);
  const [dots, cells] = [links('dot'), links('cell')];
  assert.deepEqual(dots.map(([, , day]) => Number(day)), Array.from({ length: DAYS }, (_, i) => i + 1));
  assert.deepEqual(cells.map(([, , day]) => day), dots.map(([, , day]) => day));
  for (const [i, [, classes, , label]] of cells.entries()) {
    const { date, month } = dateOf(i + 1);
    assert.equal(label, `${date} ${month}, ${dots[i][3]}`);
    assert.equal(classes.replace('cell ', ''), dots[i][1].replace('dot ', ''), label);
  }
  assert.equal(dots[76][3], 'Day 77, today, coloured in');

  // A month begins below its own weekday; the weeks of the book begin on a Friday.
  const months = [...html.matchAll(/<section class="month">([^]*?)<\/section>/g)].map(([, month]) => month);
  assert.deepEqual(months.map((month) => says(/<h3>[^]*?<\/h3>/.exec(month)[0])), ['January', 'February', 'March', 'April', 'May', 'June']);
  const starts = months.map((month) => Number(/<li class="from-(\d)">/.exec(month)?.[1] ?? 1));
  assert.deepEqual(starts, ['01', '02', '03', '04', '05', '06'].map((m) => (new Date(`2027-${m}-01T00:00Z`).getUTCDay() + 2) % 7 + 1));
}, BY_ITSELF);

inEach('a week’s page lists its days, and says which of them are coloured in', async (look, chosen) => {
  for (const day of [8, 10]) await mark(her, day);
  const daysOf = async (path) => [...(await open(path, her, chosen)).matchAll(/<a class="(long[^"]*)" href="([^"]*)">([^]*?)<\/a>/g)].map(([, classes, to, inside]) => [to, says(inside), classes.split(' ').includes('on')]);
  assert.deepEqual(await daysOf('/week/2'), [
    ['/day/8', 'her title 8 Friday, Day 8, coloured in', true], ['/day/9', 'her title 9 Saturday, Day 9', false], ['/day/10', 'her title 10 Sunday, Day 10, today, coloured in', true],
    ['/day/11', 'her title 11 Monday, Day 11', false], ['/day/12', 'her title 12 Tuesday, Day 12', false], ['/day/13', 'her title 13 Wednesday, Day 13', false], ['/day/14', 'her title 14 Thursday, Day 14', false]]);
  assert.equal((await daysOf('/week/26')).length, 5);
}, BY_ITSELF);

inEach('the cover leads to today, and to the first page of the book', async (look, chosen) => {
  const page = await open('/cover', her, chosen);
  const links = linksOf(BY_ITSELF.includes(look) ? part(page, 'main') : page); // a menu leads to all pages anyway
  for (const to of ['/today', '/book/how']) assert.ok(links.includes(to), to);
});

inEach('the list of all pages marks the week it is now, and none before Day 1 or after Day 180', async (look, chosen) => {
  for (const [moment, week] of [['2026-12-31 23:59', []], ['2027-01-01 00:00', ['/week/1']], ['2027-01-10 12:00', ['/week/2']], ['2027-06-30 00:00', []]]) {
    await api.setNow(at(moment));
    assert.deepEqual(tagsOf(part(await open('/book', her, chosen), 'main')).filter((t) => has(t, 'now') && t.name === 'a').map((t) => t.attrs.href), week, moment);
  }
});

// The styles

/** All of what each look has, without the comments. */
const styles = Object.fromEntries([['garden', ['app.css']], ...Object.entries(LATER).map(([look, { css }]) => [look, css])]
  .map(([look, css]) => [look, css.map((name) => readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8').replace(/\/\*[^]*?\*\//g, '')).join('\n')]));

test('the styles keep clear of what old browsers get wrong', () => {
  for (const [name, style] of Object.entries(styles)) {
    // Chrome 114 to 120 tears words if this is written in its short form.
    assert.match(style, /text-wrap-style: balance/, name);
    assert.doesNotMatch(style, /text-wrap: *balance/, name);
    // Older Safaris let go of the bar at the foot, or leave out words. What asks for "scrollbar-gutter" first isn't for them.
    assert.doesNotMatch(style.replace(/^@supports \(scrollbar-gutter: stable\) \{.*\}$/gm, ''), /overflow(?:-[xy])?: *clip/, name);
    // Safari before 16.4 draws outlines with square corners. They are only for the focus.
    for (const [, selector] of style.matchAll(/([^{}]*)\{[^{}]*outline: (?!none|0)[^{}]*\}/g)) assert.match(selector, /:focus|forced|\[aria-current\]/, `${name}: ${selector.trim()}`);
    // Chrome 91 counts the line above the two books as a cell, and moves them along. So each has its place, unless nothing stands above.
    if (/^legend \{/m.test(style)) assert.match(style, /^\.pick\.his \{ grid-area: 1 \/ 1; \} \.pick\.her \{ grid-area: 1 \/ 2; \}$/m, name);
    // These need Safari 16 to 17.5, which older iPhones never get.
    assert.doesNotMatch(style, /subgrid|color-mix|@container|&:|light-dark|@scope/, name);
  }
});

test('no page is green, neither its ground nor what is large on it', () => {
  for (const [name, style] of Object.entries(styles)) {
    const large = [...style.matchAll(/--(?:ground|side|card|hero|sky|stage|page|h\d): ([^;]+);/g)].flatMap(([, colours]) => colours.match(/#[0-9a-f]{3,6}\b/g) ?? []);
    assert.ok(large.length >= 6, name);
    for (const colour of large) {
      const [red, green, blue] = (colour.length === 4 ? colour.replace(/[^#]/g, '$&$&') : colour).match(/[0-9a-f]{2}/g).map((part) => parseInt(part, 16));
      // Greenest of the three, and more than a hint of it: #f7f7f3 is white, #0b261f is a wood at night.
      const isGreen = green > Math.max(red, blue) && green - Math.min(red, blue) > green * 0.12;
      assert.ok(!isGreen, `${name}: ${colour}`);
    }
  }
});

test('the styles ask nothing of other sites, and all their files are there', () => {
  for (const [name, style] of Object.entries(styles)) {
    const files = [...style.matchAll(/url\(([^)]*)\)/g)].map(([, to]) => to).filter((to) => !to.startsWith('#')); // those are in the drawing itself
    assert.ok(files.length >= 5, name);
    for (const to of files) {
      assert.match(to, /^\/fonts\/[\w-]+\.woff2$/, name);
      assert.ok(readFileSync(new URL(`../public${to}`, import.meta.url)).length > 1000, `${name}: ${to}`);
    }
  }
});

inEach('a page asks for its own style and font first, and for the same scripts as in Garden', async (look, chosen) => {
  const filesOf = (html) => tagsOf(html).filter((t) => t.name === 'link' || t.name === 'script').map(({ attrs }) => attrs.href ?? attrs.src);
  const swap = (files) => files.flatMap((file) => (file.endsWith('/app.css') ? LATER[look].css.map((css) => file.replace('app.css', css)) : file.replace('/dm-sans.', `/${LATER[look].font}.`)));
  for (const [path, cookie] of [['/'], ...WAYS_IN.map((path) => [path]), ['/start'], ['/nope'], ['/today', her], ['/settings', his]]) {
    const [first, second] = [filesOf(await open(path, cookie, GARDEN)), filesOf(await open(path, cookie, chosen))];
    assert.deepEqual(second, swap(first), path);
    assert.notDeepEqual(second, first, path);
    for (const file of second) assert.equal((await api.get(file)).status, 200, file);
  }
});
