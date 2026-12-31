import { saltsOf } from '../accounts.js';
import { nameOf, wordmark } from '../document.js';
import { firstPassword, forgotten, loginForm, ownForm, radioFor, startForm } from '../forms.js';
import { html } from '../html.js';
import { outside } from './layout.js';
import { saying } from './open.js';

const door = ({ title, look = 'message', body }) => outside({ title, look: `door ${look}`, passwords: true, body });

export const startPage = () => door({ title: 'Choose a password', body: saying('Choose a password', startForm) });
export const passwordPage = ({ me }, to) => door({ title: 'Choose your own password', body: saying('Choose your own password', ownForm(me.who, to)) });

/**
 * A square and a circle are the two books to choose from. The one that is chosen fills with coffee, which
 * public/coffee.css can only do with what comes after the choice.
 */
export async function loginPage({ env }, to) {
  const salts = await saltsOf(env);
  const missing = ['his', 'her'].filter((who) => !salts[who]);
  if (missing.length === 2) return door({ title: 'Choose your passwords', body: saying('First, choose your passwords', firstPassword(missing)) });

  const choice = html`<div class="stage"><h1 id="whose">Whose book?</h1>
<fieldset aria-labelledby="whose">${['his', 'her'].map((who) => radioFor(who, salts[who], who))}${['his', 'her'].map((who) => html`
<label class="pick ${who}" for="${who}">${wordmark(who)}</label>`)}</fieldset></div>`;
  return door({
    title: 'Log in',
    look: 'log-in',
    body: html`${loginForm(to, choice)}
${missing.map((who) => html`<section class="other"><h2>${nameOf(who)} has no password yet</h2>
${firstPassword([who])}</section>`)}
${forgotten}`,
  });
}
