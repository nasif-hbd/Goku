# Decisions made while building

What the [design](2026-12-25-design.md) and the [plan](2026-12-25-plan.md) left open
or got wrong. Each line says what was decided, why, and what it costs if that was
the wrong call.

## What you see

- **Notes are shown a month at a time**, newest first. All 180 days on one page, with
  long notes, took about four times the processing Cloudflare's free plan allows.
  Cost: reading everything back takes up to six taps.
- **Photo days have a ring on the flower** instead of being filled in as in the book, and
  the sentence under the flower says so. On the site, a filled dot means done. Cost: one
  sentence and two lines of CSS to change back.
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
- **A title moves a word with a hyphen to the next line in one piece.** The books break
  some of them. Cost: a gap at the end of a line.
- **The outlines of what can be tapped or typed in are darker than in the books**, at
  least 3 to 1 against what is around them. Cost: slightly stronger lines than on paper.
- **Everything also works at twice the letter size, with a keyboard, a screen reader and
  Windows' high contrast.** Cost: some CSS that most people never use.
- **The boxes of the table to fill in grow with what is written in them**, and Enter goes
  to the next one. Cost: a box can't have a line break.
- **Everything a person has recorded can be saved as one file** that opens without the
  site. It's made ten days at a time, because all of it at once takes more processing
  than the free plan allows. Cost: 20 requests for each file.
- **While nobody has a password yet, the login page has no form**, because no password
  would work. Cost: none.
- **Every step on a day's page has its own message line.** One line for all three would
  be off the screen, or look like another step's. Cost: none.
- **A note doesn't say when it was written.** No screen needed it. Cost: one column to
  add.
- **A page that can't reach its records says so**, instead of showing Cloudflare's own
  error, and a typed address without https goes to https. Cost: none.

## The look of 27 December

"It should look the best." The books' colours, letters and flower stayed; what was made
of them was the site's own. Two days later it gave way to the look of the app before, which
is the next section. What isn't mentioned there still holds.

- **Two flowers in a garden at night.** Dark velvet petals and green leaves, so that a
  coloured day is a light on them. The books' flower is an outline to colour in with a
  pencil, and on a screen that looked like a diagram. Cost: it differs from the printed one.
- **In the middle each flower has the colour of the other one.** The two belong together,
  and nothing private is told by it. Cost: one line of CSS.
- **Coloured days have three shades**, spread evenly over the flower. They mean nothing.
  Cost: someone may ask what they mean.
- **A flower that is kept private has fine lines instead of dots**, on every page, so the
  open page is beautiful before anyone has switched anything on, and shows nothing. Cost:
  none.
- **Colouring a day in is the one big moment.** The button fills from its dot, the dot
  opens into a small flower, and a light goes on behind the big one. Cost: less than a
  second, and none of it for people whose device asks for less motion.
- **From page to page the flower goes along**, small beside a title and large where every
  day is on it. Firefox can't do that yet and shows the next page at once. So does
  Chrome when a page's style arrives late. Cost: some CSS.
- **A week shows where it is in the flower, notes hang on the flower's stem, and the last
  page has the flower as it really is** instead of the book's drawing. Cost: none.
- **The page with the big flower is dark as well**, although it's light in the books. The
  same flower on two grounds looked like two different ones. Cost: none.
- **On photo days the band is bright, as in the books**, and the light is white. Cost: none.
- **Lines end where a typesetter would end them**: not between a number and its unit, not
  inside a date or "Day 30", and not so that one word is left alone on the last line.
  Cost: a rule applied to every text. Firefox doesn't know the one about the last line yet.
- **The saved file is drawn for paper**: light petals with a coloured edge, and it prints
  without dark areas. Cost: a second set of colours.
- **Coloured days are read from the row that counts them**, not from up to 180 rows, on
  every page that only needs to know which ones. Cost: none.

## The look of the app before (29 December)

"Keep this UI. Rest should be same." It was rebuilt here from pictures of that app and from
its style, screen by screen. None of its code is used.

- **The menu has four pages of the site and up to eight of the book.** Everything else is
  under "All pages". Which eight is chosen by hand, because a menu is on the screen all the
  time, also when somebody looks over a shoulder. Cost: a file beside the books
  (`private/menu.json`), and one more tap to the rest.
- **What that app counted is left out**: streaks, percentages, points and rings. The design
  rules them out. In their place are the days of this week, how many days are coloured in
  and the next photo day. Cost: it isn't the old screen number by number.
- **So are its functions that are not in the design**: the chat, water, mood, reminders,
  own tasks. A button that does nothing would be worse than none. Cost: whoever looks for
  one of them won't find it.
- **Small letters are larger and pale ones darker than they were.** Some were 7 px high, and
  some could hardly be told from the paper. Only the numbers in the flower's dots are under
  10 px now, and what has to be read has at least 4.5 to 1 against its ground. Cost: a
  little less fits on a screen.
- **The flowers are drawn for light paper**: pale petals, and a coloured day is a full dot.
  The garden at night doesn't go with cream and terracotta. In dark colours the same
  drawing has other shades. Cost: a second set of them.
- **Pages are light until somebody presses the moon**, whatever the device prefers, because
  that app was. The choice is a cookie, so that the next page is dark from the start. Cost:
  whoever has everything dark has to press once on each device.
- **On a phone the menu opens over the page**, and Back closes it where the browser lets a
  page know. Without JavaScript the same button jumps to the menu. Cost: some CSS.
- **From page to page only the menu and the bar stay where they are.** The flower that went
  along needed a place on every page, and cards have their own. Cost: one effect less.
- **Down to half a phone's width everything still fits**, which is a phone with everything
  twice as large. Words stay whole there. Cost: a block of CSS for each width.
- **Icons are the ones that app used**, from the same free set, and only those that are
  needed (`src/icons.js`). Cost: none.
- **Firefox is told to scroll to the days of the flower** when somebody goes through them
  with the Tab key, as it doesn't do that inside a drawing. Cost: a few lines.

## Logging in

- **A set-up link is deleted once it's used**, not kept and marked. Cost: the site can't
  tell a used link from an old or a replaced one, so it names all three reasons.
- **A new link cancels the ones before it**, and `npm run online` makes links only for
  someone without a password. Otherwise every update would leave working links around.
  Cost: none.
- **A link that no longer works leads to the login page.** That's what most people who
  open one again want. Cost: none.
- **A phone that has logged in before has tries of its own.** Everyone else gets 10 in
  15 minutes from one address, and shares 100 an hour for each book. Otherwise strangers
  could lock a person out. Cost: a second cookie, which stays after logging out. While
  someone is guessing, a person may have to wait up to an hour on a phone that is new.
- **A try that is refused is not written down.** Otherwise a flood of them could use up
  what the free plan lets a database write. Cost: none.
- **A password that gets guessed first is refused** (one word, a number, keys in a row).
  That happens in the browser, as the site never sees a password. Cost: whoever goes
  around the page can still choose one for their own book.
- **A password change can be sent twice**, and if its answer gets lost, the page says what
  may have happened. Cost: none.
- **A browser that keeps no cookies is told so**, instead of seeing the login page again.
  Cost: none.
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
- **A phone without any room left can still save a note.** The page then says that it has
  to stay open until the site has it. Cost: none.
- **One note open in two tabs is the same text in both.** What is typed in one appears in
  the other, and one choice between two copies counts for both. Before, the tab where
  something was typed last could put aside what was typed in the first. Cost: none.
- **A page that was on its way while a note was saved is loaded once more.** When the
  link was tapped right after the last word, or a second tab was just loading, the note
  could be missing there until the next page. Cost: such a page loads twice.
- **While something is being pressed, an answer waits.** What is said under a note moves
  everything below it, and a click on a button there missed it. Cost: it can be said a
  second later.
- **An emptied note is stored as nothing**, so months without notes can be left out
  without opening any. Cost: whoever looks in the database can tell that a note was
  emptied.
- **A note over 4,000 characters answers 413**, and one for a page that takes no note
  404. Cost: none.

## Speed and the free plan

- **The style and the scripts have an address that changes when they do**, so a phone
  keeps them and the next page needs one request instead of three. `npm run online`
  works that address out itself, because Cloudflare's own number for a version was
  still being tested. Cost: the Worker hands these files out the first time.
- **The coloured days are also kept as one list for each person.** The open page then
  reads 2 rows instead of up to 363, and anyone can open that page as often as they
  like. Cost: the same thing is stored twice.
- **A request is read up to 50,000 bytes.** The longest note needs less. Cost: none.
- **The icons have addresses that the app before didn't have.** A phone keeps such files
  for hours, so the old picture could end up on the home screen. Cost: none.

## Going online

- **It was tried with the real Wrangler against a stand-in for Cloudflare**, not against
  Cloudflare, because there was no login. The Windows steps were tried with Node.js for
  Windows under Wine. Cost: a difference would first show on the owner's computer. The
  script then stops, and can be run again.
- **The script waits a tenth of a second after a question.** On Windows, Wrangler would
  otherwise miss the next key. Cost: none.
- **Packages can't run scripts while they are installed** (`.npmrc`). None of them needs
  to. Cost: one that needs it later has to be allowed first.
- **The database's id goes into a settings file of its own** (`wrangler.online.json`, not
  in git). Without it, Wrangler uses a field that Cloudflare is phasing out. Cost: one
  more file.
- **The script waits until the address shows the new site**, and recognises Cloudflare
  Access in front of it. Cost: up to a minute of waiting.
- **All steps are in `scripts/cloudflare.mjs`**, so the tests run them in their real
  order. Cost: none.

## An upload for the dashboard (29 December)

The site was made to go online with commands. The owner uploads sites in Cloudflare's
dashboard, which the design never asked about. Whatever is uploaded there is handed out as
it is, so that way needs a file of its own.

- **The site can also be one file that is uploaded in the dashboard.** It makes its own
  database ready and needs no command. Cost: two ways online, and the tests have to run
  for both.
- **The books in that file are sealed**, and the key isn't in it. Whoever comes in first
  brings the key. Cost: about 2 ms each time Cloudflare starts a copy of the site.
- **The keys for the books and the notes are in the database.** There's nowhere else to
  keep them without somebody typing them in. Cost: whoever has the Cloudflare login could
  open the notes. With the other way they would need one more step.
- **Any name does for the database's connection**, and a database with other tables in it
  is left alone. Cost: the site looks at each one when it starts.
- **What opens the books stands in the zip's list of files, not in a file.** Whatever is a
  file would be uploaded, and could be read by anyone if the worker didn't run. Cost: it is
  gone from a zip that was unpacked and packed again.
- **Nobody gets in without something they were sent**, not even on the very first visit. "The
  first one to come gets the book" would let a stranger have it. Cost: something to send.
- **`npm run unpack` makes `private/` again out of the zip**, so that the zip is the only
  thing to keep. Cost: none.
- **A forgotten password takes one line in the database's console**, which makes a link and
  shows it. Cost: the link can be read in the database until it is opened.
- **Every other address of the project only says where the site is.** Logins and unsaved
  notes belong to one address. Cost: none.

## A second look (30 December)

The owner asked for a second, completely new look and left all of it to the builder.

- **It stands beside the first look and doesn't replace it**, because the owner had asked to
  keep that one the day before. The site begins in the first. Cost: every page exists twice,
  and a change to one of them has to be made in both looks.
- **The looks share everything that isn't drawing**: what is read, what is saved, what the
  pages say about passwords, errors and notes, and the scripts. Cost: some of the first
  look's files had to be split for it.
- **The choice is a cookie on the device**, not a setting of the account. It also holds
  before anyone has logged in, and one book can look different on two devices. Cost: a new
  phone starts in the first look again.
- **One flower for both of them**, with his half on the left and hers on the right. His grows
  out of the right edge of his screen and hers out of the left edge of hers, so the two meet
  when the phones lie side by side. Cost: his pages are hers in a mirror, so both have to be
  looked at.
- **Every day has about the same room in the flower**, so its nine rows have 6 to 34 petals.
  Cost: none.
- **No count beside the two halves on the open page.** Two numbers next to each other would
  be a score. A screen reader is told them, because it can't see the petals. Cost: none.
- **The menu's six entries are always in view**, at the foot of a phone and at the top of a
  larger screen. Cost: their letters are small on the narrowest phones, though never under
  12 pixels.
- **One more font**, which only devices with the second look load. Cost: about 110 KB there.

## A third look, and one switch (31 December)

(There is a fourth now, which the site begins with: see
[2026-12-31-at-your-own-pace.md](2026-12-31-at-your-own-pace.md).)

The owner asked for a third look in black, white, beige and coffee, minimal and modern, and
for one switch that has all three looks and light and dark.

- **The switch is one button, "Look", at the top of every page.** It opens the three looks as
  small pictures, with light and dark below them. The settings show the same, already open.
  Before, there was one button for the look, on some pages, and another for light and dark.
  Cost: on the narrowest phones there's only room for its picture, without the word.
- **Another look loads the page again, and light and dark don't.** A look is a set of pages
  that the server draws, and light and dark are only colours. Cost: a moment of waiting, and
  the new page begins at the top.
- **A number that fills, and nothing else to look at.** The day's number stands there large
  and white like a cup, and coffee rises in it when the day is coloured in. Cost: the ten
  digits are drawn in code, once with corners for him and once round for her.
- **The 180 days are the number 180, with exactly 180 tiles.** So the days need no other
  picture. The coffee gets darker from Day 1 to Day 180. Cost: a tile is too small to have
  its day written on it, so the same days follow below as calendars.
- **Corners and curves tell the two books apart.** Black, white, beige and coffee leave no
  colour for that. Cost: none.
- **Black is what can be tapped, and coffee is what is done.** At night black and white
  change places, and so do beige and coffee. Cost: the drawings of the books keep a light
  paper below them, because their lines are dark.
- **Dahlia and Coffee share their calendars and their settings.** Cost: a change there shows
  in both.
- **What was typed before the page's script had started is saved as well.** On a slow
  connection there's a moment in which a note can be typed into already. Until now, those
  words were only saved with the next key. Cost: none.
- **One more font**, which only devices with the third look load. Cost: about 32 KB there.

## Nothing to do but log in (31 December)

"They must have to just log in. Nothing else." Before, an upload came with two links, and
the login page found them once somebody had chosen the zip there. With such a link each
person chose their first password.

- **An uploaded site has both accounts from its first visit**, with passwords that were made
  together with the zip. Cost: whoever sends them knows both. The settings say so for as long
  as somebody has the password they were given, because "Only shown to you" stands below
  every note.
- **The password brings the key of the books**, as the link did before. The file has that key
  twice, each time sealed with what the browser makes of one of the passwords. Cost: if the
  file ever got out, the books would only be as safe as the two passwords.
- **So each password is five words out of 1,024**, drawn by the computer. That makes 2^50, and
  a single try is slow work. Cost: about 30 letters to type or paste, once on every device.
- **A password that somebody has chosen stays**, whatever is uploaded later. Those of the zip
  count for whoever has none yet, and for both as long as nobody has opened the books of that
  version. Cost: a version with new keys starts with its own passwords again.
- **What a password is mixed with doesn't come from the password.** The login page shows it
  to everyone, so it could be used to guess faster. It comes from the key of the books, is
  the same in every version, and tells the site who still has the password they were given.
  Cost: none.
- **The emailed code of the app before stays away.** With it, too, one would only log in. But
  it takes settings at Cloudflare that no zip can bring along, with both email addresses, and
  it can't stay logged in for six months. Cost: two passwords to send, once.
- **A space at either end of a password doesn't count**, because one often comes along when a
  password is copied out of a message. Cost: none.

## Water, rituals, notebook, companion and reminders

- **Choosing a password is offered after the first login, not asked for.** The book opens
  either way. Cost: somebody can keep the password that the other one may have seen, and the
  settings say so.
- **The day's page has what somebody does every day, and everything else has a page of its
  own.** Cost: the day's page is longer than the book's.
- **The questions of a book are folded away**, because a phone lies open on a table. Cost: one
  more tap.
- **A reminder says that it's time to drink and when the next one is, and nothing else.** A lock
  screen is open to everyone. Cost: no friendly word with a name in it.
- **A reminder that is more than half an hour late isn't sent any more.** Cost: a phone that was
  off gets fewer than ten.
- **The page about water says since when nothing has told the site the time.** Otherwise nobody
  would find out why no reminder comes. Cost: whoever only wants to drink reads about it too, as
  long as that lasts.
- **The notebook is on eight shelves**, eight rows in the database, because opening one row with
  200 pages takes longer than Cloudflare's free plan allows. Cost: a little more code.
- **The companion only suggests.** What it wants to write down needs a tap. Cost: one more tap.
- **It doesn't get the private questions or the notes**, whatever is switched on. Cost: it can't
  help with what is in them unless somebody tells it.

## Code and tests

- **The books' files hold more than planned**: contents, cover, closing page, week rows,
  drawings and the table to fill in. Cost: none.
- **The tools take the PDFs' places as arguments**, because the PDFs stay out of the
  repository. Cost: a longer command.
- **The tool that reads shapes from a PDF came first**, because the flower needed it.
  Cost: none.
- **Two checks moved to where they fit**: that private pages are never kept by the browser
  is tested with the pages, and the test site shows which flowers are on. Cost: none.
- **The browser tests are several files that run side by side**, in Chromium, Safari's
  engine or Firefox, and those about logging in and saving in each of the looks. Cost: nine
  runs of those to see everything.
- **Playwright isn't installed with the rest**, because putting the site online would then
  download browsers too. Without it those tests are skipped, and say so. Cost: someone
  could change the browser code without having run them.
- **A test opens every page of the real books**, where `private/` is there. Cost: none.

## What this code can't prevent

- Someone who sends 100,000 requests in one day uses up Cloudflare's free plan. The site
  then stays closed until midnight UTC, which is 6 in the morning in Bangladesh. Nothing
  that was saved is lost.
