// Saves what a person taps and types. Without this script the pages can only be read.
//
// A note is kept on the phone, under hh180:<who>:<page>, from the first letter
// until the site has it. A bad connection or a closed page loses nothing.

const { who } = document.body.dataset;
const READER = 'hh180'; // whose book this browser has open, for its other tabs
const SAVED = 'hh180-saved'; // which note this browser saved last, and when
const DRAFTS = `hh180:${who}:`;
const LONG_AWAY = 10 * 60_000;

/** Keeps something on the phone. False if there is no room for it. */
function store(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

// Talking to the site

let unanswered = 0;

// What is said about an answer can take up room, and everything below it moves. A button that is just being pressed
// would be missed then. So an answer waits until it's let go, for a second at most.
let still = Promise.resolve();
let letGo = () => {};
function pressed() {
  still = new Promise((done) => { letGo = done; });
  setTimeout(letGo, 1000);
}
const released = () => setTimeout(letGo, 100); // the click comes first
addEventListener('pointerdown', pressed);
for (const event of ['pointerup', 'pointercancel']) addEventListener(event, released);
const isSpaceOn = ({ key, repeat, target }) => key === ' ' && !repeat && target.localName === 'button';
addEventListener('keydown', (event) => { if (isSpaceOn(event)) pressed(); });
addEventListener('keyup', (event) => { if (isSpaceOn(event)) released(); });

/** Waits until nothing is being pressed. Meanwhile the next tap can have begun, and then for that one too. */
async function untilLetGo() {
  let one;
  do await (one = still); while (one !== still);
}

/** Sends one request and returns its answer, with its status. Status 0 means that nothing came back within these seconds. */
export async function post(path, body = {}, seconds = 15) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), seconds * 1000);
  unanswered++;
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ who, ...body }),
      keepalive: true, // arrives even if the page is closed now
      signal: stop.signal,
    });
    const answer = await response.json().catch(() => null); // a page instead: from Cloudflare, or from the network somebody is in
    return answer || !response.ok ? { ...answer, status: response.status } : { status: 0 };
  } catch {
    return { status: 0 };
  } finally {
    clearTimeout(timer);
    await untilLetGo();
    unanswered--;
  }
}

// Telling the person

let onItsWay = 0; // how many days, ticks and notes are being sent
let recorded = false; // whether any were, since this page was opened
const typing = new Set(); // the notes that will be sent in a moment
export const failed = new Set(); // the buttons whose last tap didn't arrive

/** Sends something that is recorded. The bar at the top of the page says how that goes. */
export async function record(path, body, seconds) {
  onItsWay++;
  recorded = true;
  tellBar();
  const answer = await post(path, body, seconds);
  onItsWay--;
  tellBar();
  return answer;
}

/** Says at the top whether everything is saved, also what other pages have left on this device. */
export function tellBar() {
  const line = document.querySelector('.saved');
  if (!line) return;
  const busy = onItsWay + typing.size > 0;
  const drafts = unkept.size + draftPages().length > 0;
  line.textContent = busy ? 'Saving…' : drafts ? 'Not saved yet' : failed.size ? 'Not saved' : 'All saved';
  line.dataset.is = busy ? 'busy' : drafts || failed.size ? 'not' : recorded ? 'new' : 'old'; // "old": it has been since the page was opened
  line.hidden = false;
}

/** The line that says what became of something: the first one after it on the page. */
export const lineAfter = (element) => [...document.querySelectorAll('[role=status]')]
  .find((line) => element.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING);

/** Says why something that was tapped didn't work, where it can be seen. */
export function say(line, words) {
  line.replaceChildren(...words);
  line.scrollIntoView({ block: 'nearest' });
}

export const link = (href, text) => Object.assign(document.createElement('a'), { href, textContent: text });

const loggedOut = () => ['You’re logged out. ', link(`/login?to=${encodeURIComponent(location.pathname)}`, 'Log in'), ' to save this.'];

export function notSaved(status) {
  if (status === 401) return loggedOut();
  return [status === 0 ? 'Not saved. Check your connection, then tap again.'
    : 'Not saved. Something went wrong on the site. Try again in a few minutes.'];
}

// What to do when the page is closed, left or put in the background. One listener
// does all of it: once a listener has run, the browser tells the code above that
// requests on their way have failed, and by then it's too late to send the last tap.
const leaving = [];
const whenLeft = (run) => leaving.push(run);
const leave = () => { for (const run of leaving) run(); };
addEventListener('pagehide', leave);
document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });

// Buttons that are on or off

/** Shows the day of this page as coloured in or not, wherever it is: in the flower, the week, the thirty days and the count. */
function paint(on) {
  for (const place of document.querySelectorAll('.here')) {
    place.classList.toggle('on', on);
    const label = place.getAttribute('aria-label')?.replace(/, coloured in$/, '');
    if (label) place.setAttribute('aria-label', on ? `${label}, coloured in` : label);
  }
  const count = document.querySelector('[data-count]');
  const days = Number(count.dataset.count) + (on ? 1 : -1);
  count.dataset.count = days;
  count.textContent = days;
  count.nextElementSibling.textContent = days === 1 ? 'day' : 'days';
  const row = document.querySelector('.run');
  const long = Number(on ? row.dataset.with : row.dataset.without);
  row.textContent = long > 1 ? `${long} days in a row` : '';
}

/** The button changes at once, and goes back if the site doesn't save it. One request at a time. */
function toggle(button, attribute, send) {
  const line = lineAfter(button);
  const isOn = () => button.getAttribute(attribute) === 'true';
  let saved = isOn();
  let sent = null; // what is on its way

  const turn = (on) => {
    if (isOn() === on) return;
    button.setAttribute(attribute, String(on));
    if (button.dataset.mark === 'done') paint(on);
  };

  button.addEventListener('click', async () => {
    turn(!isOn());
    line.replaceChildren();
    if (sent !== null) return; // the loop below sees the change when the answer comes
    while (isOn() !== saved) {
      sent = isOn();
      const { status } = await send(sent);
      if (status === 200) {
        saved = sent;
        failed.delete(button);
      } else {
        turn(saved);
        say(line, notSaved(status));
        failed.add(button);
      }
    }
    sent = null;
    tellBar();
  });
  whenLeft(() => { if (sent !== null && sent !== isOn()) send(isOn()); });
}

for (const button of document.querySelectorAll('[data-mark]')) {
  const { mark, day } = button.dataset;
  toggle(button, 'aria-pressed', (on) => record('/api/mark', { day: Number(day), what: mark, on }));
}
for (const button of document.querySelectorAll('[data-act=flower]')) {
  toggle(button, 'aria-checked', (on) => record('/api/flower', { on }));
}
for (const what of ['share', 'together', 'cycle']) {
  for (const button of document.querySelectorAll(`[data-act=${what}]`)) {
    toggle(button, 'aria-checked', (on) => record('/api/plan', { [what]: on }));
  }
}

// Notes
//
// A draft is { text, rev, sent }: the text, the saved version it was typed on, and a
// fingerprint of the text it grew from and of every one that has gone out since. An answer
// can get lost, and the page can be open twice. So what the site has may be a newer version
// than rev, and still one of those texts and nobody else's.

const unkept = new Map(); // drafts that the phone has no room for; they last as long as this page is open
const draftOf = (page) => unkept.get(page) ?? JSON.parse(localStorage.getItem(DRAFTS + page));
const keepDraft = (page, draft) => {
  if (store(DRAFTS + page, JSON.stringify(draft))) unkept.delete(page);
  else unkept.set(page, draft);
};
const dropDraft = (page) => {
  unkept.delete(page);
  localStorage.removeItem(DRAFTS + page);
  tellBar();
};
const draftPages = () => Object.keys(localStorage)
  .filter((key) => key.startsWith(DRAFTS)).map((key) => key.slice(DRAFTS.length));
/** Drops what is still kept here of notes that are deleted on the site. */
export function forgetDrafts(isGone) {
  for (const page of draftPages()) if (isGone(page)) dropDraft(page);
}

/** A few digits instead of the text, so that hours of typing without signal fit on the phone. */
function fingerprint(text) {
  let a = 1;
  let b = 2;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
  }
  return [text.length, a, b].join(' ');
}

/** Sends a draft until the site has all of it, also what is typed meanwhile. Returns the last answer. */
async function sendDraft(page) {
  let answer = {};
  for (let draft = draftOf(page); draft; draft = draftOf(page)) {
    const { text, rev } = draft;
    draft.sent = [...new Set([...draft.sent, fingerprint(text)])];
    keepDraft(page, draft);
    answer = await record('/api/note', { page, text, rev });
    const mine = answer.status === 409 && !answer.locked && (answer.text === '' || draft.sent.includes(fingerprint(answer.text)));
    if (answer.status !== 200 && !mine) return answer;

    const there = mine ? answer.text : text;
    const latest = draftOf(page);
    if (latest?.text === there) {
      store(SAVED, JSON.stringify({ page, at: Date.now() }));
      dropDraft(page);
    } else if (latest) keepDraft(page, { ...latest, rev: answer.rev });
  }
  return { ...answer, status: 200 };
}

/** Sends what other pages couldn't, and returns the pages that still have a draft. */
async function sendOtherDrafts() {
  for (const page of draftPages()) {
    if (document.querySelector(`[data-note="${page}"]`)) continue;
    const { status } = await sendDraft(page);
    if (status === 0) break; // the others wouldn't arrive either
  }
  return draftPages();
}

/** The book's table to fill in, as one text: lines of cells, with tabs between them. */
function tableText(table) {
  const lines = [...table.tBodies[0].rows].map((row) => [...row.querySelectorAll('textarea')]);
  const all = lines.flat();
  // A line break has no place in a table: the Enter key goes to the next box.
  table.addEventListener('beforeinput', (event) => {
    if (event.inputType !== 'insertLineBreak') return;
    event.preventDefault();
    const next = all[all.indexOf(event.target) + 1];
    if (next) next.focus();
    else event.target.blur();
  });
  return {
    read: (what = 'value') => lines.map((cells) => cells.map((cell) => cell[what].replace(/\s+/g, ' ')).join('\t')).join('\n').trimEnd(),
    write(text) {
      const texts = text.split('\n').map((line) => line.split('\t'));
      lines.forEach((cells, l) => cells.forEach((cell, c) => { cell.value = texts[l]?.[c] ?? ''; }));
    },
    show: (text) => text.split('\n').map((line) => line.split('\t').filter(Boolean).join(', ')).filter(Boolean).join('\n'),
    boxes: all,
  };
}

const boxText = (box) => ({
  read: (what = 'value') => box[what],
  write(text) { box.value = text; },
  show: (text) => text,
  boxes: [box],
});

/** Makes boxes as high as what is in them. New browsers do that by themselves, with field-sizing. */
function grow(boxes) {
  for (const box of boxes) {
    if (box.scrollHeight > box.clientHeight) box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`;
  }
}

/** Saves a text box or a table by itself: a moment after the last key, and when it is left. */
function editor(field) {
  const page = field.dataset.note;
  const line = lineAfter(field);
  const { read, write, show, boxes } = field.matches('table') ? tableText(field) : boxText(field);
  let rev = Number(field.dataset.rev);
  let timer;
  let saving = false;
  let isSaved = false; // and the line says so, perhaps in words that the browser has translated
  let choice = null;
  let shown = read('defaultValue'); // as the page came

  /** There is another text in the boxes now. */
  function changed() {
    shown = read();
    grow(boxes);
    if (isSaved) line.replaceChildren();
    isSaved = false;
  }
  const put = (text) => {
    write(text);
    changed();
  };

  async function save() {
    clearTimeout(timer);
    typing.delete(page);
    tellBar();
    if (saving || choice || !draftOf(page)) return;
    saving = true;
    const answer = await sendDraft(page);
    saving = false;
    isSaved = answer.status === 200;
    if (isSaved) {
      rev = answer.rev;
      const full = field.maxLength > 0 && field.value.length >= field.maxLength;
      line.textContent = full ? 'Saved. This is as long as a note can be.' : 'Saved';
    } else if (answer.status === 409 && !answer.locked) {
      choose(answer);
    } else {
      const isKept = !unkept.has(page);
      line.replaceChildren(...(answer.status === 401
        ? [...loggedOut(), isKept ? ' It’s kept on this device.' : ' Copy what you typed first, as this device has no room to keep it.']
        : [isKept ? 'Not saved yet. It’s kept on this device until the site can be reached.'
          : 'Not saved yet. This device has no room to keep it, so leave this page open until the site can be reached.']));
      timer = setTimeout(save, 10_000);
    }
  }

  /** Shows the copy that was saved somewhere else. Nothing is saved until the person picks one. */
  function choose(other) {
    const button = (text, look, act) => {
      const made = Object.assign(document.createElement('button'), { type: 'button', className: look, textContent: text });
      made.addEventListener('click', () => {
        choice.remove();
        choice = null;
        line.replaceChildren();
        boxes[0].focus();
        act();
      });
      return made;
    };
    const buttons = Object.assign(document.createElement('div'), { className: 'buttons' });
    buttons.append(
      button('Keep what I typed', 'button', () => {
        keepDraft(page, { sent: [], ...draftOf(page), text: shown, rev: other.rev });
        save();
      }),
      button('Use the other copy', 'button quiet', () => {
        dropDraft(page);
        rev = other.rev;
        put(other.text);
      }));
    choice = Object.assign(document.createElement('div'), { className: 'choice' });
    choice.append(Object.assign(document.createElement('blockquote'), { textContent: show(other.text) }), buttons);
    line.textContent = 'This note was changed somewhere else too. That copy says:';
    line.closest('p').after(choice);
  }

  const typed = () => {
    const before = shown;
    changed();
    keepDraft(page, { rev, sent: [fingerprint(before)], ...draftOf(page), text: shown });
    typing.add(page);
    tellBar();
    clearTimeout(timer);
    timer = setTimeout(save, 1500);
  };
  field.addEventListener('input', typed);
  field.addEventListener('change', save);

  /** Shows what is on the phone and not here: from last time, or typed in another tab with the same page. */
  const catchUp = () => {
    const draft = draftOf(page);
    if (draft && draft.text !== shown) put(draft.text);
  };
  addEventListener('storage', ({ key, oldValue, newValue }) => {
    if (key !== DRAFTS + page) return;
    catchUp();
    if (newValue !== null || draftOf(page)) return;
    // It was saved or given up there. This page may have missed the last of it, or say something that isn't true any more.
    if (choice || JSON.parse(oldValue)?.text !== shown || (line.textContent && !isSaved)) refresh();
  });

  // Going away and coming back both count.
  for (const event of ['online', 'pagehide']) addEventListener(event, save);
  document.addEventListener('visibilitychange', () => {
    catchUp();
    save();
  });
  const kept = draftOf(page);
  if (kept) put(kept.text);
  else if (read() !== shown) typed(); // before this script was there
  save();
  document.fonts.ready.then(() => grow(boxes));
}

for (const field of document.querySelectorAll('[data-note]')) editor(field);

// Buttons that do one thing

function action(name, act) {
  for (const button of document.querySelectorAll(`[data-act=${name}]`)) {
    const line = lineAfter(button);
    button.addEventListener('click', async () => {
      if (button.hasAttribute('aria-busy')) return;
      button.setAttribute('aria-busy', 'true');
      line.replaceChildren();
      say(line, await act(button) ?? []);
      button.removeAttribute('aria-busy');
    });
  }
}

const addressOf = (page) => (page.startsWith('day-') ? `/day/${page.slice(4)}` : `/book/${page}`);
let sure = false;

action('logout', async (button) => {
  const [unsaved] = await sendOtherDrafts();
  if (unsaved && !sure) {
    button.textContent = 'Log out and lose it';
    // The second half of a double tap mustn't answer a question that has only just appeared.
    setTimeout(() => { sure = true; }, 800);
    return ['You have a note that isn’t saved yet. ', link(addressOf(unsaved), 'Open it'), ', or log out and lose it.'];
  }
  await stopReminders();
  const { status } = await post('/api/logout');
  if (status !== 200) return ['You may still be logged in. Check your connection, then try again.'];
  for (const page of draftPages()) dropDraft(page);
  for (const key of [READER, SAVED]) localStorage.removeItem(key);
  location.replace('/');
});

action('logout-others', async () => {
  const { status } = await post('/api/logout-others');
  return status === 200 ? ['Logged out everywhere else.'] : notSaved(status);
});

/** Everything that is recorded, as one file. The site makes it in parts. */
action('copy', async (button) => {
  const [unsaved] = await sendOtherDrafts();
  const parts = await Promise.all(Array.from({ length: button.dataset.parts }, (_, part) => post('/api/copy', { part })));
  const failed = parts.find(({ status }) => status !== 200);
  if (failed) return notSaved(failed.status);

  const [{ name }] = parts;
  const file = new File(parts.map(({ html }) => html), name, { type: 'text/html' });
  const made = Object.assign(link(URL.createObjectURL(file), name), { download: name, className: 'word' });
  const missing = unsaved
    ? ['. You have a note that isn’t saved yet, so it’s missing from the file. ', link(addressOf(unsaved), 'Open it')] : [];
  // An app on an iPhone's Home Screen can't save files. It can hand them on, but only right after a tap.
  if (navigator.standalone && navigator.canShare?.({ files: [file] })) {
    made.addEventListener('click', (event) => {
      event.preventDefault();
      navigator.share({ files: [file] }).catch(() => {});
    });
    return ['Your file is ready. Tap its name to choose where it goes: ', made, ...missing];
  }
  made.click();
  return ['Your file is ready. If it wasn’t saved by itself, tap its name: ', made, ...missing];
});

// Coming back to a page

if (who) store(READER, who);
const reader = who && localStorage.getItem(READER); // null if there was no room for it

/** False, and the page goes, if its reader has logged out or someone else has logged in. */
function stillMine() {
  if (!who || localStorage.getItem(READER) === reader) return true;
  document.body.hidden = true;
  location.reload();
  return false;
}

/** Loads the page again for a new day and what was saved elsewhere, unless someone is busy on it. */
export async function refresh() {
  // A password is never loaded away, and neither is anything that somebody has begun to type.
  const busy = () => unanswered > 0 || document.querySelector('[data-form], [data-busy]')
    || [...document.querySelectorAll('[data-daily] [name]')].some((field) => 'defaultValue' in field && field.value !== field.defaultValue)
    || [...document.querySelectorAll('[data-note]')].some((field) => draftOf(field.dataset.note));
  // Asked for first, because reloading without a connection would leave an error page.
  if (!busy() && (await fetch(location.href).catch(() => null))?.ok && !busy()) location.reload();
}

let leftAt = Date.now();
whenLeft(() => { leftAt = Date.now(); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && stillMine() && Date.now() - leftAt > LONG_AWAY) refresh();
});
addEventListener('pageshow', (event) => { if (event.persisted && stillMine()) refresh(); });
addEventListener('storage', stillMine);
addEventListener('storage', tellBar);

/** Loads this page again if a note on it was saved while it was on its way: right before its link was tapped, or in another tab. */
function catchUpWithSaved() {
  const { page, at } = JSON.parse(localStorage.getItem(SAVED)) ?? {};
  const isHere = location.pathname.startsWith('/notes') || document.querySelector(`[data-note="${page}"]`);
  if (!isHere || !(at > performance.timeOrigin)) return;
  localStorage.removeItem(SAVED); // once is enough, also where the clock has been put back since
  refresh();
}

if (who) {
  tellBar();
  catchUpWithSaved();
  const before = draftPages().length;
  sendOtherDrafts().then((left) => { if (left.length < before && location.pathname.startsWith('/notes')) location.reload(); });
}

// Reminders

/** Removes what shows reminders in this browser, but for the script at the address `but`. */
async function stopReminders(but) {
  if (!but) window.HolyGlowUp?.stopReminders(); // the Android app
  const workers = await navigator.serviceWorker?.getRegistrations().catch(() => []) ?? []; // a browser that keeps nothing for this site has none
  for (const worker of workers) {
    const { scriptURL } = worker.active ?? worker.waiting ?? worker.installing ?? {};
    if (but && scriptURL && new URL(scriptURL).pathname === but) continue;
    await worker.pushManager?.getSubscription().then((subscription) => subscription?.unsubscribe()).catch(() => {});
    await worker.unregister();
  }
}

// Inside the Android app: what it goes by may have changed on this page or on another device.

/** Whether the page is open in the Android app, which reminds by itself. See apps/android. */
export const app = window.HolyGlowUp;
if (app) for (const part of document.querySelectorAll('[data-browser]')) part.hidden = true; // what only browsers need

/** What the Android app needs to remind somebody, or null. */
export async function planForApp() {
  const { status, ...plan } = await post('/api/reminders/plan');
  return status === 200 ? JSON.stringify(plan) : null;
}
export async function tellApp() {
  const plan = app && who && app.reminders(who) !== 'off' && await planForApp();
  if (plan) app.plan(plan);
}
tellApp();

// The app that was at this address before left one of its own. public/reminders.js is this site's.
stopReminders('/reminders.js');
