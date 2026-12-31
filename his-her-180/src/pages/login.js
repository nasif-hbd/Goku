import { saltsOf } from '../accounts.js';
import { nameOf, wordmark } from '../document.js';
import { garden, plant } from '../flower.js';
import { firstPassword, forgotten, loginForm, ownForm, radioFor, startForm } from '../forms.js';
import { html } from '../html.js';
import { outside } from './layout.js';

/** The pages with a way in: what the site is on one side, and what to type on the other. */
const door = ({ title, body }) => outside({
  title,
  look: 'door',
  passwords: true,
  body: html`<div class="story"><p class="title">Two people, two books, <em>180 days.</em></p>
<p>Each book opens only with its own password.</p>
${garden}</div>
<div class="way-in">${body}</div>`,
});

export const startPage = () => door({ title: 'Choose a password', body: html`<h1>Choose a password</h1>
${startForm}` });

export const passwordPage = ({ me }, to) => door({ title: 'Choose your own password', body: html`<h1>Choose your own password</h1>
${ownForm(me.who, to)}` });

export async function loginPage({ env }, to) {
  const salts = await saltsOf(env);
  const missing = ['his', 'her'].filter((who) => !salts[who]);
  if (missing.length === 2) {
    return door({
      title: 'Choose your passwords',
      body: html`<h1>First, choose your passwords</h1>
${firstPassword(missing)}`,
    });
  }

  const choice = (who) => html`<label class="pick ${who}">${radioFor(who, salts[who])}<span>${plant(who, true)}<i>${wordmark(who)}</i></span></label>`;
  return door({
    title: 'Log in',
    body: html`<h1>Log in</h1>
${loginForm(to, html`<fieldset><legend>Whose book?</legend>${choice('his')}${choice('her')}</fieldset>`)}
${missing.map((who) => html`<section class="other"><h2>${nameOf(who)} has no password yet</h2>
${firstPassword([who])}</section>`)}
${forgotten}`,
  });
}
