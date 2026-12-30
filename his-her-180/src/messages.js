// What the site says where it has no page to show. Each is { title, says, body } for a look to make a page of.

import { zipFor } from './forms.js';
import { html } from './html.js';

const toFirst = html`<a class="button" href="/">Go to the first page</a>`;

/** For addresses that lead nowhere. */
export const lost = {
  title: 'Not found',
  says: 'There’s no page here',
  body: html`<p>The address may have a typing mistake in it.</p>
${toFirst}`,
};

export const broken = {
  title: 'Try again',
  says: 'This page can’t be opened right now',
  body: html`<p>The site couldn’t reach its records. What you’ve saved is still there. Try again in a few minutes.</p>
${toFirst}`,
};

/** For somebody whose book needs a new set-up link first. See src/upload.js. */
export const locked = (who, zip) => ({
  title: 'Your book is locked',
  says: 'Your book is still locked',
  passwords: true,
  body: html`<p>This version of the site came with new set-up links. The first one that’s opened unlocks both books. Yours is in the zip that was put online. Your days and notes are still there.</p>
${zipFor(zip, [who])}`,
});

// What an upload in Cloudflare's dashboard says while something is missing. See START-HERE.md.

/** `others` is how many databases are connected that belong to other apps. */
export const noDatabase = (others) => ({
  title: 'A database is missing',
  says: html`One thing is missing: <em>a database.</em>`,
  body: html`<p>The site is uploaded. It keeps your days and notes in a database of its own, and it puts everything in there by itself.${
    others > 0 && ' The one that’s connected now belongs to another app, so this site leaves it alone.'}</p>
<ol class="points">
<li>In the Cloudflare dashboard, open <b>D1 SQL database</b> and choose <b>Create Database</b>. Name it <b translate="no">his-her-180</b>.</li>
<li>Open <b>Workers &amp; Pages</b> and the project that has 180.ylarena.online. Under <b>Settings</b>, <b>Bindings</b>, choose <b>Add</b> and <b>D1 database</b>. Write <b translate="no">RECORDS</b> as the variable name, choose <b translate="no">his-her-180</b> and save.</li>
<li>Upload the same zip once more, with <b>Create a new deployment</b>.</li>
</ol>`,
});

/** For the addresses that Cloudflare gives every upload. Logins and unsaved notes belong to one address, so there is only one. */
export const elsewhere = (site) => ({
  title: 'Another address',
  says: html`The site is at <em translate="no">${new URL(site).host}</em>`,
  body: html`<p>Nothing else opens at this address.</p>
<a class="button" href="${site}/">Go to the site</a>
<p class="small">Have you just uploaded it, and something else shows there? Upload it to <b>Production</b>, in the project that has ${new URL(site).host} under <b>Custom domains</b>.</p>`,
});
