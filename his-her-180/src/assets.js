// What Cloudflare does with the files in public/, for a site that has them inside: the upload is one file.

/** `files` is { address: { headers, data } }, as scripts/upload.mjs makes it. */
export function createAssets(files) {
  const bytes = new Map();

  /** The file at this address, or null. */
  function at(request) {
    const { pathname } = new URL(request.url);
    if (!Object.hasOwn(files, pathname)) return null;
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
    const { headers, data } = files[pathname];
    const known = request.headers.get('If-None-Match')?.split(',').map((tag) => tag.trim().replace(/^W\//, ''));
    if (known?.includes(headers.ETag)) return new Response(null, { status: 304, headers });
    if (!bytes.has(pathname)) bytes.set(pathname, Uint8Array.fromBase64(data));
    return new Response(bytes.get(pathname), { headers });
  }

  return {
    at,
    /** The same as Cloudflare's own binding for files. */
    fetch: async (address) => at(new Request(address)) ?? new Response(null, { status: 404 }),
  };
}
