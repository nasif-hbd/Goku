// What an upload in Cloudflare's dashboard says while something is missing. See START-HERE.md.

import { garden } from '../flower.js';
import { html } from '../html.js';
import { page } from './layout.js';

/** `others` is how many databases are connected that belong to other apps. */
export const databasePage = (others) => page({
  title: 'A database is missing',
  look: 'dark message',
  body: html`<main class="wrap"><h1>One thing is missing: <em>a database.</em></h1>
<p>The site is uploaded. It keeps your days and notes in a database of its own, and it puts everything in there by itself.${
  others > 0 && ' The one that’s connected now belongs to another app, so this site leaves it alone.'}</p>
<ol class="points">
<li>In the Cloudflare dashboard, open <b>D1 SQL database</b> and choose <b>Create Database</b>. Name it <b translate="no">his-her-180</b>.</li>
<li>Open <b>Workers &amp; Pages</b> and the project that has 180.ylarena.online. Under <b>Settings</b>, <b>Bindings</b>, choose <b>Add</b> and <b>D1 database</b>. Write <b translate="no">RECORDS</b> as the variable name, choose <b translate="no">his-her-180</b> and save.</li>
<li>Upload the same zip once more, with <b>Create a new deployment</b>.</li>
</ol>
${garden}</main>`,
});

/** For the addresses that Cloudflare gives every upload. Logins and unsaved notes belong to one address, so there is only one. */
export const elsewherePage = (site) => page({
  title: 'Another address',
  look: 'dark message',
  body: html`<main class="wrap"><h1>The site is at <em translate="no">${new URL(site).host}</em></h1>
<p>Nothing else opens at this address.</p>
<a class="button" href="${site}/">Go to the site</a>
<p class="small">Have you just uploaded it, and something else shows there? Upload it to <b>Production</b>, in the project that has ${new URL(site).host} under <b>Custom domains</b>.</p>
${garden}</main>`,
});
