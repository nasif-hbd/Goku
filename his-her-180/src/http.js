// What answers are made of.

import { folderOf } from './files.js';

// Nothing runs or loads from anywhere but this site.
const HEADERS = {
  'Content-Security-Policy': [
    "default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self'", "img-src 'self'",
    "connect-src 'self'", "manifest-src 'self'", "form-action 'self'", "frame-ancestors 'none'", "base-uri 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY', // frame-ancestors, for old browsers
  'Referrer-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
};

/** For what the site couldn't do because somebody else didn't answer. Not 502 or 504: Cloudflare puts a page of its own in place of such an answer. */
export const NO_WAY_ON = 424;

/** The same answer with the headers that every answer has. */
export function guarded(response) {
  for (const [name, value] of Object.entries(HEADERS)) response.headers.set(name, value);
  return response;
}

/** What a device can choose for itself: dark pages, and another look than Pine. public/frame.js keeps these cookies there. */
const CHOICES = { dark: 'hh180-look=dark', garden: 'hh180-style=garden', dahlia: 'hh180-style=dahlia', coffee: 'hh180-style=coffee' };

/** The names of what this device has chosen. */
export function chosen(request) {
  const cookies = (request.headers.get('Cookie') ?? '').split(/; */);
  return Object.keys(CHOICES).filter((name) => cookies.includes(CHOICES[name]));
}

/** The look that this device has chosen: pine, garden, dahlia or coffee. */
export const lookName = (request) => chosen(request).find((name) => name !== 'dark') ?? 'pine';

/** A page, as light or dark as this device wants it. The browser keeps none, so the back button shows nothing after logging out. */
export function show(request, env, page, status = 200) {
  const names = chosen(request);
  const headers = new Headers({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  // Safari forgets what a script has kept after a week. What the site itself sends stays.
  for (const name of names) headers.append('Set-Cookie', `${CHOICES[name]}; Max-Age=31536000; Path=/; Secure; SameSite=Lax`);
  return new Response(String(page(folderOf(env), names.includes('dark'))), { status, headers });
}

export const goTo = (address, status = 303) =>
  new Response(null, { status, headers: { Location: address, 'Cache-Control': 'no-store' } });

export function reply(status, body = {}, cookies = []) {
  return Response.json(body, { status, headers: [['Cache-Control', 'no-store'], ...cookies.map((cookie) => ['Set-Cookie', cookie])] });
}

/** True when every named field of a JSON body is text that matches its pattern. */
export function fits(body, patterns) {
  return Object.entries(patterns)
    .every(([name, pattern]) => typeof body?.[name] === 'string' && pattern.test(body[name]));
}
