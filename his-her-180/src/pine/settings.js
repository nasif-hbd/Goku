import { nameOf } from '../document.js';
import { settingsFor } from '../settings.js';
import { inside, theFlower, toMore, top, toToday } from './layout.js';

export async function settingsPage(context) {
  const { who } = context.me;
  return inside(context, {
    title: 'Settings',
    look: 'settings',
    passwords: true,
    band: top({ who, kicker: nameOf(who), title: ['Your', 'settings.'], look: 'in-line' }),
    body: await settingsFor(context, 'pine', 'flower'),
    links: [theFlower, toToday, toMore],
  });
}
