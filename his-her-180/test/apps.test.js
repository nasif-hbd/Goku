// The apps for phones and PCs in apps/: what they say has to fit the site, or they would open something else.

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SITE } from '../scripts/cloudflare.mjs';
import { NAME } from '../src/document.js';
import { startApi } from './helpers.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const host = new URL(SITE).host;

test('the site says that the Android app is its own, to anyone who asks', async () => {
  const api = await startApi();
  try {
    const response = await api.get('/.well-known/assetlinks.json', { site: SITE });
    assert.deepEqual([response.status, response.headers.get('Content-Type')], [200, 'application/json']);
    const [{ relation, target }, ...others] = await response.json();
    assert.deepEqual(others, []);
    assert.deepEqual(relation, ['delegate_permission/common.handle_all_urls']);
    assert.equal(target.package_name, /applicationId = "([\w.]+)"/.exec(read('apps/android/app/build.gradle.kts'))[1]);
    for (const print of target.sha256_cert_fingerprints) assert.match(print, /^[\dA-F]{2}(:[\dA-F]{2}){31}$/);
  } finally {
    await api.stop();
  }
});

test('both apps open the page of today, on this site', () => {
  const { start_url: start } = JSON.parse(read('public/manifest.json'));
  assert.ok(read('apps/windows/main.c').includes(`#define SITE L"${SITE}${start}"`));
  assert.ok(read('apps/android/app/build.gradle.kts').includes(`val site = "${host}"`));
  assert.ok(read('apps/android/app/src/main/AndroidManifest.xml').includes(`android:value="https://\${site}${start}"`));
  assert.ok(read('apps/android/app/src/main/res/values/values.xml').includes(`\\"site\\": \\"${SITE}\\"`));
});

test('the site and both apps have one name', () => {
  const { name, short_name: short } = JSON.parse(read('public/manifest.json'));
  assert.deepEqual([name, short], [NAME, NAME]);
  assert.ok(read('apps/android/app/src/main/res/values/values.xml').includes(`<string name="name" translatable="false">${NAME}<`));
  assert.ok(read('apps/windows/setup.nsi').includes(`!define APP "${NAME}"`));
  assert.ok(read('apps/windows/app.rc').includes(`VALUE "ProductName", "${NAME}"`));
});

test('every icon that is named is there', () => {
  const named = ['public/manifest.json', 'public/reminders.js', 'src/document.js', 'src/pages/layout.js'].flatMap((path) => read(path).match(/\/icons\/[\w-]+\.\w+/g));
  assert.ok(named.length > 6);
  for (const path of named) assert.ok(existsSync(new URL(`../public${path}`, import.meta.url)), path);
});

test('what installs the Android app from a PC looks for the file that is built', () => {
  assert.ok(read('apps/android/from-pc/install-on-phone.cmd').includes('set "APK=%~dp0holy-glow-up.apk"\r\n'));
  assert.ok(read('apps/android/build.mjs').includes("join(here, 'holy-glow-up.apk')"));
});
