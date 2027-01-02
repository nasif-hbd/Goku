// Choosing, typing and changing a password. The password itself never leaves the
// browser. The site gets a key worked out from it, slowly on purpose, so that
// guessing passwords is slow too.

import { forgetDrafts, post } from './record.js';

const ROUNDS = 600_000;

const bytesOf = (text) => new TextEncoder().encode(text);
const base64 = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const newSalt = () => base64(crypto.getRandomValues(new Uint8Array(16)));

async function keyFrom(password, salt) {
  // Keyboards can put the same letter together in different ways, and what is copied out of a message may bring along a space.
  const typed = await crypto.subtle.importKey('raw', bytesOf(password.normalize('NFKC').trim()), 'PBKDF2', false, ['deriveBits']);
  const how = { name: 'PBKDF2', hash: 'SHA-256', salt: bytesOf(salt), iterations: ROUNDS };
  return base64(new Uint8Array(await crypto.subtle.deriveBits(how, typed, 256)));
}

/**
 * True for what gets guessed first: one word or number, also with digits around it, and keys in a row.
 * The site never sees a password, so nothing but this page can tell.
 */
function isEasy(password) {
  const words = password.match(/\p{Lu}*[\p{Ll}\p{Lo}\p{M}]+|\p{Lu}+/gu) ?? [];
  const letters = words.join('');
  return (words.length < 2 && letters.length < 15) || /^(?:qwe|qaz[wx]|asd|zxc|abcd|(.)\1{3})/iu.test(letters);
}

const EASY = 'That’s easy to guess. Use a few words in a row, with spaces between them.';

/** False if the browser keeps no cookies for this site. It may say that it does, so this tries it out. */
async function staysLoggedIn(page) {
  document.cookie = 'hh180-test=1; Max-Age=5; Path=/; Secure; SameSite=Lax';
  if (document.cookie.includes('hh180-test')) return true;
  const answer = await fetch(page, { redirect: 'manual' }).catch(() => null);
  return !answer || answer.ok;
}

function whyNot({ status, minutes }) {
  if (status === 429) return `Too many tries. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
  if (status === 0) return 'The site can’t be reached. Check your connection, then try again.';
  return 'Something went wrong on the site. Try again in a few minutes.';
}

/** Shows the part of the set-up page that fits: checking, none, gone, failed or ready. */
function show(when) {
  for (const part of document.querySelectorAll('[data-when]')) part.hidden = part.dataset.when !== when;
}

const token = location.hash.slice(1);

const NO_COOKIES = 'Your password is right, but this browser keeps no cookies for this site. Allow them, then log in again.';

/** Logs in to the book that is chosen in a form. Returns the answer, and `who` it is about. */
async function enter({ who, password }) {
  const pick = [...who].find((radio) => radio.checked);
  const attempt = async () => post('/api/login', { who: pick.value, key: await keyFrom(password.value, pick.dataset.salt) });
  let answer = await attempt();
  if (answer.status === 401 && answer.salt !== pick.dataset.salt) {
    // The password was changed after this page was opened.
    pick.dataset.salt = answer.salt;
    answer = await attempt();
  }
  return { ...answer, who: pick.value };
}

/** Starts over, with the password typed once more, and opens today's page. `isGone` says which notes go: a draft of one that is still on this device goes too. */
async function startOver({ elements, dataset }, wanted, isGone) {
  const attempt = async () => post('/api/reset', { ...wanted, who: document.body.dataset.who, key: await keyFrom(elements.password.value, dataset.salt) });
  let answer = await attempt();
  if (answer.status === 403 && answer.salt !== dataset.salt) {
    dataset.salt = answer.salt; // the password was changed after this page was opened
    answer = await attempt();
  }
  if (answer.status === 200) {
    forgetDrafts(isGone);
    return location.assign('/today');
  }
  if (answer.status === 403) return 'That isn’t your password. Nothing has been deleted.';
  if (answer.status === 400) return 'Day 1 can be up to 179 days ago, or up to 90 days ahead.';
  if (answer.status === 409) return 'That has changed meanwhile. Load this page again.';
  if (answer.status === 401) return location.reload();
  if (answer.status === 0) return 'No answer came back, so it may be done already. Check your connection, then open today’s page.';
  return whyNot(answer);
}

/** What each form does. Returns what to say, or nothing when it goes to another page. */
const FORMS = {
  async login({ elements, dataset }) {
    const answer = await enter(elements);
    if (answer.status === 401) return `That isn’t the password for ${answer.who}180.`;
    if (answer.status !== 200) return whyNot(answer);
    return await staysLoggedIn(dataset.to) ? location.replace(answer.given ? `/password?to=${dataset.to}` : dataset.to) : NO_COOKIES;
  },

  /** Logs in with the password somebody was given, and then sets their own. */
  async signup(form) {
    const { elements, dataset } = form;
    if (isEasy(elements.new.value)) return EASY;
    if (elements.new.value.trim() === elements.password.value.trim()) return 'That’s the one you were given. Choose another.';
    if (dataset.who !== elements.who.value) { // they aren't in yet, or have chosen the other book since
      const answer = await enter(elements);
      if (answer.status === 401) return `That isn’t the password that came with ${answer.who}180.`;
      if (answer.status !== 200) return whyNot(answer);
      if (!answer.given) return location.replace('/settings#your-password'); // somebody made this account a moment ago
      if (!await staysLoggedIn(dataset.to)) return NO_COOKIES;
      dataset.who = answer.who;
    }
    return FORMS.own(form);
  },

  async own({ elements, dataset }) {
    if (isEasy(elements.new.value)) return EASY;
    const salt = dataset.newSalt ??= newSalt(); // see below
    const answer = await post('/api/password', { salt, newKey: await keyFrom(elements.new.value, salt) });
    if (answer.status === 200) return location.replace(dataset.to);
    // It has been too long since the login, so the settings ask for the password from before.
    if (answer.status === 403) return location.replace('/settings#your-password');
    if (answer.status === 401) return location.reload();
    return whyNot(answer);
  },

  'reset-day'(form) {
    const day = Number(form.elements.day.value);
    return startOver(form, { day }, (page) => page.startsWith('day-') && Number(page.slice(4)) >= day);
  },

  'reset-all'(form) {
    const { start, rest } = form.elements;
    return startOver(form, { start: start.value, rest: rest.checked }, (page) => rest.checked || page.startsWith('day-'));
  },

  async start({ elements }) {
    if (isEasy(elements.new.value)) return EASY;
    const salt = newSalt();
    const answer = await post('/api/start', { token, salt, key: await keyFrom(elements.new.value, salt) });
    if (answer.status === 200) return location.replace('/cover');
    if (answer.status === 410) return show('gone');
    return whyNot(answer);
  },

  async password(form) {
    const { elements, dataset } = form;
    if (isEasy(elements.new.value)) return EASY;
    // Kept until it has worked. If an answer gets lost, the next try is the same request again,
    // and the site can tell that this change is made already.
    const salt = dataset.newSalt ??= newSalt();
    const newKey = keyFrom(elements.new.value, salt);
    const attempt = async () => {
      const key = keyFrom(elements.password.value, dataset.salt);
      return post('/api/password', { key: await key, salt, newKey: await newKey });
    };
    let answer = await attempt();
    if (answer.status === 403 && answer.salt !== dataset.salt) {
      // The password was changed after this page was opened.
      dataset.salt = answer.salt;
      answer = await attempt();
    }
    if (answer.status === 403) return 'Your current password isn’t right.';
    if (answer.status === 401) return location.reload();
    if (answer.status === 0) return 'No answer came back, so your password may have changed already. Check your connection, then tap the button again.';
    if (answer.status !== 200) return whyNot(answer);
    dataset.salt = salt;
    delete dataset.newSalt;
    form.reset();
    form.querySelector('[data-given]')?.remove();
    return 'Password changed. Anywhere else you were logged in, you’ll have to log in again.';
  },
};

for (const form of document.querySelectorAll('[data-form]')) {
  const line = form.querySelector('.status');
  const reveal = form.querySelector('[data-act=reveal]');
  const passwords = [...form.querySelectorAll('[type=password]')];
  const look = () => { for (const input of passwords) input.type = reveal.checked ? 'text' : 'password'; };
  look();
  reveal.addEventListener('change', look);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (form.getAttribute('aria-busy') === 'true') return;
    form.setAttribute('aria-busy', 'true');
    line.textContent = '';
    reveal.checked = false; // so that the browser offers to remember a password, not a plain text
    look();
    line.textContent = await FORMS[form.dataset.form](form) ?? '';
    form.removeAttribute('aria-busy');
    const wrong = line.textContent === EASY ? passwords.at(-1) : passwords[0];
    if (wrong.value) wrong.focus();
  });
}

// Password managers tell the two accounts apart by the hidden name.
for (const form of document.querySelectorAll('[data-form=login], [data-form=signup]')) {
  const { username, who } = form.elements;
  for (const radio of who) {
    radio.addEventListener('change', () => { username.value = `${radio.value}180`; });
    username.addEventListener('change', () => { if (username.value === `${radio.value}180` && !radio.disabled) radio.checked = true; });
  }
}

/** Finds out whose set-up link this is, and if it still works. */
async function readLink(form) {
  if (!/^[\w-]{43}$/.test(token)) return show('none');
  const { status, who } = await post('/api/start/look', { token });
  form.querySelector('[data-name]').textContent = `${who}180`;
  form.elements.username.value = `${who}180`;
  show(status === 200 ? 'ready' : status === 410 ? 'gone' : 'failed');
}

for (const form of document.querySelectorAll('[data-form=start]')) {
  readLink(form);
  addEventListener('hashchange', () => location.reload()); // another link, opened in the same tab
}
