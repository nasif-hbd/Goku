import { saltsOf } from '../accounts.js';
import { nameOf, wordmark } from '../document.js';
import { firstPassword, forgotten, loginForm, ownForm, radioFor, startForm } from '../forms.js';
import { html } from '../html.js';
import { outside } from './layout.js';
import { dahlia } from './petals.js';

/** The pages with a way in. `flower` is on those where the flower itself isn't what one chooses from. */
const door = ({ title, look = 'door', body }) => outside({ title, look, passwords: true, body });
const asked = (title, body) => html`<div class="words"><h1>${title}</h1>
${body}</div>
${dahlia()}`;

export const startPage = () => door({ title: 'Choose a password', body: asked('Choose a password', startForm) });
export const passwordPage = ({ me }, to) => door({ title: 'Choose your own password', body: asked('Choose your own password', ownForm(me.who, to)) });

/**
 * Each half of the flower is a book to choose. The other half turns green then, which public/dahlia.css can only do
 * with what comes after the choice.
 */
export async function loginPage({ env }, to) {
  const salts = await saltsOf(env);
  const missing = ['his', 'her'].filter((who) => !salts[who]);
  if (missing.length === 2) return door({ title: 'Choose your passwords', body: asked('First, choose your passwords', firstPassword(missing)) });

  const choice = html`<h1 id="whose">Whose book?</h1>
<fieldset aria-labelledby="whose">${['his', 'her'].map((who) => radioFor(who, salts[who], who))}
${dahlia()}${['his', 'her'].map((who) => html`
<label class="pick ${who}" for="${who}">${wordmark(who)}</label>`)}</fieldset>`;
  return door({
    title: 'Log in',
    look: 'door log-in',
    body: html`${loginForm(to, choice)}
${missing.map((who) => html`<section class="other"><h2>${nameOf(who)} has no password yet</h2>
${firstPassword([who])}</section>`)}
${forgotten}`,
  });
}
