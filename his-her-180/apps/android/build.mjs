// Makes holy-glow-up.apk here, and a zip that installs it from a PC: node apps/android/build.mjs
// Needs Java, Gradle 8.13 or a later 8, and ANDROID_HOME with platforms;android-36 and build-tools;35.0.0.
//
// A device takes a newer version only if it was signed with the same key as the one before. So the key stays in
// private/keys.json, and npm run pack puts it into the zip with the others. public/.well-known/assetlinks.json has its
// fingerprint, which is no secret: that is how the site says that this app is its own.

import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  const { sha256_cert_fingerprints: known } = JSON.parse(readFileSync(join(here, '../../public/.well-known/assetlinks.json'), 'utf8'))[0].target;
  if (!known.includes(fingerprint)) throw new Error(`public/.well-known/assetlinks.json has to have the fingerprint ${fingerprint}`);
  run('gradle', ['-q', '--no-daemon', '-p', here, ':app:assembleRelease'], { env: { ...process.env, APP_KEY: keyAt, APP_KEY_PASSWORD: password }, stdio: 'inherit' });
  copyFileSync(join(here, 'app/build/outputs/apk/release/app-release.apk'), join(here, 'holy-glow-up.apk'));
  // The same with what puts it on a phone from a PC, for phones that install nothing else from outside their store.
  run('python3', ['-I', '-m', 'zipfile', '-c', join(here, 'holy-glow-up-phone-from-pc.zip'), join(here, 'holy-glow-up.apk'), join(here, 'from-pc/install-on-phone.cmd')]);
  console.log('apps/android/holy-glow-up.apk and holy-glow-up-phone-from-pc.zip are ready.');
} finally {
  rmSync(folder, { recursive: true });
}
