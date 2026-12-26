// Small pieces every API handler needs.

export function reply(status, body = {}, cookies = []) {
  return Response.json(body, { status, headers: [['Cache-Control', 'no-store'], ...cookies.map((cookie) => ['Set-Cookie', cookie])] });
}

/** True when every named field of a JSON body is text that matches its pattern. */
export function fits(body, patterns) {
  return Object.entries(patterns)
    .every(([name, pattern]) => typeof body?.[name] === 'string' && pattern.test(body[name]));
}
