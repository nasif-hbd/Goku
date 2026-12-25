// npm run link -- his: a new set-up link, for choosing a password.

import { link, main } from './cloudflare.mjs';

await main((tools) => link(process.argv[2], tools));
