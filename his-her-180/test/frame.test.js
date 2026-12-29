// What stands around every page: the menu, the bar at the top, the foot, and light or dark.

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { books } from './fixture.js';
import { at, startApi } from './helpers.js';
import { assertSound, linksOf, tagsOf, textOf } from './html.js';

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

const open = async (path, cookie) => (await api.get(path, { cookie })).text();
const part = (html, tag) => new RegExp(`<${tag}\\b[^>]*>[^]*?</${tag}>`).exec(html)?.[0] ?? '';
const menuOf = (html) => /<nav class="menu"[^]*?<\/nav>/.exec(html)?.[0] ?? '';
const says = (markup) => textOf(`<body>${markup}`);

const INSIDE = ['/today', '/day/3', '/day/30', '/day/99', '/week/2', '/week/5', '/flower', '/book', '/book/how', '/book/opening', '/cover', '/closing', '/notes', '/settings'];
const FOR_ALL = ['/', '/login', '/start', '/nope'];

// Light or dark

const lookOf = async (path, cookie) => {
  const response = await api.get(path, { cookie });
  const html = await response.text();
  return {
    dark: tagsOf(html).find((t) => t.name === 'html').attrs.class === 'dark',
    theme: tagsOf(html).find((t) => t.attrs.name === 'theme-color').attrs.content,
    sets: response.headers.getSetCookie(),
  };
};

test('pages are light until someone chooses dark on their device', async () => {
  for (const [path, login] of [['/'], ['/login'], ['/start'], ['/nope'], ['/today', her], ['/settings', his], ['/book/nope', his]]) {
    const cookie = (...more) => [login, ...more].filter(Boolean).join('; ');
    const light = { dark: false, theme: '#f7f7f3', sets: [] };
    assert.deepEqual(await lookOf(path, cookie()), light, path);
    for (const other of ['hh180-look=light', 'hh180-look=', 'hh180-look=darker', 'xhh180-look=dark', 'other=hh180-look=dark']) {
      assert.deepEqual(await lookOf(path, cookie(other)), light, `${path} ${other}`);
    }
    // Safari forgets within a week what a script has kept, unless the site says it again.
    const dark = { dark: true, theme: '#1e2421', sets: ['hh180-look=dark; Max-Age=31536000; Path=/; Secure; SameSite=Lax'] };
    assert.deepEqual(await lookOf(path, cookie('hh180-look=dark')), dark, path);
    assert.deepEqual(await lookOf(path, cookie('a=b', 'hh180-look=dark', 'c=d')), dark, path);
  }
});

test('every page has the button for light and dark, and it says what it does', async () => {
  for (const [paths, cookie] of [[INSIDE, her], [FOR_ALL, undefined]]) {
    for (const path of paths) {
      for (const [look, isDark] of [['', 'false'], ['; hh180-look=dark', 'true']]) {
        const html = await open(path, `${cookie ?? 'a=b'}${look}`);
        const buttons = tagsOf(html).filter((t) => t.name === 'button' && 'data-look' in t.attrs).map(({ attrs }) => attrs);
        assert.equal(buttons.length, path === '/settings' ? 2 : 1, path);
        for (const attrs of buttons) assert.deepEqual([attrs.type, attrs['aria-pressed'] ?? attrs['aria-checked']], ['button', isDark], path);
        assert.equal(buttons[0]['aria-label'], 'Dark colours', path);
      }
    }
  }
});

// The menu

test('every page of a book has the menu, the bar at the top and the foot, and says where it is', async () => {
  for (const [who, cookie] of [['his', his], ['her', her]]) {
    for (const path of INSIDE) {
      const html = await open(path, cookie);
      assertSound(html, path);
      const menu = menuOf(html);
      const main = linksOf(menu);
      for (const to of ['/today', '/week/2', '/flower', '/notes', '/book', '/settings']) assert.ok(main.includes(to), `${who} ${path}: the menu doesn’t lead to ${to}`);
      assert.equal(linksOf(html)[0], '#main', `${path}: past the menu first`);
      assert.ok(says(part(html, 'header')).startsWith(`${who}180 `), `${path}: ${says(part(html, 'header'))}`);
      assert.equal(says(part(html, 'footer')), 'Only your login opens this book. Both flowers', path);
    }
  }
});

test('the menu marks the page that is open', async () => {
  const marked = async (path) => {
    const tags = tagsOf(menuOf(await open(path, her))).filter((t) => t.attrs['aria-current']);
    return tags.map((t) => [t.attrs.href, t.attrs['aria-current']]);
  };
  for (const path of ['/today', '/flower', '/notes', '/book', '/settings', '/week/2']) assert.deepEqual(await marked(path), [[path, 'page']], path);
  assert.deepEqual(await marked('/day/10'), [['/today', 'page']], 'today at its own address');
  for (const path of ['/day/9', '/week/3', '/cover']) assert.deepEqual(await marked(path), [], path);
  // Pages that belong to a part of the book light that part up.
  assert.deepEqual(await marked('/book/opening'), [['/book/opening', 'page']]);
  assert.deepEqual(await marked('/book/second'), [['/book/opening', 'true']]);
  assert.deepEqual(await marked('/book/how'), [], 'before the first part');
});

test('the menu leads to the week that it is now', async () => {
  for (const [moment, to, label] of [
    ['2026-12-29 12:00', '/week/1', 'Week 1'], ['2027-01-01 00:00', '/week/1', 'This week'], ['2027-01-08 00:00', '/week/2', 'This week'],
    ['2027-06-29 23:59', '/week/26', 'This week'], ['2027-06-30 00:00', '/week/26', 'Week 26'],
  ]) {
    await api.setNow(at(moment));
    const menu = menuOf(await open('/settings', her));
    const week = [...menu.matchAll(/<a href="(\/week\/\d+)"[^>]*>([^]*?)<\/a>/g)].map(([, href, inside]) => [href, says(inside)]);
    assert.deepEqual(week, [[to, label]], moment);
  }
});

test('the menu names the parts that belong to the book: its own choice, or the first eight of its list', async () => {
  const partsOf = async (cookie) => [...menuOf(await open('/settings', cookie)).matchAll(/<a href="(\/book\/[\w-]+)"[^>]*>([^]*?)<\/a>/g)].map(([, to, inside]) => [to, says(inside)]);
  assert.deepEqual(await partsOf(her), books.her.sections.map((id) => [`/book/${id}`, books.her.contents.items.find(([, to]) => to === id)[0]]));
  assert.ok(!('sections' in books.his));
  assert.deepEqual(await partsOf(his), books.his.contents.items.slice(0, 8).map(([label, id]) => [`/book/${id}`, label]));
});

test('pages that anyone can open have no menu, and lead nowhere but to the first page and the login', async () => {
  for (const path of FOR_ALL) {
    for (const cookie of [undefined, her]) {
      if (cookie && path === '/login') continue;
      const html = await open(path, cookie);
      assertSound(html, path);
      assert.equal(menuOf(html), '', path);
      for (const to of linksOf(html)) assert.ok(['/', '/login', ...(cookie ? ['/today'] : [])].includes(to), `${path} links to ${to}`);
    }
  }
});
