// The notebook: pages that a person writes for themselves, with a title, and if they like a topic and a link.

import { isoDate, today, dateOf, DAYS } from './calendar.js';
import { lockedNote } from './blocks.js';
import { change, drawers } from './drawers.js';
import { html } from './html.js';
import { reply } from './http.js';
import { icon } from './icons.js';

const PAGES = 200;
export const LONGEST = { title: 120, topic: 40, link: 400, text: 4000 };

/**
 * They are kept on eight shelves. To open each page by itself would take more processing for a list of all of them
 * than Cloudflare's free plan allows, and all of them together could grow larger than one row of its databases can be.
 */
const SHELVES = Array.from({ length: 8 }, (_, i) => `pages-${i}`);
const shelfOf = (id) => SHELVES[[...id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % SHELVES.length];

const isId = (value) => typeof value === 'string' && /^[\w-]{1,24}$/.test(value);

/** All of a person's pages, the newest first, each as { id, rev, title, topic, link, text, made }. `locked` is true if some can't be opened. */
export async function entries(env, who) {
  const shelves = await drawers(env, who, SHELVES);
  const all = shelves.flatMap(({ value }) => Object.entries(value ?? {}).map(([id, page]) => ({ id, ...page })));
  return { all: all.sort((a, b) => b.made - a.made || (a.id < b.id ? -1 : 1)), locked: shelves.some(({ locked }) => locked) };
}

/** The date a page was made on: "10 January", and the year if it isn't that of the book. */
export function madeOn({ made }) {
  const { date, month, year } = dateOf(today(made));
  return `${date} ${month}${year === dateOf(DAYS).year ? '' : ` ${year}`}`;
}

/** Keeps a page as `rev` + 1. Returns { status, rev }: 409 if another device was faster, with the rev that is there now. */
export async function keepPage({ env, now, me: { who } }, id, rev, page) {
  let there = rev;
  const { status } = await change(env, who, shelfOf(id), (value) => {
    const pages = value ?? {};
    const { rev: last = 0, made = now, ...old } = pages[id] ?? {};
    there = last;
    if (last === rev + 1 && JSON.stringify(old) === JSON.stringify(page)) return pages; // the same save, whose answer got lost
    if (last !== rev) return 409;
    there = rev + 1;
    return { ...pages, [id]: { ...page, rev: there, made } };
  });
  return { status, rev: there };
}

/** True for a page as somebody can write it. */
function pageIn({ title, topic, link, text } = {}) {
  const page = { title, topic, link, text };
  if (!Object.entries(page).every(([name, value]) => typeof value === 'string' && value.length <= LONGEST[name])) return null;
  const isLink = link === '' || /^https?:$/.test(URL.parse(link)?.protocol);
  return title.trim() !== '' && isLink ? { ...page, title: title.trim(), topic: topic.trim() } : null;
}

async function save(context) {
  const { env, body, me } = context;
  const page = pageIn(body ?? undefined);
  if (!page || !isId(body.id) || !Number.isSafeInteger(body.rev) || body.rev < 0) return reply(400);
  if (body.rev === 0 && await isFull(env, me.who, body.id)) return reply(413);
  const { status, rev } = await keepPage(context, body.id, body.rev, page);
  return reply(status, status === 503 ? {} : { rev });
}

/** True if there's no room for another page. One that is there already always has its place. */
export async function isFull(env, who, id) {
  const { all } = await entries(env, who);
  return all.length >= PAGES && !all.some((page) => page.id === id);
}

async function remove({ env, body, me }) {
  if (!isId(body?.id)) return reply(400);
  const { status } = await change(env, me.who, shelfOf(body.id), (value) => {
    const { [body.id]: _, ...others } = value ?? {};
    return Object.keys(others).length ? others : null;
  });
  return reply(status);
}

/** Requests that need a login; handlers get it as `me`. */
export const members = { '/api/page': save, '/api/page/remove': remove };

// Pages

const wordsOf = (text) => text.toLowerCase().split(/\s+/).filter(Boolean);
const isAbout = (words, { title, topic, text }) => {
  const all = `${title}\n${topic}\n${text}`.toLowerCase();
  return words.every((word) => all.includes(word));
};

const START = 140;
const startOf = (text) => (text.length > START ? `${text.slice(0, START).replace(/\S*$/, '').trimEnd()}…` : text);

const item = (page) => html`<li><!--email_off--><h3><a href="/notebook/${page.id}">${page.title}</a></h3>
<p class="small">${page.topic && html`<b>${page.topic}</b> `}<time datetime="${isoDate(page.made)}">${madeOn(page)}</time></p>${page.text.trim() && html`
<p class="start">${startOf(page.text.trim())}</p>`}<!--/email_off--></li>
`;

/** The list of a person's pages, or those that have every word that was looked for. */
export async function notebookPage(look, context) {
  const { env, me: { who }, query } = context;
  const wanted = (query.get('q') ?? '').slice(0, 100).trim();
  const { all, locked } = await entries(env, who);
  const some = all.filter((page) => isAbout(wordsOf(wanted), page));
  return look.roomPage(context, {
    title: 'Notebook',
    line: 'Only shown to you',
    at: '/notebook',
    name: '/notebook',
    look: 'notebook',
    sections: [{
      kicker: 'Whatever you want to keep',
      title: 'Your pages',
      body: html`<p>A recipe, a list, something you read. Your notes on the days are under <a href="/notes">Notes</a>.</p>
<div class="buttons"><a class="button" href="/notebook/new">${icon('plus')}New page</a></div>${all.length > 0 && html`
<form class="search" role="search" action="/notebook"><label for="q">Look for words</label>
<div class="line"><input id="q" name="q" type="search" value="${wanted}" maxlength="100" autocomplete="off"> <button class="button quiet">Search</button></div></form>`}${
  locked && lockedNote}${some.length > 0 ? html`
<ul class="titles">${some.map(item)}</ul>` : html`
<p class="empty">${wanted ? html`Nothing has all of these words: ${wanted}` : 'Nothing here yet.'}</p>`}${
  wanted && html`
<p><a class="onward" href="/notebook">Show all pages</a></p>`}`,
    }],
  });
}

/** One of them, to read and to change. "new" is one that isn't there yet. */
export async function entryPage(look, context, id) {
  const { env, me: { who } } = context;
  const [shelf] = id === 'new' ? [{}] : await drawers(env, who, [shelfOf(id)]);
  const page = id === 'new' ? { title: '', topic: '', link: '', text: '', rev: 0 } : shelf.value?.[id];
  if (!page && !shelf.locked) return null;
  const isNew = page?.rev === 0;
  const field = (name, label, more) => html`<label for="${name}">${label}</label>
<input id="${name}" name="${name}" value="${page[name]}" maxlength="${LONGEST[name]}" autocomplete="off"${more}>`;
  return look.roomPage(context, {
    title: 'Notebook',
    line: 'Only shown to you',
    at: isNew ? '/notebook/new' : `/notebook/${id}`,
    name: '/notebook',
    look: 'notebook one',
    sections: [{
      kicker: isNew ? 'Something new' : page && madeOn(page),
      title: isNew ? 'A new page' : 'Your page',
      body: !page ? lockedNote : html`<!--email_off--><form data-daily="page" data-rev="${page.rev}"${!isNew && html` data-id="${id}"`}>
${field('title', 'Title', html` required`)}
<label for="text">Text</label>
<textarea id="text" name="text" maxlength="${LONGEST.text}" autocomplete="off">
${page.text}</textarea>
<div class="fields"><div>${field('topic', 'Topic, if you like')}</div>
<div>${field('link', 'Link, if you like', html` type="url" placeholder="https://"`)}${page.link && html`
<p class="small"><a class="onward" href="${page.link}" target="_blank" rel="noreferrer">Open the link</a></p>`}</div></div>
<p class="status" role="alert"></p>
<div class="buttons"><button class="button">Save</button> <a class="button quiet" href="/notebook">Back to all pages</a></div>
</form><!--/email_off-->${!isNew && html`
<div class="away"><button type="button" class="button quiet" data-do="away" data-id="${id}">${icon('trash')}<span>Throw this page away</span></button>
<p class="status" role="status"></p></div>`}`,
    }],
  });
}
