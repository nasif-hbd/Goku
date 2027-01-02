# Holy Glow Up

A website for two people who each have a 180-day book, with one page a day. Each of
them logs in, reads today's page from their own book and colours the day in. The
open page shows how far both have come. A water counter with reminders, a mood, one's own
rituals, a notebook and a companion to ask are there too, each for its owner only.

Each person starts their 180 days when they want to, and can pause them.

The site has four looks. They draw the days as the dots of two flowers, as the petals of one
flower for both, or as the tiles of the number 180.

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
  and typed, `public/daily.js` everything that isn't a day or a note, `public/account.js`
  handles passwords, and `public/frame.js` opens the menu and changes the look.
- **There are four looks**, and every device chooses one (`src/looks.js`). Three of them
  have the same pages, each with colours, a landscape and a drawing of its own
  (`src/skins.js`):

  | Look | Pages | Style | The 180 days | Landscape |
  |---|---|---|---|---|
  | Pine, which the site begins with | `src/pages/` | `app.css` and `pine.css` | `src/flower.js` | northern lights |
  | Garden | `src/pages/` | `app.css` | `src/flower.js` | a meadow |
  | Dahlia | `src/pages/` | `app.css` and `dahlia.css` | `src/dahlia.js` | blossoms |
  | Coffee | `src/coffee/` | `coffee.css` | `src/coffee/numbers.js` | none |

- **The 180 days are a solid thing** that turns under a finger or the mouse
  (`public/solid.js`). It is made from the drawing on the page, which stays for the
  keyboard, for paper, and for browsers without WebGL. Nothing turns by itself on devices
  that are set to less motion. What it takes is fetched last, and only when it comes near
  the screen, so that no button waits for it.

- **One switch changes the look, and light to dark** (`src/switch.js`). It is at the top of
  every page and in the settings. What was chosen is kept in two cookies on the device.
- **The looks share everything that isn't drawing**: the scripts, the book's own parts
  (`src/blocks.js`), the forms (`src/forms.js`), the messages (`src/messages.js`) and the
  notes of a month (`src/notebook.js`).
- **One D1 database** holds the two accounts, the coloured days and the notes
  (`migrations/`).
- **Dates** follow Bangladesh time (UTC+6) and are decided by the server. Each person has a
  Day 1 and pauses of their own (`src/course.js`, `src/pace.js`), and can start over (`src/reset.js`). The books are printed for a
  Day 1 on 1 January 2027. Days still to come can be read and not recorded.
- **Passwords** are stretched in the browser, because Cloudflare's free plan allows
  10 ms of processing per request. The server stores a hash of the result.
- **Two accounts** are all there is. A site that was uploaded has both from its first
  visit, with passwords that were made together with the zip. Commands make a set-up link
  for each instead, where that person chooses a password.
- **Set-up links** work once, for 14 days, and only until a newer one is made. The
  database has only their hash. They are also the way back in for a forgotten password.
- **Notes** are encrypted, each one for its person and page (`src/seal.js`). Each save
  carries the version it was typed on, so an older copy never replaces a newer one.
  Until the site has a note, it is kept in the browser.
- **Everything else a person keeps** is in one table, `drawers`: water, mood, rituals, the
  notebook, conversations and the hours of the reminders (`src/drawers.js`). Each is encrypted
  like a note. The server makes the changed part of the page, and the browser puts it in place.
- **Reminders** are Web Push, encrypted for each device (`src/push.js`, `public/reminders.js`).
  Something has to open `/clock` every five minutes, and then the site sends what is due
  (`src/reminders.js`).
- **The companion** is Google's Gemini and needs `GEMINI_API_KEY` (`src/companion.js`). It gets
  what is asked, and what somebody has recorded today only if they switch that on.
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
| To log in the first time | a password for each, made with the zip | a set-up link for each, printed at the end |
| New set-up link | a line for the database's console | `npm run link` |
| The clock for the reminders | a second, tiny Worker | the Worker's own cron trigger |

For the dashboard there is one zip. In it, `_worker.js` has everything: the code,
`public/`, `migrations/` and the two books. A file that is uploaded in the dashboard is
handed out to whoever asks for it, if it ends up in the wrong place. So the books are
sealed, and what opens them is in none of the files. The first of the two passwords that
somebody logs in with opens them, and the database keeps their key from then on
(`src/upload.js`, `scripts/upload.mjs`).

Each password is five words of `scripts/words.mjs`. Both stay the same from one zip to the
next. They are in `private/keys.json`, and in the zip's own list of files, as a comment
about one of them (`scripts/zip.mjs`). Cloudflare gets the files without that list. They
only count for somebody who has never chosen another, and the settings say so for as long
as that is the case.

The reasons are in [docs/2026-12-25-design.md](docs/2026-12-25-design.md), and what was
decided while building in [docs/2026-12-25-decisions.md](docs/2026-12-25-decisions.md). The
reminders and what came with them are in [docs/2026-12-31-more.md](docs/2026-12-31-more.md),
signing up and what the two see of each other in
[docs/2026-12-31-together.md](docs/2026-12-31-together.md), and everyone's own start, the
pauses and the fourth look in
[docs/2026-12-31-at-your-own-pace.md](docs/2026-12-31-at-your-own-pace.md).

## The apps

Both show the site itself, so a newer site needs no newer app.

- **Android** (`apps/android/`): one window with Android's own web view in it, and no library.
  It is for Android 12 and newer. It reminds people to drink by itself, as Web Push doesn't
  reach an app's window: the site tells it when with `/api/reminders/plan`, and
  `public/daily.js` talks to it through `window.HolyGlowUp`. It also saves the files that a page
  makes. It keeps the login, as a browser would, and the times of the reminders.
  `node apps/android/build.mjs` makes `public/holy-glow-up.apk`, which the site hands out. The
  key it is signed with is in `private/keys.json` and in the zip beside the passwords. Without
  that key no device takes a newer version over an older one. `--trial` also makes one that
  trusts the certificate `app/src/trial/res/raw/trial.pem`, for trying it with a copy of the site.
- **Windows** (`apps/windows/`): a small program that opens Chrome, or else Edge, as an app.
  `apps/windows/setup.nsi` is its installer, for one person and without an administrator.
  `apps/windows/build.sh` makes both, and `his-her-180-pc-setup.zip` with the installer inside.

## Commands

Node.js 22.12 or newer.

| Command | What it does |
|---|---|
| `npm ci` | Installs the tools |
| `npm test` | Runs all tests |
| `npm run pack` | Makes `holy-glow-up-site.zip` for the dashboard. It has both passwords in it, so it stays private |
| `npm run unpack -- holy-glow-up-site.zip` | Makes `private/` again out of such a zip |
| `npm run online` | Puts the site online, or a newer version of it |
| `npm run link -- his` | Prints a new set-up link, here for `his` |

Every icon, of the site and of both apps, is made from `apps/icon.png` by `python3 apps/icons.py`.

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
or `firefox`. Logging in, the first visits after an upload, and saving are tested in
Pine, and so is everything about water, rituals, the notebook, the companion and the
reminders. With `LOOK` set to `garden`, `dahlia` or `coffee` the same tests run in that look.
The pages and the frame that Pine, Garden and Dahlia share are tested in Garden
(`test/browser-garden.test.js`, `test/browser-frame.test.js`), or in the one that `LOOK` names.
The other files choose their looks themselves:

| File | What it tests |
|---|---|
| `test/browser-switch.test.js` | Changing between the looks, and between light and dark |
| `test/browser-solid.test.js` | The flowers, tiles and numbers that can be held and turned, in all four looks |
| `test/browser-coffee.test.js` | What only Coffee has |
| `test/apps.test.js` | That the apps for Android and Windows fit the site, in name and icon too |
| `test/reset.test.js` | Starting over, from a day or from the beginning, with the password |
| `test/browser-windows.test.js` | Every page in all four looks, in windows of every size |

All tests run the site as the commands put it online. With `EDITION` set to `upload`
they run the file for the dashboard instead, which has to pass the same ones.

`test/looks/` holds one page of every kind, in all four looks, as it was when somebody
last looked at it, and `test/looks.test.js` fails when one of them comes out differently.
After a change that was meant, write them anew and read what `git diff` says:

```bash
LOOKS=new node --test test/looks.test.js
```
