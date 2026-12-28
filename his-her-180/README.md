# his & her 180

A website for two people who each have a 180-day book, with one page a day. Each of
them logs in, reads today's page from their own book and colours the day in. The
open page shows how far both have come, as two flowers with a dot for every day.

To put it online, read [START-HERE.md](START-HERE.md).

## The books are not in here

This repository is public and the books are private. Their text lives in
`private/`, which git ignores. [tools/README.md](tools/README.md) says how it is
made from the two PDFs. Never commit it, and never put a page's text, a page's
address or a picture of a page in code, tests or commit messages.

The tests use made-up books, so they run without `private/`. Only
`test/books.test.js` opens every page of the real books, and it is skipped where
they are missing. Putting the site online needs them.

## How it works

- **One Cloudflare Worker** renders every page and answers a small JSON API
  (`src/`). There is no front-end framework. `public/record.js` saves what is tapped
  and typed, and `public/account.js` handles passwords.
- **One D1 database** holds the two accounts, the coloured days and the notes
  (`migrations/`).
- **Dates** follow Bangladesh time (UTC+6) and are decided by the server. Day 1 is
  1 January 2027. Days still to come can be read and not recorded.
- **Passwords** are stretched in the browser, because Cloudflare's free plan allows
  10 ms of processing per request. The server stores a hash of the result.
- **Set-up links** work once, for 14 days, and only until a newer one is made. The
  database has only their hash.
- **Notes** are encrypted with a key that is a secret of the Worker. Each save
  carries the version it was typed on, so an older copy never replaces a newer one.
  Until the site has a note, it is kept in the browser.
- **Save a copy** in the settings makes one file with everything a person has recorded
  (`src/pages/copy.js`).
- **The style and the scripts** have an address that changes when they do, so browsers
  can keep them (`src/files.js`).
- **Pages** run no inline script or style (Content-Security-Policy).

The reasons are in [docs/2026-12-25-design.md](docs/2026-12-25-design.md), and what was
decided while building in [docs/2026-12-25-decisions.md](docs/2026-12-25-decisions.md).

## Commands

Node.js 22.12 or newer.

| Command | What it does |
|---|---|
| `npm ci` | Installs the tools |
| `npm test` | Runs all tests |
| `npm run online` | Puts the site online, or a newer version of it |
| `npm run link -- his` | Prints a new set-up link, here for `his` |

The tests in `test/browser-*.test.js` open the site in a real browser. They need
Playwright, which is large and so not installed by itself. Without it they are
skipped. To run them as well:

```bash
npm install --no-save playwright@1.63.0
```

```bash
npx playwright install chromium webkit firefox
```

They run in Chromium. For Safari's engine or Firefox, set `TEST_BROWSER` to `webkit`
or `firefox`.

`test/looks/` holds one page of every kind as it was when somebody last looked at it,
and `test/looks.test.js` fails when one of them comes out differently. After a change
that was meant, write them anew and read what `git diff` says:

```bash
LOOKS=new node --test test/looks.test.js
```
