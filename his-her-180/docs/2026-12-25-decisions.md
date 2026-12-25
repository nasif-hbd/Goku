# Decisions made while building

What the [design](2026-12-25-design.md) and the [plan](2026-12-25-plan.md) left open
or got wrong. Each line says what was decided, why, and what it costs if that was
the wrong call.

## What you see

- **Notes are shown a month at a time**, newest first. All 180 days on one page, with
  long notes, took about four times the processing Cloudflare's free plan allows.
  Cost: reading everything back takes up to six taps.
- **Photo days have a thicker ring on the flower** instead of the book's colour, and
  the sentence under the flower says so. On the site, colour means done. Cost: one
  sentence and one line of CSS to change back.
- **The books' sentence about Adobe Reader is left out.** It's only true of a PDF.
  Cost: one sentence missing.
- **The Bangla words were typed by hand** and compared with the PDFs by eye. The PDFs
  store them in the order they are drawn, so no program can read them out. Cost: a
  wrong word on one of three pages.
- **Her pink is the one measured in her book** (`#f7a9c2`), not the plan's. Cost:
  none you could see.
- **One table has taller rows than in the book.** Every week in it is a link and needs
  room for a thumb. Cost: a longer page.
- **The cover and the last page have addresses of their own**, and the list of weeks is
  part of "Find a page". The plan named no address for them. Cost: none.
- **Colour samples stand as many in a row as in each book.** Cost: none.
- **Days light up part by part on the open page** with CSS, so that page needs no
  script. Cost: none.
- **Every step on a day's page has its own message line.** One line for all three would
  be off the screen, or look like another step's. Cost: none.
- **A note doesn't say when it was written.** No screen needed it. Cost: one column to
  add.
- **A page that can't reach its records says so**, instead of showing Cloudflare's own
  error, and a typed address without https goes to https. Cost: none.

## Logging in

- **A set-up link is deleted once it's used**, not kept and marked. Cost: the site can't
  tell a used link from an old or a replaced one, so it names all three reasons.
- **A new link cancels the ones before it**, and `npm run online` makes links only for
  someone without a password. Otherwise every update would leave working links around.
  Cost: none.
- **A link that no longer works leads to the login page.** That's what most people who
  open one again want. Cost: none.
- **An address with too many wrong passwords stops counting towards the account's
  limit.** Otherwise one stranger could lock a person out for an hour. Cost: none found.
- **A refused login sends the account's current salt**, because a login page opened
  before a password change would refuse the right password. Cost: none, as the login
  page shows the salt anyway.
- **A wrong current password in the settings answers 403.** 401 means that the login has
  ended. Cost: none.
- **One phone can be shared.** Open tabs close a book when its owner logs out or the
  other one logs in, and every save says whose page it comes from. Cost: none.

## Saving

- **An unsent note remembers what already went out**, any page can send it, and logging
  out asks before one is lost. Otherwise a lost answer looks like a change made
  somewhere else. Cost: more code than planned.
- **An emptied note is stored as nothing**, so months without notes can be left out
  without opening any. Cost: whoever looks in the database can tell that a note was
  emptied.
- **A note over 4,000 characters answers 413**, and one for a page that takes no note
  404. Cost: none.

## Going online

- **It was tried with the real Wrangler against a stand-in for Cloudflare**, not against
  Cloudflare, because there was no login. Cost: a difference would first show on the
  owner's computer. The script then stops, and can be run again.
- **The database's id goes into a settings file of its own** (`wrangler.online.json`, not
  in git). Without it, Wrangler uses a field that Cloudflare is phasing out. Cost: one
  more file.
- **The script waits until the address shows the new site**, and recognises Cloudflare
  Access in front of it. Cost: up to a minute of waiting.
- **All steps are in `scripts/cloudflare.mjs`**, so the tests run them in their real
  order. Cost: none.

## Code and tests

- **The books' files hold more than planned**: contents, cover, closing page, week rows,
  drawings and the table to fill in. Cost: none.
- **The tools take the PDFs' places as arguments**, because the PDFs stay out of the
  repository. Cost: a longer command.
- **The tool that reads shapes from a PDF came first**, because the flower needed it.
  Cost: none.
- **Two checks moved to where they fit**: that private pages are never kept by the browser
  is tested with the pages, and the test site shows which flowers are on. Cost: none.
- **The browser tests are two files that run side by side.** Cost: none.
- **Playwright isn't installed with the rest**, because putting the site online would then
  download browsers too. Without it those tests are skipped, and say so. Cost: someone
  could change the browser code without having run them.
- **A test opens every page of the real books**, where `private/` is there. Cost: none.

## Small things left as they are

- There's no button that saves all notes as a file. They can only be read on the site.
- 100 wrong passwords in an hour from many different places block new logins to that
  book for up to an hour. Phones that are logged in already aren't affected.
- If the connection drops at the very moment a password is changed, the page says that
  the site can't be reached although the new password already counts.
- If Wrangler ever prints something unexpected, `npm run online` stops with a technical
  error instead of a plain sentence.
