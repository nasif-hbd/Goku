# his & her 180

A website for two people who each have a 180-day book, with one page a day. Each of
them logs in, reads today's page from their own book and colours the day in. The
open page shows how far both have come. The site has three looks, and each draws the days
in its own way: as the dots of two flowers, as the petals of one flower for both, or as the
tiles of the number 180.

To put it online in Cloudflare's dashboard, read [START-HERE.md](START-HERE.md). It
can also be done [with commands](docs/with-commands.md).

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
  (`src/app.js`). There is no front-end framework. `public/record.js` saves what is tapped
  and typed, `public/account.js` handles passwords, and `public/frame.js` opens the menu and
  changes the look.
- **There are three looks**, and every device chooses one (`src/looks.js`). Each has all
  pages and a style of its own:

  | Look | Pages | Style |
  |---|---|---|
  | Garden, which the site begins with | `src/pages/` | `public/app.css` |
  | Dahlia | `src/dahlia/` | `public/dahlia.css` |
  | Coffee | `src/coffee/` | `public/coffee.css` |

- **One switch changes the look, and light to dark** (`src/switch.js`). It is at the top of
  every page and in the settings. What was chosen is kept in two cookies on the device.
- **The looks share everything that isn't drawing**: the scripts, the book's own parts
  (`src/blocks.js`), the forms (`src/forms.js`), the messages (`src/messages.js`) and the
  notes of a month (`src/notebook.js`). Dahlia and Coffee also share the calendars
  (`src/months.js`) and the settings (`src/settings.js`).
- **One D1 database** holds the two accounts, the coloured days and the notes
  (`migrations/`).
- **Dates** follow Bangladesh time (UTC+6) and are decided by the server. Day 1 is
  1 January 2027. Days still to come can be read and not recorded.
- **Passwords** are stretched in the browser, because Cloudflare's free plan allows
  10 ms of processing per request. The server stores a hash of the result.
- **Set-up links** work once, for 14 days, and only until a newer one is made. The
  database has only their hash. The two in the zip for the dashboard work until their
  person has a password.
- **Notes** are encrypted, each one for its person and page (`src/seal.js`). Each save
  carries the version it was typed on, so an older copy never replaces a newer one.
  Until the site has a note, it is kept in the browser.
- **Save a copy** in the settings makes one file with everything a person has recorded
  (`src/copy.js`).
- **The style and the scripts** have an address that changes when they do, so browsers
  can keep them (`src/files.js`).
- **Pages** run no inline script or style (Content-Security-Policy).

## Two ways online

| | In the dashboard | With commands |
|---|---|---|
| Made by | `npm run pack` | `npm run online` |
| Runs as | `_worker.js` in a Pages project | a Worker of its own |
| The books | sealed in that file | in the Worker, as they are |
| Tables | made by the site on its first visit | made by Wrangler |
| Key for the notes | in the database | a secret of the Worker |
| First set-up links | in the zip that is uploaded | printed at the end |
| New set-up link | a line for the database's console | `npm run link` |

For the dashboard there is one zip. In it, `_worker.js` has everything: the code,
`public/`, `migrations/` and the two books. A file that is uploaded in the dashboard is
handed out to whoever asks for it, if it ends up in the wrong place. So the books are
sealed, and what opens them is in none of the files. It comes with the first set-up link
that is opened, and stays in the database from then on (`src/upload.js`,
`scripts/upload.mjs`).

The two links stand in the zip's own list of files, as a comment about one of them
(`scripts/zip.mjs`). Cloudflare gets the files without that list. While someone has no
password yet, the login page and the settings let you choose the zip, and find the links
in it without sending it anywhere (`findLinks` in `public/account.js`).

The reasons are in [docs/2026-12-25-design.md](docs/2026-12-25-design.md), and what was
decided while building in [docs/2026-12-25-decisions.md](docs/2026-12-25-decisions.md).

## Commands

Node.js 22.12 or newer.

| Command | What it does |
|---|---|
| `npm ci` | Installs the tools |
| `npm test` | Runs all tests |
| `npm run pack` | Makes `his-her-180-site.zip` for the dashboard. It opens both books, so it stays private |
| `npm run unpack -- his-her-180-site.zip` | Makes `private/` again out of such a zip |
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
or `firefox`. Logging in and saving are tested in Garden. With `LOOK` set to `dahlia` or
`coffee` the same tests run in that look. The other files choose their look themselves:

| File | What it tests |
|---|---|
| `test/browser-switch.test.js` | Changing between the looks, and between light and dark |
| `test/browser-garden.test.js`, `test/browser-frame.test.js` | What only Garden has |
| `test/browser-dahlia.test.js` | What only Dahlia has |
| `test/browser-coffee.test.js` | What only Coffee has |
| `test/browser-windows.test.js` | Every page of Dahlia and Coffee, in windows of every size |

All tests run the site as the commands put it online. With `EDITION` set to `upload`
they run the file for the dashboard instead, which has to pass the same ones.

`test/looks/` holds one page of every kind, in all three looks, as it was when somebody
last looked at it, and `test/looks.test.js` fails when one of them comes out differently.
After a change that was meant, write them anew and read what `git diff` says:

```bash
LOOKS=new node --test test/looks.test.js
```
