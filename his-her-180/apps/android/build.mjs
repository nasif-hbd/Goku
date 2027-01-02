// Makes public/holy-glow-up.apk, and a zip here that installs it from a PC: node apps/android/build.mjs
// Needs Java, Gradle 8.13 or a later 8, and ANDROID_HOME with platforms;android-36 and build-tools;35.0.0.
//
// A device takes a newer version only if it was signed with the same key as the one before. So the key stays in
// private/keys.json, and npm run pack puts it into the zip with the others. Its fingerprint below is no secret.

import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const KEY = '02:19:22:8B:53:A3:FA:BE:73:FA:23:2A:5C:B5:CF:B7:DC:11:3B:2C:1E:97:4A:F0:88:B6:F8:13:5D:36:AB:F2';
const here = fileURLToPath(new URL('.', import.meta.url));
const keysAt = join(here, '../../private/keys.json');
const keys = JSON.parse(readFileSync(keysAt, 'utf8'));
const password = 'his-her-180'; // the file has to have one; what keeps the key safe is that private/ is
const folder = mkdtempSync(join(tmpdir(), 'app-'));
const keyAt = join(folder, 'app.p12');
const run = (command, args, options) => execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...options });

try {
  if (keys.android) writeFileSync(keyAt, Buffer.from(keys.android, 'base64'), { mode: 0o600 });
  else {
    run('keytool', ['-genkeypair', '-keystore', keyAt, '-storetype', 'PKCS12', '-storepass', password, '-alias', 'app',
      '-keyalg', 'RSA', '-keysize', '2048', '-validity', '18250', '-dname', 'CN=his & her 180']);
    writeFileSync(keysAt, `${JSON.stringify({ ...keys, android: readFileSync(keyAt).toString('base64') }, null, 2)}\n`);
  }
  const [, fingerprint] = /SHA256: ([\w:]+)/.exec(run('keytool', ['-list', '-v', '-keystore', keyAt, '-storepass', password]));
  if (fingerprint !== KEY) throw new Error('This is another key than the one that the app was signed with before.');
  run('gradle', ['-q', '--no-daemon', '-p', here, ':app:assembleRelease', ...(process.argv.includes('--trial') ? [':app:assembleTrial'] : [])], { env: { ...process.env, APP_KEY: keyAt, APP_KEY_PASSWORD: password }, stdio: 'inherit' });
  const apk = join(here, '../../public/holy-glow-up.apk'); // the site hands it out too, see src/settings.js
  copyFileSync(join(here, 'app/build/outputs/apk/release/app-release.apk'), apk);
  // The same with what puts it on a phone from a PC, for phones that install nothing else from outside their store.
  run('python3', ['-I', '-m', 'zipfile', '-c', join(here, 'holy-glow-up-phone-from-pc.zip'), apk, join(here, 'from-pc/install-on-phone.cmd')]);
  console.log('public/holy-glow-up.apk and apps/android/holy-glow-up-phone-from-pc.zip are ready.');
} finally {
  rmSync(folder, { recursive: true });
}
