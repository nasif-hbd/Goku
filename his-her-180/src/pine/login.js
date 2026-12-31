import { accountsOf } from '../accounts.js';
import { nameOf, wordmark } from '../document.js';
import { garden, plant } from '../flower.js';
import { firstPassword, forgotten, loginForm, ownForm, radioFor, signup, startForm, waysIn } from '../forms.js';
import { html } from '../html.js';
import { outside } from './layout.js';

const door = ({ title, says = title, body }) => outside({
  title,
  look: 'door',
  passwords: true,
  body: html`<div class="wrap stand"><h1>${says}</h1>
${body}</div>`,
});

const CHOOSE = html`Choose <em>a password.</em>`;
export const startPage = () => door({ title: 'Choose a password', says: CHOOSE, body: html`${startForm}
${garden}` });
export const passwordPage = ({ me }, to) => door({ title: 'Choose your own password', says: html`Choose <em>your own password.</em>`, body: html`${ownForm(me.who, to)}
${garden}` });

/** The two books to choose from, each with its flower. `may` says which ones can be chosen. */
const books = (salts, may = () => true) => html`<fieldset><legend>Whose book?</legend>${['his', 'her'].map((who) =>
  html`<label class="pick ${who}">${radioFor(who, salts[who], null, may(who))}<span>${plant(who)}<i>${wordmark(who)}</i></span></label>`)}</fieldset>`;

export async function loginPage(context, to) {
  const { salts, missing } = await accountsOf(context);
  if (missing.length === 2) return door({ title: 'Choose your passwords', says: html`First, <em>choose your passwords.</em>`, body: html`${firstPassword(missing)}
${garden}` });
  return door({
    title: 'Log in',
    body: html`${waysIn(context, '/login', to)}${loginForm(to, books(salts))}
${missing.map((who) => html`<section class="other"><h2>${nameOf(who)} has no password yet</h2>
${firstPassword([who])}</section>`)}
${forgotten}`,
  });
}

export async function signupPage(context, to) {
  const { salts, fresh } = await accountsOf(context);
  return door({
    title: 'Sign up',
    body: html`${waysIn(context, '/signup', to)}${signup(fresh, to, books(salts, (who) => fresh.includes(who)))}${fresh.length === 0 && html`
${garden}`}`,
  });
}
