import { nameOf } from '../document.js';
import { html } from '../html.js';
import { settingsFor } from '../settings.js';
import { inside, when } from './layout.js';

export async function settingsPage(context) {
  const rows = await settingsFor(context, 'coffee', '180 days');
  return inside(context, {
    title: 'Settings',
    at: '/settings',
    look: 'settings',
    passwords: true,
    stage: when('Settings', html`You’re logged in as ${nameOf(context.me.who)}`),
    body: (dark) => html`<div class="rows">
${rows(dark)}</div>`,
  });
}
