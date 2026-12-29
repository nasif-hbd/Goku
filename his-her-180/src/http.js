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

/** The same answer with the headers that every answer has. */
export function guarded(response) {
  for (const [name, value] of Object.entries(HEADERS)) response.headers.set(name, value);
  return response;
}

// No page is kept by the browser, so the back button shows nothing after logging out.
export const show = (env, page, status = 200) => new Response(String(page(folderOf(env))),
  { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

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
