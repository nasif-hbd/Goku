// Every kind of page of the site, as Garden, Pine and Dahlia have them: the menu at the side, the bar at the top, and cards.
// What is different in each of the three is its skin, see src/skins.js. Coffee has pages of its own in src/coffee/.

import { bookPage, closingPage, contentsPage, coverPage } from './book.js';
import { beforePage, dayPage } from './day.js';
import { flowerPage } from './flower.js';
import { loginPage, passwordPage, signupPage, startPage } from './login.js';
import { notesPage } from './notes.js';
import { message, openPage } from './open.js';
import { roomPage } from './room.js';
import { pictures } from './together.js';
import { settingsPage } from './settings.js';
import { weekPage } from './week.js';

const PAGES = {
  bookPage, closingPage, contentsPage, coverPage, beforePage, dayPage, flowerPage, loginPage, passwordPage, signupPage, notesPage, openPage,
  roomPage, settingsPage, weekPage,
};

/** A look with these pages. They find the skin in the context. */
export const lookWith = (skin) => ({
  ...Object.fromEntries(Object.entries(PAGES).map(([name, page]) => [name, (context, ...rest) => page({ ...context, skin }, ...rest)])),
  startPage: () => startPage(skin),
  message: (what) => message(skin, what),
  pictures: (both) => pictures(skin, both),
  name: skin.name, // what this look is called in src/http.js
});
