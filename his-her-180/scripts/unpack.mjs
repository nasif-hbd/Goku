// npm run unpack -- his-her-180-site.zip

import { existsSync, readFileSync } from 'node:fs';
import { main, Stop } from './cloudflare.mjs';

await main(async (tools) => {
  const [path] = process.argv.slice(2);
  if (!path || !existsSync(path)) throw new Stop('Type where the zip is, for example:\n  npm run unpack -- his-her-180-site.zip');
  (await import('./upload.mjs')).unpack({ ...tools, zip: readFileSync(path) });
});
