import { accountsOf } from '../accounts.js';
import { nameOf, wordmark } from '../document.js';
import { firstPassword, forgotten, loginForm, ownForm, radioFor, signup, startForm, waysIn } from '../forms.js';
import { html } from '../html.js';
import { outside } from './layout.js';

/** The pages with a way in: a landscape, and on it a card with what to type. */
const door = (skin, { title, look = 'door', body }) => outside(skin, {
  title,
  look,
  passwords: true,
  body: html`<div class="story">${skin.scene}
${skin.drawing.garden}
<p class="title">Two people, two books, <em>180 days.</em></p>
<p>Each book opens only with its own password.</p></div>
<div class="way-in"><div class="card">${body}</div></div>`,
});

export const startPage = (skin) => door(skin, { title: 'Choose a password', body: html`<h1>Choose a password</h1>
${startForm}` });

export const passwordPage = ({ me, skin }, to) => door(skin, { title: 'Choose your own password', body: html`<h1>Choose your own password</h1>
${ownForm(me.who, to)}` });

/** The two books to choose from, each with its flower. `may` says which ones can be chosen. */
const books = ({ drawing }, salts, may = () => true) => html`<fieldset><legend>Whose book?</legend>${['his', 'her'].map((who) =>
  html`<label class="pick ${who}">${radioFor(who, salts[who], undefined, may(who))}<span>${drawing.plant(who, true)}<i>${wordmark(who)}</i></span></label>`)}</fieldset>`;

export async function loginPage(context, to) {
  const { salts, missing } = await accountsOf(context);
  if (missing.length === 2) {
    return door(context.skin, {
      title: 'Choose your passwords',
      body: html`<h1>First, choose your passwords</h1>
${firstPassword(missing)}`,
    });
  }
  const ways = waysIn(context, '/login', to);
  return door(context.skin, {
    title: 'Log in',
    look: 'door log-in',
    body: html`${ways}<h1${ways && html` class="hide"`}>Log in</h1>
${loginForm(to, books(context.skin, salts))}
${missing.map((who) => html`<section class="other"><h2>${nameOf(who)} has no password yet</h2>
${firstPassword([who])}</section>`)}
${forgotten}`,
  });
}

export async function signupPage(context, to) {
  const { salts, fresh } = await accountsOf(context);
  return door(context.skin, {
    title: 'Sign up',
    look: 'door log-in',
    body: html`${waysIn(context, '/signup', to)}<h1 class="hide">Sign up</h1>
${signup(fresh, to, books(context.skin, salts, (who) => fresh.includes(who)))}`,
  });
}
