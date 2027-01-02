// The apps for phones and PCs in apps/: what they say has to fit the site, or they would open something else.

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SITE } from '../scripts/cloudflare.mjs';
import { NAME } from '../src/document.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const host = new URL(SITE).host;

test('both apps open the page of today, on this site', () => {
  const { start_url: start } = JSON.parse(read('public/manifest.json'));
  assert.ok(read('apps/windows/main.c').includes(`#define SITE L"${SITE}${start}"`));
  assert.ok(read('apps/android/app/build.gradle.kts').includes(`val site = "${host}"`));
  assert.ok(read('apps/android/app/src/main/java/online/ylarena/holyglowup/MainActivity.java').includes(`"${start}"`));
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
  assert.ok(read('apps/android/build.mjs').includes('public/holy-glow-up.apk'));
});

test('the Android app is for Android 11 and newer, and needs no other app', () => {
  const gradle = read('apps/android/app/build.gradle.kts');
  assert.match(gradle, /minSdk = 30\b/);
  assert.doesNotMatch(gradle, /implementation\(/, 'nobody else’s code is in it');
  assert.doesNotMatch(read('apps/android/app/src/main/AndroidManifest.xml'), /<queries|trusted/i);
  // Said in the code alone, Android 11 forgets it, and lays grey over the bar at the bottom.
  assert.match(read('apps/android/app/src/main/res/values/values.xml'), /enforceNavigationBarContrast">false</);
});
