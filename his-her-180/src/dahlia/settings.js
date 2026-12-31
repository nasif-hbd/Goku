import { nameOf } from '../document.js';
import { html } from '../html.js';
import { settingsFor } from '../settings.js';
import { inside, low } from './layout.js';

export async function settingsPage(context) {
  const { me: { who } } = context;
  const rows = await settingsFor(context, 'dahlia', 'flower');
  return inside(context, {
    title: 'Settings',
    at: '/settings',
    look: 'settings',
    passwords: true,
    body: (dark) => html`${low(who, null, 'Settings', html`You’re logged in as ${nameOf(who)}`)}
<div class="rows">
${rows(dark)}</div>`,
  });
}
