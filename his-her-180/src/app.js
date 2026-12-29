// Decides what answers a request.

import * as accounts from './accounts.js';
import { DAYS, today } from './calendar.js';
import { fileAt } from './files.js';
import { goTo, guarded, reply, show } from './http.js';
import { bookPage, closingPage, contentsPage, coverPage } from './pages/book.js';
import * as copies from './pages/copy.js';
import { beforePage, dayPage } from './pages/day.js';
import { flowerPage } from './pages/flower.js';
import { loginPage } from './pages/login.js';
import { notesPage } from './pages/notes.js';
import { brokenPage, lockedPage, lostPage, openPage } from './pages/open.js';
import { settingsPage } from './pages/settings.js';
import { startPage } from './pages/start.js';
import { weekPage } from './pages/week.js';
import * as records from './records.js';

const OPEN = new Map(Object.entries(accounts.open));
const MEMBERS = new Map(Object.entries({ ...accounts.members, ...records.members, ...copies.members }));
const LONGEST_REQUEST = 50_000; // bytes; the longest this site makes is a note of 4,000 letters

/** Today's page: the book's opening pages until Day 1, then each day's page, then the last page. */
function todayPage(context) {
  const day = today(context.now);
  return day < 1 ? beforePage(context) : day > DAYS ? closingPage(context) : dayPage(context, day);
}

/** Pages that need a login. A page returns nothing if this person's book doesn't have it. */
const PAGES = [
  [/^\/today$/, todayPage],
  [/^\/day\/([1-9]\d{0,2})$/, (context, day) => dayPage(context, Number(day))],
  [/^\/week\/([1-9]\d?)$/, (context, week) => weekPage(context, Number(week))],
  [/^\/flower$/, flowerPage],
  [/^\/book$/, contentsPage],
  [/^\/book\/([\w-]+)$/, (context, id) => bookPage(context, id)],
  [/^\/cover$/, coverPage],
  [/^\/closing$/, closingPage],
  [/^\/notes(?:\/([a-z-]+))?$/, notesPage],
  [/^\/settings$/, settingsPage],
];

function memberPage(path) {
  for (const [pattern, make] of PAGES) {
    const match = pattern.exec(path);
    if (match) return (context) => make(context, ...match.slice(1));
  }
  return null;
}

/** What a request says, or null if it's longer than any this site makes. It doesn't have to state its size. */
async function textOf(request) {
  const pieces = [];
  let size = 0;
  for await (const piece of request.body ?? []) {
    size += piece.length;
    if (size > LONGEST_REQUEST) return null;
    pieces.push(piece);
  }
  return new Blob(pieces).text();
}

function parsed(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * `bookOf(env, who)` gives a person's book in the format of tools/README.md, or null while it's locked; `now`
 * returns milliseconds. `onLink(env, token)` hears of every set-up link before it's looked up, and says
 * whether it may be used. `fromZip` is true if the links came in the zip that this site was uploaded as.
 */
export function createApp({ bookOf, now = Date.now, onLink = async () => true, fromZip = false }) {
  async function api(request, env, url) {
    const handler = OPEN.get(url.pathname) ?? MEMBERS.get(url.pathname);
    if (!handler || request.method !== 'POST') return reply(404);
    // Browsers name the site a request comes from, so another site can't act for a logged-in person.
    if (request.headers.get('Origin') !== url.origin) return reply(403);
    const text = await textOf(request);
    if (text === null) return reply(413);
    const body = parsed(text);
    const time = now();
    const me = await accounts.session(request, env, time);
    // A page says whose it is. One left open by her can't save into his book once he has logged in.
    if (MEMBERS.has(url.pathname) && (!me || (body?.who ?? me.who) !== me.who)) return reply(401);
    return handler({ request, env, now: time, body, me, bookOf, onLink });
  }

  async function pages(request, env, url) {
    const path = url.pathname;
    const make = memberPage(path);
    if (!make && !['/', '/login', '/start'].includes(path)) return show(request, env, lostPage(), 404);
    const time = now();
    const me = await accounts.session(request, env, time);
    const context = { env, now: time, me, fromZip };

    if (path === '/') return show(request, env, await openPage(context));
    if (path === '/start') return show(request, env, startPage());
    if (path === '/login') {
      const wanted = url.searchParams.get('to') ?? '';
      const to = memberPage(wanted) ? wanted : '/today';
      return me ? goTo(to) : show(request, env, await loginPage(context, to));
    }
    if (!me) return goTo(`/login?to=${encodeURIComponent(path)}`);
    const book = await bookOf(env, me.who);
    if (!book) return show(request, env, lockedPage(me.who), 503);
    const page = await make({ ...context, book });
    return page ? show(request, env, page) : show(request, env, lostPage(), 404);
  }

  async function answer(request, env) {
    const url = new URL(request.url);
    // Logging in needs https, and the browser may start without it.
    if (url.protocol === 'http:') return goTo(url.href.replace('http:', 'https:'), 308);
    const isApi = url.pathname.startsWith('/api/');
    try {
      return await fileAt(env, url) ?? await (isApi ? api : pages)(request, env, url);
    } catch (error) {
      console.error(error);
      return isApi ? reply(500) : show(request, env, brokenPage(), 500);
    }
  }

  return {
    fetch: async (request, env) => guarded(await answer(request, env)),
  };
}
