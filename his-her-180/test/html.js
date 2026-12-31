// Reads the site's own pages. Every value on them is escaped, so a tag never
// holds a stray < or >, and this can stay small.

import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';

const TAG = /<(\/?)([a-z][a-zA-Z0-9]*)((?:\s+[a-zA-Z][a-zA-Z0-9:-]*(?:="[^"<>]*")?)*)\s*(\/?)>/g;
/** The only ones the site writes. They keep Cloudflare from rewriting e-mail addresses in notes. */
const COMMENT = /<!--\/?email_off-->/g;
const NEVER_CLOSED = new Set(['meta', 'link', 'input', 'br', 'hr', 'img']);
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

const decode = (text) => text.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]);
const collapse = (text) => text.replace(/\s+/g, ' ').trim();
const textIn = (inside) => collapse(decode(inside.replace(COMMENT, '').replace(TAG, '')));

/** Every opening tag, as { name, attrs }. */
export function tagsOf(html) {
  return [...html.matchAll(TAG)].filter(([, closing]) => !closing).map(([, , name, attrs]) => ({
    name,
    attrs: Object.fromEntries([...attrs.matchAll(/([a-zA-Z][a-zA-Z0-9:-]*)(?:="([^"]*)")?/g)].map(([, k, v = '']) => [k, decode(v)])),
  }));
}

/** The words a person sees. */
export function textOf(html) {
  return textIn(html.slice(html.indexOf('<body')));
}

/** What the switch for the four looks says, which every page has at its top. */
export const SWITCH = 'Look Pine Garden Dahlia Coffee Light Dark This device remembers it.';

/** What a link in the page itself, not in its menu, is called by a screen reader: its label, or else what is written on it. */
export function nameOf(html, href) {
  const [, attrs, inside] = [...html.slice(html.indexOf('<main')).matchAll(/<a\b([^>]*)>([^]*?)<\/a>/g)].find(([, own]) => own.includes(` href="${href}"`));
  return tagsOf(`<a${attrs}>`)[0].attrs['aria-label'] ?? textIn(inside);
}

export const linksOf = (html) => tagsOf(html).filter((t) => t.name === 'a').map((t) => t.attrs.href);

/** What a browser puts in the page's text box: it drops one line break at the start. */
export const typedNote = (html) => decode(/<textarea[^>]*>([^]*?)<\/textarea>/.exec(html)[1]).replace(/^\n/, '');

/** What is in the boxes of a table to fill in. */
export const typedCells = (html) => [...html.matchAll(/<textarea data-cell[^>]*>([^]*?)<\/textarea>/g)].map(([, text]) => decode(text));

/** Fails unless the page is sound: tags match, one h1, a title, ids used once, nothing inline, every part in its place and named. */
export function assertSound(html, where) {
  const open = [];
  const parts = []; // what the page is made of
  let count = 0;
  for (const [tag, closing, name, , selfClosed] of html.matchAll(TAG)) {
    count++;
    if (!closing && open.length === 2 && open[1] === 'body') parts.push(name);
    if (closing) assert.equal(open.pop(), name, `${where}: ${tag} closes the wrong tag`);
    else if (!selfClosed && !NEVER_CLOSED.has(name)) open.push(name);
  }
  assert.deepEqual(open, [], `${where}: tags left open`);
  assert.equal(html.replace(COMMENT, '').split('<').length - 2, count, `${where}: a < that is not a tag`);
  assert.match(html, /^<!doctype html>/);
  // A screen reader jumps between these. A page of a book has a way past what is on every page first. In Garden the menu
  // stands by itself, with a link that closes it; in the others there is only what is in the header.
  assert.match(parts.join(' '), /^(?:header main|a nav a header main footer|a header main footer)$/, `${where}: the parts of the page`);

  const tags = tagsOf(html);
  const named = (name) => tags.filter((t) => t.name === name);
  assert.equal(named('h1').length, 1, `${where}: one h1`);
  assert.equal(named('title').length, 1, `${where}: a title`);
  for (const script of named('script')) assert.match(script.attrs.src ?? '', /^\/files\/\w+\/\w+\.js$/, `${where}: an inline script`);
  assert.equal(named('style').length, 0, `${where}: an inline style`);
  for (const { name, attrs } of tags) {
    for (const key of Object.keys(attrs)) assert.doesNotMatch(key, /^(style|on.*)$/, `${where}: <${name} ${key}>`);
  }
  for (const [, inside] of html.matchAll(/<section[^>]*>([^]*?)<\/section>/g)) assert.match(inside, /<h[1-6]/, `${where}: a section without a title`);
  for (const [, inside] of html.matchAll(/<table[^>]*>([^]*?)<\/table>/g)) {
    const widths = inside.split('<tr').slice(1).map((row) => tagsOf(`<tr${row}`).filter((t) => t.name !== 'tr')
      .reduce((sum, { name, attrs }) => sum + (name === 'td' || name === 'th' ? Number(attrs.colspan ?? 1) : 0), 0));
    assert.equal(new Set(widths).size, 1, `${where}: a table whose rows have ${widths} columns`);
  }
  const ids = tags.map((t) => t.attrs.id).filter(Boolean);
  assert.equal(new Set(ids).size, ids.length, `${where}: an id is used twice`);
  assertNamed(html, tags, ids, where);
}

/** Fails unless everything to tap or type in has a name to see or hear, and a line that says what became of it. */
function assertNamed(html, tags, ids, where) {
  const labels = tags.filter((t) => t.name === 'label' && 'for' in t.attrs).map((t) => t.attrs.for);
  const names = tags.flatMap((t) => [t.attrs['aria-labelledby'], t.attrs['aria-describedby']]).filter((id) => id !== undefined);
  for (const id of [...labels, ...names]) assert.ok(ids.includes(id), `${where}: nothing on the page is called “${id}”`);

  for (const { name, attrs } of tags) if (name === 'nav') assert.ok(attrs['aria-label'] ?? attrs['aria-labelledby'], `${where}: a list of links without a name`);
  for (const [, inside] of html.matchAll(/<form\b(?![^>]* role="search")[^>]*>([^]*?)<\/form>/g)) assert.match(inside, /<p class="status" role="alert"><\/p>/, `${where}: a form that can’t say what is wrong`);

  const inLabels = [...html.matchAll(/<label[^>]*>([^]*?)<\/label>/g)].filter(([, inside]) => textIn(inside)).flatMap(([, inside]) => tagsOf(inside));
  const hasName = ({ attrs }) => attrs['aria-hidden'] || attrs['aria-label'] || attrs['aria-labelledby'] || labels.includes(attrs.id);
  for (const t of tags.filter(({ name }) => name === 'input' || name === 'textarea')) {
    assert.ok(hasName(t) || inLabels.some((other) => isDeepStrictEqual(other, t)), `${where}: a field without a name: ${JSON.stringify(t)}`);
  }
  for (const [tag, , inside] of html.matchAll(/<(button|a)\b[^>]*>([^]*?)<\/\1>/g)) {
    assert.ok(textIn(inside) || hasName(tagsOf(tag)[0]), `${where}: nothing says where this leads or what it does: ${tag}`);
  }
  for (const { name, attrs } of tags) for (const key of ['aria-pressed', 'aria-checked']) {
    if (key in attrs) assert.match(attrs[key], /^(true|false)$/, `${where}: <${name}> is neither on nor off`);
  }
  for (const { index, 0: button } of html.matchAll(/<button\b[^>]*data-(?:mark|act)=[^>]*>/g)) {
    const line = tagsOf(html.slice(index)).find((t) => t.attrs.class === 'status');
    assert.equal(line?.attrs.role, 'status', `${where}: no line says what became of ${button}`);
    if (button.includes('data-mark')) assert.match(html.slice(index).split('</button>')[1], /^\s*<p class="status"/, `${where}: no line of its own for ${button}`);
  }
}

/** Opens every page that can be reached from `start`, and checks the places on them that links lead to. Returns Map of path to HTML. */
export async function crawl(get, start) {
  const pages = new Map();
  let next = [start];
  while (next.length) {
    const opened = await Promise.all(next.splice(0, 20).map(async (path) => [path, await get(path)]));
    for (const [path, response] of opened) {
      assert.equal(response.status, 200, path);
      pages.set(path, await response.text());
    }
    const found = opened.flatMap(([path]) => linksOf(pages.get(path))).filter((to) => to.startsWith('/')).map((to) => to.split('#')[0]);
    next = [...new Set([...next, ...found])].filter((path) => !pages.has(path));
  }
  for (const to of new Set([...pages.values()].flatMap(linksOf).filter((to) => /^\/.*#/.test(to)))) {
    const [path, id] = to.split('#');
    assert.ok(tagsOf(pages.get(path)).some((t) => t.attrs.id === id), `nothing on ${path} is called ${id}`);
  }
  return pages;
}

const inline = (parts) => parts.map((x) => (typeof x === 'string' ? x : x.b ?? x.x));

function blockTexts(block) {
  switch (block.t) {
    case 'p': case 'small': return inline(block.x);
    case 'h': return [block.x];
    case 'ul': case 'ol': return block.items.flatMap(inline);
    case 'card': case 'say': return [block.title, ...block.blocks.flatMap(blockTexts)];
    case 'rows': return block.items.flatMap(([head, text]) => [head, ...inline(text)]);
    case 'prices': return block.items.flat();
    case 'swatches': return block.items.map(([name]) => name);
    case 'fig': return [...block.svg.words.map((w) => w.t), block.head ?? '', ...inline(block.x ?? [])];
    case 'nights': return block.legend;
    case 'fill': return block.cols;
    default: throw new Error(`unknown block ${block.t}`);
  }
}

/** Everything a book says, page by page, in reading order: [path, texts]. In some looks
 *  every page begins with its title. Pine's list of weeks is without their dates. */
export function bookTexts(book, { titlesFirst = false, dated = true } = {}) {
  const top = (small, title) => (titlesFirst ? [...title, small] : [small, ...title]);
  return [
    ['/cover', [...top(book.cover.kicker, [...book.cover.title, ...book.cover.lines]), book.cover.foot]],
    // The third sentence is about the colour of photo days, which means "done" on the site.
    ['/flower', book.flower.slice(0, 2)],
    ['/book', [...top(book.contents.kicker, book.contents.title), ...book.contents.items.map(([label]) => label),
      ...top(book.weekList.kicker, book.weekList.title),
      ...book.weeks.flatMap((week, i) => (dated ? [`Week ${i + 1} ${week.title.join(' ')}`, `Day ${i * 7 + 1}, ${week.dates}`] : [`${i + 1}. ${week.title.join(' ')}`, `Day ${i * 7 + 1}`]))]],
    ...book.order.map((id) => [`/book/${id}`, [...top(book.pages[id].kicker, book.pages[id].title), ...book.pages[id].blocks.flatMap(blockTexts)]]),
    ...book.weeks.map((week, i) => [`/week/${i + 1}`, [`Week ${i + 1}`, week.dates, ...week.title, ...inline(week.intro), ...week.rows.flat(), ...week.ask]]),
    ...book.days.map((day, i) => [`/day/${i + 1}`, [...top(day.date, [`Day ${i + 1}`]), day.title, ...inline(day.body),
      day.tonight.head, ...day.tonight.chips.map(([text]) => text), day.move.head, ...inline(day.move.text), day.mind.head, ...inline(day.mind.text)]]),
    ['/closing', [book.closing.text]],
  ];
}

/** Fails unless the page says all of `texts`, in that order. */
export function assertSays(html, texts, where) {
  const text = textOf(html);
  let from = 0;
  for (const piece of texts.map(collapse).filter(Boolean)) {
    const found = text.indexOf(piece, from);
    assert.notEqual(found, -1, `${where}: missing or out of order: ${piece}`);
    from = found + piece.length;
  }
}
