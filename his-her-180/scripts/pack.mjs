// npm run pack

import { main } from './cloudflare.mjs';

await main(async (tools) => (await import('./upload.mjs')).pack(tools));
