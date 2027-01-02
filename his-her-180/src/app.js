// Decides what answers a request.

import * as accounts from './accounts.js';
import { DAYS } from './calendar.js';
import * as companion from './companion.js';
import * as copies from './copy.js';
import { courseOf } from './course.js';
import * as cycle from './cycle.js';
import * as daily from './daily.js';
import * as entries from './entries.js';
import { fileAt } from './files.js';
import { goTo, guarded, reply, show } from './http.js';
import { pagesFor } from './looks.js';
import { broken, lost } from './messages.js';
import * as pace from './pace.js';
import * as records from './records.js';
import * as reminders from './reminders.js';
import * as resets from './reset.js';
import { togetherPage } from './together.js';
import * as water from './water.js';

const OPEN = new Map(Object.entries(accounts.open));
const MEMBERS = new Map(Object.entries({
  ...accounts.members, ...records.members, ...pace.members, ...resets.members, ...copies.members, ...daily.members, ...cycle.members, ...reminders.members, ...water.members, ...entries.members, ...companion.members,
}));
const LONGEST_REQUEST = 50_000; // bytes; the longest this site makes is a note of 4,000 letters

/** Today's page: the one of its day, or the last page after Day 180. Before Day 1 and in a pause it says what comes next. */
function todayPage(look, context) {
  const { current, reached, paused } = context.course;
  if (current !== null) return look.dayPage(context, current);
  return reached > DAYS && !paused ? look.closingPage(context) : look.beforePage(context);
}

/** Pages that need a login, as the look has them that was chosen. It returns nothing if this person's book doesn't have a page. */
const PAGES = [
  [/^\/today$/, todayPage],
  [/^\/day\/([1-9]\d{0,2})$/, (look, context, day) => look.dayPage(context, Number(day))],
  [/^\/week\/([1-9]\d?)$/, (look, context, week) => look.weekPage(context, Number(week))],
  [/^\/flower$/, (look, context) => look.flowerPage(context)],
  [/^\/book$/, (look, context) => look.contentsPage(context)],
  [/^\/book\/([\w-]+)$/, (look, context, id) => look.bookPage(context, id)],
  [/^\/cover$/, (look, context) => look.coverPage(context)],
  [/^\/closing$/, (look, context) => look.closingPage(context)],
  [/^\/notes(?:\/([a-z-]+))?$/, (look, context, part) => look.notesPage(context, part)],
  [/^\/plan$/, pace.planPage],
  [/^\/reset$/, resets.resetPage],
  [/^\/together$/, togetherPage],
  [/^\/cycle$/, cycle.cyclePage],
  [/^\/water$/, water.waterPage],
  [/^\/notebook$/, entries.notebookPage],
  [/^\/notebook\/([\w-]{1,24})$/, entries.entryPage],
  [/^\/companion$/, companion.companionPage],
  [/^\/companion\/([\w-]{1,20})$/, companion.chatPage],
  [/^\/settings$/, (look, context) => look.settingsPage(context)],
];

function memberPage(path) {
  for (const [pattern, make] of PAGES) {
    const match = pattern.exec(path);
    if (match) return (look, context) => make(look, context, ...match.slice(1));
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
 * `bookOf(env, who)` gives a person's book in the format of tools/README.md; `now` returns milliseconds.
 * `onLink(env, token)` hears of every set-up link before it's looked up, and says whether it may be used.
 * `onLogin(env, who, key)` hears of every password that is tried. If the site came with passwords, `given` has the salt
 * of each, { his, her }: an account that still has the same one has never had another password.
 * `site` is the site's address, for an edition that is woken up at the times in wrangler.jsonc.
 */
export function createApp({ bookOf, now = Date.now, onLink = async () => true, onLogin = async () => {}, given = {}, site }) {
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
    return handler({ request, env, now: time, body, me, course: me && courseOf(me.course, time), bookOf, onLink, onLogin, given, origin: url.origin });
  }

  async function pages(request, env, url) {
    const path = url.pathname;
    const look = pagesFor(request);
    const make = memberPage(path);
    if (!make && !['/', '/login', '/signup', '/start', '/password'].includes(path)) return show(request, env, look.message(lost), 404);
    const time = now();
    const me = await accounts.session(request, env, time);
    const context = { env, now: time, me, course: me && courseOf(me.course, time), given, origin: url.origin, query: url.searchParams };
    const wanted = url.searchParams.get('to') ?? '';
    const to = memberPage(wanted) ? wanted : '/today';

    if (path === '/') return show(request, env, await look.openPage(context));
    if (path === '/start') return show(request, env, look.startPage());
    if (['/login', '/signup'].includes(path) && me) return goTo(to);
    if (path === '/login') return show(request, env, await look.loginPage(context, to));
    if (path === '/signup') return given.his ? show(request, env, await look.signupPage(context, to)) : goTo('/login');
    if (!me) return goTo(`/login?to=${encodeURIComponent(path)}`);
    if (path === '/password') return await accounts.canChoose(context) ? show(request, env, look.passwordPage(context, to)) : goTo('/settings#your-password');
    const page = await make(look, { ...context, book: await bookOf(env, me.who) });
    return page ? show(request, env, page) : show(request, env, look.message(lost), 404);
  }

  async function answer(request, env) {
    const url = new URL(request.url);
    // Logging in needs https, and the browser may start without it.
    if (url.protocol === 'http:') return goTo(url.href.replace('http:', 'https:'), 308);
    const isApi = url.pathname.startsWith('/api/');
    try {
      if (url.pathname === '/clock') return await reminders.tick(env, url.origin, now());
      return await fileAt(env, url) ?? await (isApi ? api : pages)(request, env, url);
    } catch (error) {
      console.error(error);
      return isApi ? reply(500) : show(request, env, pagesFor(request).message(broken), 500);
    }
  }

  return {
    fetch: async (request, env) => guarded(await answer(request, env)),
    ...(site && { scheduled: (event, env) => reminders.tick(env, site, now()) }),
  };
}
