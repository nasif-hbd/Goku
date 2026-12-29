// Choosing, typing and changing a password. The password itself never leaves the
// browser. The site gets a key worked out from it, slowly on purpose, so that
// guessing passwords is slow too.

import { post } from './record.js';

const ROUNDS = 600_000;

const bytesOf = (text) => new TextEncoder().encode(text);
const base64 = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const newSalt = () => base64(crypto.getRandomValues(new Uint8Array(16)));

async function keyFrom(password, salt) {
  // Keyboards can put the same letter together in different ways.
  const typed = await crypto.subtle.importKey('raw', bytesOf(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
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

/** What each form does. Returns what to say, or nothing when it goes to another page. */
const FORMS = {
  async login({ elements, dataset }) {
    const pick = [...elements.who].find((radio) => radio.checked);
    const attempt = async () => post('/api/login', { who: pick.value, key: await keyFrom(elements.password.value, pick.dataset.salt) });
    let answer = await attempt();
    if (answer.status === 401 && answer.salt !== pick.dataset.salt) {
      // The password was changed after this page was opened.
      pick.dataset.salt = answer.salt;
      answer = await attempt();
    }
    if (answer.status === 401) return 'That password isn’t right.';
    if (answer.status !== 200) return whyNot(answer);
    return await staysLoggedIn(dataset.to) ? location.replace(dataset.to)
      : 'Your password is right, but this browser keeps no cookies for this site. Allow them, then log in again.';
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
for (const form of document.querySelectorAll('[data-form=login]')) {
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

// The zip that the site was put online with has the two set-up links near its end. scripts/upload.mjs puts them there.

const LINKS = /\/start#([\w-]{43})(?![\w-])/g;

/** Shows the links in a file that still work, each with its own line. Returns what to say if there are none. */
async function findLinks(part, file) {
  let end;
  try {
    end = await file.slice(-70_000).text();
  } catch {
    return 'Your browser can’t read this file. Download the zip to this device, then choose it again.';
  }
  const tokens = [...end.matchAll(LINKS)].map(([, token]) => token).slice(0, 10);
  if (!tokens.length) return 'There are no set-up links in this file. Choose the zip you put online last, just as you got it.';
  const answers = await Promise.all(tokens.map(async (token) => ({ token, ...await post('/api/start/look', { token }) })));
  let found = 0;
  for (const { status, who, token } of answers) {
    const row = part.querySelector(`[data-link=${who}]`);
    if (status !== 200 || !row) continue;
    row.querySelector('a').href = `/start#${token}`;
    if (row.hidden) found += 1;
    row.hidden = false;
  }
  const other = answers.find(({ status }) => status !== 200 && status !== 410);
  if (!found) return other ? whyNot(other) : 'The links in this file don’t work any more. Choose the zip you put online last.';
  const box = part.querySelector('.found');
  box.querySelector('p').textContent = found > 1
    ? 'Here are both links. Copy the other person’s and send it to them. Then choose your own password.'
    : 'Here’s the link. Whoever opens it chooses the password, so send it only to the person who has this book.';
  part.querySelector('.ask').hidden = true;
  box.hidden = false;
  box.focus();
  return '';
}

for (const part of document.querySelectorAll('[data-zip]')) {
  const line = part.querySelector('.status');
  const input = part.querySelector('[type=file]');
  input.addEventListener('change', async () => {
    const [file] = input.files;
    if (!file) return;
    line.textContent = '';
    line.textContent = await findLinks(part, file);
    input.value = ''; // so that the same file can be chosen once more
  });
  for (const button of part.querySelectorAll('[data-act=copy-link]')) {
    const row = button.closest('li');
    button.addEventListener('click', async () => {
      const { href } = row.querySelector('a');
      try {
        await navigator.clipboard.writeText(href);
        button.querySelector('span').textContent = 'Copied';
        line.textContent = 'Copied. Send it only to them: whoever opens it chooses the password.';
      } catch {
        const box = row.querySelector('input');
        box.value = href;
        box.hidden = false;
        box.select();
        box.focus();
        line.textContent = 'This browser doesn’t let a page copy. Copy the link from the box above.';
      }
    });
  }
}
