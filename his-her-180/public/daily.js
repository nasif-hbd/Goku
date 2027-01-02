// What a person keeps about their days besides the colour and the notes: water, how they feel, their rituals, their
// notebook, the companion and the reminders.
//
// After a tap the site answers with that part of the page as it is now, and this puts it in its place. Every glass, ritual
// and question has a name of its own. If an answer gets lost, the next tap uses the same one, so nothing counts twice.

import { app, failed, lineAfter, link, notSaved, planForApp, post, record, refresh, say, tellApp, tellBar } from './record.js';

/** Twenty letters and digits. */
const newName = () => [...crypto.getRandomValues(new Uint8Array(10))].map((byte) => byte.toString(36).padStart(2, '0')).join('');

const lost = {}; // names whose answer didn't come, by what they were for
const nameFor = (what) => lost[what]?.pop() ?? newName();
const remember = (what, name) => { (lost[what] ??= []).push(name); };

// Parts of a page

const waiting = new Map(); // how many taps on a part are still to be answered
const queues = new Map();
const known = new Map(); // each part as the site has it

/** Shows a part as the site sent it. The focus stays where it was, or goes to the first button if that is gone. */
function fill(part, inside) {
  const had = part.contains(document.activeElement) && { ...document.activeElement.dataset };
  known.set(part, inside);
  part.innerHTML = inside;
  if (!had) return;
  const buttons = [...part.querySelectorAll('button')];
  const same = buttons.find(({ dataset }) => Object.keys(had).every((name) => dataset[name] === had[name]));
  (same ?? buttons[0])?.focus({ preventScroll: true });
}

/** What is inside the part that an answer brings. */
function insideOf(html) {
  const made = document.createElement('template');
  made.innerHTML = html;
  return made.content.querySelector('[data-part]').innerHTML;
}

const TAKEN = 'One that you wrote down is on these days already.';

/** Sends one tap after the ones before it, and shows what came of all of them. Returns the status. */
async function send(part, path, body) {
  const line = lineAfter(part);
  if (!known.has(part)) known.set(part, part.innerHTML);
  waiting.set(part, (waiting.get(part) ?? 0) + 1);
  part.setAttribute('aria-busy', 'true');
  line.replaceChildren();
  const run = (queues.get(part) ?? Promise.resolve()).then(() => record(path, { day: 'day' in part.dataset ? Number(part.dataset.day) : undefined, large: 'large' in part.dataset, ...body }));
  queues.set(part, run);
  const { status, html } = await run;
  const left = waiting.get(part) - 1;
  waiting.set(part, left);
  if (html) known.set(part, insideOf(html));
  if (left === 0) {
    part.removeAttribute('aria-busy');
    fill(part, known.get(part));
  }
  if (status === 200) failed.delete(part);
  else {
    failed.add(part);
    say(line, status === 409 && path === '/api/water' ? ['That’s as many as one day has room for.']
      : status === 409 && path === '/api/cycle' ? [TAKEN]
      : status === 404 ? ['That isn’t there any more. Load this page again.'] : notSaved(status));
  }
  tellBar();
  return status;
}

/** Turns a button on or off at once. What the site answers comes on top of that. */
const press = (button, on) => {
  for (const other of button.parentElement.querySelectorAll(':scope > [aria-pressed]')) if (other !== button && !['ritual', 'cycle-signs', 'cycle-start', 'cycle-end'].includes(button.dataset.do)) other.setAttribute('aria-pressed', 'false');
  button.setAttribute('aria-pressed', String(on));
  return on;
};
const isOn = (button) => button.getAttribute('aria-pressed') === 'true';

const button = (text, act) => {
  const made = Object.assign(document.createElement('button'), { type: 'button', className: 'inline', textContent: text });
  made.addEventListener('click', act);
  return made;
};

let sure = null; // the button that asks once more

const TAPS = {
  async drink(tapped, part) {
    const id = nameFor('glass');
    if (await send(part, '/api/water', { id, on: true }) === 0) remember('glass', id);
  },
  undrink: ({ dataset: { id } }, part) => send(part, '/api/water', { id, on: false }),
  mood: (tapped, part) => send(part, '/api/mood', { mood: press(tapped, !isOn(tapped)) ? tapped.dataset.mood : null }),
  ritual: (tapped, part) => send(part, '/api/ritual', { id: tapped.dataset.id, on: press(tapped, !isOn(tapped)) }),
  answer: (tapped, part) => send(part, '/api/answer',
    { question: tapped.dataset.question, answer: press(tapped, !isOn(tapped)) ? Number(tapped.dataset.answer) : null }),
  'cycle-start': (tapped, part) => send(part, '/api/cycle', { start: press(tapped, !isOn(tapped)) }),
  'cycle-end': (tapped, part) => send(part, '/api/cycle', { end: press(tapped, !isOn(tapped)) }),
  'cycle-flow': (tapped, part) => send(part, '/api/cycle', { flow: press(tapped, !isOn(tapped)) ? tapped.dataset.value : null }),
  'cycle-pain': (tapped, part) => send(part, '/api/cycle', { pain: press(tapped, !isOn(tapped)) ? tapped.dataset.value : null }),
  'cycle-signs': (tapped, part) => send(part, '/api/cycle', { sign: tapped.dataset.value, on: press(tapped, !isOn(tapped)) }),
  async 'cycle-away'({ dataset: { start, from, to, said } }, part) {
    if (await send(part, '/api/cycle', { remove: Number(start) }) !== 200) return;
    say(lineAfter(part), [`“${said}” is gone. `, button('Undo', () => send(part, '/api/cycle', { from, to }))]);
  },
  async forget({ dataset: { id, title } }, part) {
    if (await send(part, '/api/rituals', { remove: id }) !== 200) return;
    say(lineAfter(part), [`“${title}” is gone from this day on. `, button('Undo', () => send(part, '/api/rituals', { back: id }))]);
  },
  offer: ({ dataset: { turn, action } }, part) => send(part, '/api/companion/do', { chat: part.dataset.chat, turn, action: Number(action) }),
  /** Throws a page or a conversation away, after asking once more. */
  async away(tapped) {
    if (sure !== tapped) {
      tapped.querySelector('span').textContent = 'Throw it away for good';
      setTimeout(() => { sure = tapped; }, 600); // the second half of a double tap isn't an answer
      return;
    }
    const { id, chat } = tapped.dataset;
    const { status } = await (chat ? record('/api/companion/remove', { chat }) : record('/api/page/remove', { id }));
    if (status !== 200) say(lineAfter(tapped), notSaved(status));
    else leaveFor(chat ? '/companion' : '/notebook');
  },
  timer: (tapped) => (stopTimer ? stopTimer() : startTimer(tapped)),
  remind: (tapped) => remind(tapped),
  start: (tapped) => course({ start: 'today' }, lineAfter(tapped)),
  'go-on': (tapped) => course({ on: true }, lineAfter(tapped)),
};

document.addEventListener('click', ({ target }) => {
  const tapped = target.closest?.('[data-do]');
  if (tapped) TAPS[tapped.dataset.do](tapped, tapped.closest('[data-part]'));
});

// Forms

const partOf = (name) => document.querySelector(`[data-part=${name}]`);
const minutesOf = ({ value }) => value.split(':').reduce((sum, some) => sum * 60 + Number(some), 0);

const NO_ANSWER = {
  key: 'Google doesn’t accept the key of this site. Whoever put it online can look at it.',
  model: 'Google doesn’t have the companion’s model any more. Whoever put the site online can look at it.',
  busy: 'It has been asked too often for now. Try again in a while.',
  words: 'It has no answer to that. Try other words.',
  place: 'Google doesn’t answer in the part of the world where Cloudflare asked it this time. Try again later. Whoever put the site online can also set Placement to Smart, in the settings of its Cloudflare project.',
  later: 'Google’s Gemini didn’t answer. Try again in a few minutes.',
};

/** Starts somebody's days, pauses them or goes on, and opens today's page. Otherwise it returns what to say, and shows it on `line`. */
async function course(wanted, line) {
  line?.replaceChildren();
  const { status, day } = await record('/api/course', wanted);
  if (status === 200) return leaveFor('/today');
  const said = status === 409 ? [`You’ve recorded something for Day ${day} already, so Day 1 has to be early enough for that.`]
    : status === 400 && 'start' in wanted ? ['Day 1 can be up to 179 days ago, or up to 90 days ahead.']
      : status === 403 ? ['That has changed meanwhile. Load this page again.'] : notSaved(status);
  if (line) say(line, said);
  return said;
}

/** What each form does. Returns what to say. */
const FORMS = {
  async drink(form) {
    const ml = form.elements.ml.valueAsNumber;
    const id = nameFor(`${ml} ml`);
    const status = await send(partOf('water'), '/api/water', { id, on: true, ml });
    if (status === 0) remember(`${ml} ml`, id);
    if (status !== 200) return []; // it says why above
    form.reset();
    return ['Added'];
  },
  async ritual(form) {
    const { title, time } = form.elements;
    const id = nameFor(title.value);
    const { status, html } = await record('/api/rituals', { day: Number(partOf('rituals').dataset.day), add: { id, title: title.value, time: time.value } });
    if (status === 0) remember(title.value, id);
    if (status === 409) return ['That’s as many as a day has room for. Take one away first.'];
    if (status !== 200) return notSaved(status);
    fill(partOf('rituals'), insideOf(html));
    form.reset();
    title.focus();
    return ['Added'];
  },
  async times(form) {
    const { first, last, times } = form.elements;
    const { status, html } = await record('/api/plan', { first: minutesOf(first), last: minutesOf(last), times: times.valueAsNumber });
    if (status !== 200) return notSaved(status);
    fill(partOf('times'), insideOf(html));
    settle(form);
    tellApp();
    return ['Saved'];
  },
  async amounts(form) {
    const { glass, goal } = form.elements;
    const { status, html } = await record('/api/plan', { glass: glass.valueAsNumber, goal: goal.valueAsNumber });
    if (status !== 200) return notSaved(status);
    if (html) fill(partOf('water'), insideOf(html));
    settle(form);
    return ['Saved'];
  },
  async cycle(form) {
    const { from, to } = form.elements;
    const { status, html } = await record('/api/cycle', { from: from.value, to: to.value || undefined, large: true });
    if (status === 409) return [TAKEN];
    if (status === 400) return ['The end comes after the start, and a period is two weeks long at most.'];
    if (status !== 200) return notSaved(status);
    fill(partOf('cycle'), insideOf(html));
    form.reset();
    return ['Written down'];
  },
  async lengths(form) {
    const { usual, long } = form.elements;
    const { status, html } = await record('/api/cycle', { usual: usual.valueAsNumber, long: long.valueAsNumber, large: true });
    if (status !== 200) return notSaved(status);
    fill(partOf('cycle'), insideOf(html));
    settle(form);
    return ['Saved'];
  },
  start: ({ elements }) => course({ start: elements.start.value }),
  pause: ({ elements }) => course({ pause: Number(elements.days.value) }),
  async page(form) {
    const { title, topic, link: to, text } = form.elements;
    const id = form.dataset.id ?? (form.dataset.name ??= newName());
    const rev = Number(form.dataset.rev);
    const answer = await record('/api/page', { id, rev, title: title.value, topic: topic.value, link: to.value.trim(), text: text.value });
    if (answer.status === 200) return leaveFor('/notebook');
    if (answer.status === 413) return ['There’s room for 200 pages. Throw one away first.'];
    if (answer.status === 400) return ['A page needs a title, and a link begins with https://'];
    if (answer.status !== 409 || answer.rev === rev) return notSaved(answer.status);
    form.dataset.rev = answer.rev;
    if (answer.rev === 0) return ['This page was thrown away somewhere else. Save again to keep it.'];
    const other = Object.assign(link(`/notebook/${id}`, 'Open that one'), { target: '_blank' });
    return ['This page was changed somewhere else too. ', other, ', or save again to replace it with yours.'];
  },
  async ask(form) {
    const { text } = form.elements;
    const chat = form.dataset.chat ?? (form.dataset.name ??= newName());
    const id = nameFor(text.value);
    form.querySelector('.status').textContent = 'Thinking…';
    const { status, html, why, code } = await record('/api/ask', { chat, id, text: text.value }, 60);
    if (status === 0) {
      remember(text.value, id);
      return ['No answer came. Check your connection, then ask again.'];
    }
    if (status === 413) return ['There’s no room for more. ', link('/companion', 'See all conversations')];
    if (why) return [`${NO_ANSWER[why]}${code > 299 ? ` (Google’s code: ${code})` : ''}`];
    if (status !== 200) return status === 401 ? notSaved(status) : [`Something went wrong on the site, so there’s no answer. Try again in a few minutes. (Code ${status})`];
    if (!form.dataset.chat) return leaveFor(`/companion/${chat}`);
    const part = partOf('chat');
    fill(part, insideOf(html));
    form.reset();
    const last = [...part.querySelectorAll('.written')].at(-1);
    last.focus({ preventScroll: true });
    last.closest('article').scrollIntoView({ block: 'start' });
    return [];
  },
};

/** What is in the fields now is saved, and counts as unchanged. */
function settle(form) {
  for (const field of form.elements) if ('defaultValue' in field) field.defaultValue = field.value;
}

let isLeaving = false;
function leaveFor(address) {
  isLeaving = true;
  location.assign(address);
  return [];
}

document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!form.dataset.daily) return;
  event.preventDefault();
  if (form.hasAttribute('aria-busy')) return;
  form.setAttribute('aria-busy', 'true');
  const line = form.querySelector('.status');
  line.replaceChildren();
  say(line, await FORMS[form.dataset.daily](form));
  form.removeAttribute('aria-busy');
});
document.addEventListener('input', ({ target }) => target.form?.dataset.daily && target.form.querySelector('.status').replaceChildren());

// A page of the notebook is only saved when somebody says so.
const written = document.querySelector('[data-daily=page]');
addEventListener('beforeunload', (event) => {
  if (written && !isLeaving && [...written.elements].some((field) => 'defaultValue' in field && field.value !== field.defaultValue)) event.preventDefault();
});

// The timer of the rituals. It runs in this page only, and nobody hears of it.

const NUDGE = 5 * 60_000;
let stopTimer = null;

function startTimer(tapped) {
  const [label, line] = [tapped.querySelector('span'), lineAfter(tapped)];
  const clock = tapped.parentElement.querySelector('[role=timer]');
  const began = Date.now();
  const sound = window.AudioContext && new AudioContext(); // only allowed after a tap
  let nudges = 0;
  let awake = null;
  navigator.wakeLock?.request('screen').then((lock) => { awake = lock; }, () => {}); // not on a phone that saves its battery

  /** A soft tone that comes and goes within a second and a half. */
  const nudge = () => {
    navigator.vibrate?.(200);
    if (!sound) return;
    const [tone, volume, now] = [sound.createOscillator(), sound.createGain(), sound.currentTime];
    tone.frequency.value = 528;
    volume.gain.setValueAtTime(0.0001, now);
    volume.gain.exponentialRampToValueAtTime(0.12, now + 0.15);
    volume.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
    tone.connect(volume).connect(sound.destination);
    tone.start(now);
    tone.stop(now + 1.5);
  };
  const show = () => {
    const seconds = Math.floor((Date.now() - began) / 1000);
    clock.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    if (Math.floor((Date.now() - began) / NUDGE) > nudges) {
      nudges = Math.floor((Date.now() - began) / NUDGE);
      nudge();
    }
  };
  const ticking = setInterval(show, 250);
  tapped.setAttribute('aria-pressed', 'true');
  tapped.dataset.busy = ''; // the page isn't loaded again meanwhile
  label.textContent = 'Stop the timer';
  line.replaceChildren();
  clock.hidden = false;
  show();

  stopTimer = () => {
    clearInterval(ticking);
    awake?.release();
    sound?.close();
    stopTimer = null;
    delete tapped.dataset.busy;
    tapped.setAttribute('aria-pressed', 'false');
    label.textContent = 'Start a timer';
    clock.hidden = true;
    const minutes = Math.round((Date.now() - began) / 60_000);
    line.textContent = minutes < 1 ? 'That was less than a minute.' : `That was ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
  };
}

// Reminders. public/reminders.js shows them, also while the site is closed. In the Android app, the app does.

const switchOf = document.querySelector('[data-do=remind]');
const bytesOf = (key) => Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (letter) => letter.charCodeAt(0));
const canRemind = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const registered = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;

/** Says what stands in the way on this device, if anything does. */
function explain(why) {
  for (const says of document.querySelectorAll('[data-when]')) says.hidden = says.dataset.when !== why;
}
function shown(on) {
  switchOf.setAttribute('aria-pressed', String(on));
  switchOf.classList.toggle('quiet', on);
  switchOf.querySelector('span').textContent = on ? 'Turn off for this device' : 'Turn on for this device';
}

/** Asks the Android app to remind. It asks the person first, and then says how that ended. */
async function turnOnInApp() {
  const plan = await planForApp();
  if (!plan) return notSaved(0);
  const answered = new Promise((done) => { addEventListener('app-reminders', ({ detail }) => done(detail), { once: true }); });
  app.remind(plan);
  return {
    on: ['Reminders are on. A first one shows you what they look like.'],
    off: ['Reminders are off, as the app wasn’t allowed to show any.'],
    settings: ['Allow notifications for Holy Glow Up in the settings that have opened, then come back.'],
  }[await answered];
}
/** Shows how things stand. That can also change in the device's settings, while this page is open. */
function lookInApp() {
  const stand = app.reminders(document.body.dataset.who);
  shown(stand === 'on');
  explain(stand === 'blocked' ? 'app' : null);
}

async function turnOn() {
  if (app) return turnOnInApp();
  if (await Notification.requestPermission() !== 'granted') {
    if (Notification.permission === 'denied') explain('blocked');
    return ['Reminders are off, as this browser wasn’t allowed to show any.'];
  }
  await navigator.serviceWorker.register('/reminders.js', { updateViaCache: 'none' });
  const { pushManager } = await navigator.serviceWorker.ready;
  await (await pushManager.getSubscription())?.unsubscribe(); // it may be for another key
  const subscription = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytesOf(switchOf.dataset.key) });
  const { endpoint, keys } = subscription.toJSON();
  const { status } = await post('/api/reminders', { endpoint, ...keys });
  if (status === 200) {
    shown(true);
    return ['Reminders are on. A first one is on its way to this device.'];
  }
  await subscription.unsubscribe();
  return status === 424 ? ['The reminder didn’t get through to this device. Try again in a few minutes.'] : notSaved(status);
}

async function turnOff() {
  if (app) {
    app.stopReminders();
    lookInApp();
    return ['Reminders are off on this device.'];
  }
  const subscription = await registered();
  if (subscription) {
    const { status } = await post('/api/reminders/off', { endpoint: subscription.endpoint });
    if (status !== 200) return notSaved(status);
    await subscription.unsubscribe();
  }
  shown(false);
  return ['Reminders are off on this device.'];
}

async function remind(tapped) {
  if (tapped.hasAttribute('aria-busy')) return;
  tapped.setAttribute('aria-busy', 'true');
  const line = lineAfter(tapped);
  line.replaceChildren();
  say(line, await (isOn(tapped) ? turnOff() : turnOn()).catch((error) => {
    console.error(error);
    return ['This browser couldn’t turn them on. Try again, or use another browser.'];
  }));
  tapped.removeAttribute('aria-busy');
}

if (switchOf && app) {
  switchOf.disabled = false; // it needs no key
  lookInApp();
  for (const event of ['app-reminders', 'visibilitychange']) addEventListener(event, lookInApp);
} else if (switchOf) {
  const isApple = 'standalone' in navigator && !navigator.standalone && navigator.maxTouchPoints > 0; // in Safari on an iPhone, not from its Home Screen
  if (!canRemind) {
    explain(isApple ? 'home' : 'never');
    switchOf.hidden = true;
  } else if (Notification.permission === 'denied') explain('blocked');
  else {
    registered().then(async (subscription) => {
      if (subscription) shown((await post('/api/reminders/look', { endpoint: subscription.endpoint })).on === true);
    }).catch(() => {});
  }
}
// "I drank a glass", tapped on a reminder while this page is open.
navigator.serviceWorker?.addEventListener('message', refresh);
addEventListener('app-drunk', refresh);
