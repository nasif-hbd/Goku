// What is different in the three looks that share the pages of src/pages/: their colours and letters, the drawing of a
// person's days, and the landscape behind the login. public/app.css is the style of all three, which is Garden's own,
// and public/pine.css and public/dahlia.css come on top of it.

import * as petals from './dahlia.js';
import { documentOf } from './document.js';
import * as flower from './flower.js';
import { aurora } from './scenes/aurora.js';
import { blossoms } from './scenes/blossoms.js';
import { meadow } from './scenes/meadow.js';

/** `ground` is --ground in the style, for the phone's own bar at the top. */
const skin = ({ name, css, font, ground, drawing, scene }) => ({ name, drawing, scene, page: documentOf({ css, font, ground }) });

export const garden = skin({ name: 'garden', css: ['app.css'], font: 'dm-sans', ground: { light: '#f7f7f3', dark: '#1b1d25' }, drawing: flower, scene: meadow });
/** Northern lights: midnight and snow, with neon in violet, blue and cyan. */
export const pine = skin({ name: 'pine', css: ['app.css', 'pine.css'], font: 'dm-sans', ground: { light: '#f3f5ff', dark: '#0b0c22' }, drawing: flower, scene: aurora });
/** A blossom in neon: aubergine and blush, with pink and orange. */
export const dahlia = skin({ name: 'dahlia', css: ['app.css', 'dahlia.css'], font: 'anek-latin', ground: { light: '#fff6fa', dark: '#190a1d' }, drawing: petals, scene: blossoms });
