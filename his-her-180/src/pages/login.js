import { accountsOf } from '../accounts.js';
import { nameOf, wordmark } from '../document.js';
import { garden, plant } from '../flower.js';
import { firstPassword, forgotten, loginForm, ownForm, radioFor, signup, startForm, waysIn } from '../forms.js';
import { html } from '../html.js';
import { outside } from './layout.js';
import { meadow } from './meadow.js';

/** The pages with a way in: a meadow, and on it a card with what to type. */
const door = ({ title, look = 'door', body }) => outside({
  title,
  look,
  passwords: true,
  body: html`<div class="story">${meadow}
${garden}
<p class="title">Two people, two books, <em>180 days.</em></p>
<p>Each book opens only with its own password.</p></div>
<div class="way-in"><div class="card">${body}</div></div>`,
});

export const startPage = () => door({ title: 'Choose a password', body: html`<h1>Choose a password</h1>
${startForm}` });

export const passwordPage = ({ me }, to) => door({ title: 'Choose your own password', body: html`<h1>Choose your own password</h1>
${ownForm(me.who, to)}` });

/** The two books to choose from, each with its flower. `may` says which ones can be chosen. */
const books = (salts, may = () => true) => html`<fieldset><legend>Whose book?</legend>${['his', 'her'].map((who) =>
  html`<label class="pick ${who}">${radioFor(who, salts[who], undefined, may(who))}<span>${plant(who, true)}<i>${wordmark(who)}</i></span></label>`)}</fieldset>`;

export async function loginPage(context, to) {
  const { salts, missing } = await accountsOf(context);
  if (missing.length === 2) {
    return door({
      title: 'Choose your passwords',
      body: html`<h1>First, choose your passwords</h1>
${firstPassword(missing)}`,
    });
  }
  const ways = waysIn(context, '/login', to);
  return door({
    title: 'Log in',
    look: 'door log-in',
    body: html`${ways}<h1${ways && html` class="hide"`}>Log in</h1>
${loginForm(to, books(salts))}
${missing.map((who) => html`<section class="other"><h2>${nameOf(who)} has no password yet</h2>
${firstPassword([who])}</section>`)}
${forgotten}`,
  });
}

export async function signupPage(context, to) {
  const { salts, fresh } = await accountsOf(context);
  return door({
    title: 'Sign up',
    look: 'door log-in',
    body: html`${waysIn(context, '/signup', to)}<h1 class="hide">Sign up</h1>
${signup(fresh, to, books(salts, (who) => fresh.includes(who)))}`,
  });
}
