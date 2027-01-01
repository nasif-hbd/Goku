// The styles and scripts of public/, at an address that changes when they do. A browser can keep
// what it gets from there, instead of asking on every page whether it is still the same.

export const FILES = ['app.css', 'pine.css', 'dahlia.css', 'coffee.css', 'frame.js', 'solid.js', 'hold.js', 'days.js', 'number.js', 'shapes.js', 'light.js', 'measure.js', 'record.js', 'daily.js', 'account.js'];

/** What comes before their names on a page. scripts/cloudflare.mjs works out env.FILES when the site goes online. */
export const folderOf = (env) => (env.FILES ? `/files/${env.FILES}` : '');

/** The file at this address, or null. */
export async function fileAt(env, url) {
  const [, print, name] = /^\/files\/(\w+)\/([\w.]+)$/.exec(url.pathname) ?? [];
  if (!FILES.includes(name)) return null;
  const file = await env.ASSETS.fetch(new URL(`/${name}`, url));
  // A page from before an update still asks for its own files. It gets the new ones, just for now.
  const keep = file.ok && print === env.FILES;
  return new Response(file.body, { status: file.status, headers: {
    'Content-Type': file.headers.get('Content-Type'),
    'Cache-Control': keep ? 'public, max-age=31536000, immutable' : 'no-store',
  } });
}
