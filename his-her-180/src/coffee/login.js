import { accountsOf } from '../accounts.js';
import { nameOf, wordmark } from '../document.js';
import { firstPassword, forgotten, loginForm, ownForm, radioFor, signup, startForm, waysIn } from '../forms.js';
import { html, raw } from '../html.js';
import { outside } from './layout.js';
import { saying } from './open.js';

const door = ({ title, look = 'message', body }) => outside({ title, look: `door ${look}`, passwords: true, body });

export const startPage = () => door({ title: 'Choose a password', body: saying('Choose a password', startForm) });
export const passwordPage = ({ me }, to) => door({ title: 'Choose your own password', body: saying('Choose your own password', ownForm(me.who, to)) });

/** Four steps down into a cup, from strong coffee to milk. The one that is chosen turns their colours round. */
const SIZES = [100, 84, 68, 52];
const RINGS = Object.fromEntries(['his', 'her'].map((who) => [who, raw(`<svg viewBox="0 0 100 100" aria-hidden="true">${SIZES.map((size, i) => {
  const top = (100 - size) * 0.7; // they rest near the foot, as in a cup that one looks into
  return who === 'his' ? `<rect class="k${i + 1}" x="${(100 - size) / 2}" y="${top.toFixed(1)}" width="${size}" height="${size}" rx="${(size * 0.15).toFixed(1)}"/>`
    : `<circle class="k${i + 1}" cx="50" cy="${(top + size / 2).toFixed(1)}" r="${size / 2}"/>`;
}).join('')}</svg>`)]));

/** A square and a circle are the two books to choose from. public/coffee.css can only colour them with what comes after the choice. */
const books = (salts, may = () => true) => html`<div class="stage"><h1 id="whose">Whose book?</h1>
<fieldset aria-labelledby="whose">${['his', 'her'].map((who) => radioFor(who, salts[who], who, may(who)))}${['his', 'her'].map((who) => html`
<label class="pick ${who}" for="${who}">${RINGS[who]}${wordmark(who)}</label>`)}</fieldset></div>`;

export async function loginPage(context, to) {
  const { salts, missing } = await accountsOf(context);
  if (missing.length === 2) return door({ title: 'Choose your passwords', body: saying('First, choose your passwords', firstPassword(missing)) });
  return door({
    title: 'Log in',
    look: 'log-in',
    body: html`${waysIn(context, '/login', to)}${loginForm(to, books(salts))}
${missing.map((who) => html`<section class="other"><h2>${nameOf(who)} has no password yet</h2>
${firstPassword([who])}</section>`)}
${forgotten}`,
  });
}

export async function signupPage(context, to) {
  const { salts, fresh } = await accountsOf(context);
  if (fresh.length === 0) return door({ title: 'Sign up', body: saying('Sign up', html`${waysIn(context, '/signup', to)}${signup(fresh, to)}`) });
  return door({
    title: 'Sign up',
    look: 'log-in',
    body: html`${waysIn(context, '/signup', to)}${signup(fresh, to, books(salts, (who) => fresh.includes(who)))}`,
  });
}
