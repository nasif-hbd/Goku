# Put his & her 180 online with commands

The usual way is [START-HERE.md](../START-HERE.md), in Cloudflare's dashboard. This is
the other one: two commands on a computer. They make a Worker of its own, which keeps
the key that locks the notes out of the database.

Choose one of the two and stay with it. Each has its own key for the notes, so notes
from one can't be opened by the other.

**Never upload this folder, or its zip, in the dashboard.** Its folder `private` has
the text of both books, and anyone could read it there.

These steps are for Windows. You need the Cloudflare login that has ylarena.online,
and the folder with `private` in it, which is not on GitHub.

## 1. Save what is in the old app

The old app goes offline when the new site takes over 180.ylarena.online. Its
records stay in its own database and are not copied to the new site. To keep a
copy you can read, do this first:

1. Open https://180.ylarena.online and log in.
2. Open **Settings** and press **Export all my records**.

Everyone who uses the old app has to do this with their own login.

## 2. Get the folder ready

1. Open the folder. You are in the right place when you see folders called `private`
   and `public`.
2. If you don't have Node.js yet, install the **LTS** version from https://nodejs.org.
   It has to be 22.12 or newer.
3. Click the address bar at the top of the folder's window, type `cmd` and press
   Enter. A black window opens. The commands below go in there.
4. Type this, press Enter, and wait until you can type again:

```bash
npm ci
```

## 3. Put it online

```bash
npm run online
```

1. It says what will happen. Type `yes`.
2. If your browser opens, log in to Cloudflare, allow Wrangler, and go back to the
   black window. Wrangler is Cloudflare's own tool.
3. Wrangler asks whether 180.ylarena.online should point to the new site, and shows
   what has the address now. **Write that down.** You need it if you ever want to go
   back. Then type `y`.

If something goes wrong, it stops and says why. Run the same command again once
that is sorted out. It goes on from where it stopped.

## 4. Send the links

At the end you see two links, one for his180 and one for her180. Whoever opens a
link chooses the password for that book, so send each person only their own link,
and send it privately. Each link works once, for 14 days.

After that the phone stays logged in, in the browser where the password was chosen.
Some apps, such as Messenger, open links in a small browser of their own. Its menu
has a way to open the link in the phone's own browser. Use that before choosing a
password.

To open the site like an app, choose **Add to Home Screen** in the phone's browser.
An iPhone may ask for the password once more there. If the old app is still on the
home screen, delete its icon. It opens the new site too, but can keep its old name
and picture.

Each of you starts when you want to: open **Today** and press **Start today**, and that day is
your Day 1. Until then the books can be read, and nothing can be coloured in yet.

Under **Water**, each of you can turn on reminders to drink, for each phone and computer. The
site has its own clock for them, so there is nothing else to set up. On an iPhone they only
work from the Home Screen.

The companion needs a key from Google, which is free at
https://aistudio.google.com/apikey. This command asks for it:

```bash
npx wrangler secret put GEMINI_API_KEY
```

## Later

**A forgotten password, or a link that is too old.** Open the black window in this
folder again and type one of these:

```bash
npm run link -- his
```

```bash
npm run link -- her
```

The new link replaces any older one and lets that person choose a new password.
Their days and notes stay.

**A copy of what you've recorded.** On the site, open **Settings** and press **Save a
copy**. You get one file with everything you've recorded and written. Each person can do
that for their own book only.

**A newer version of the site.** Do steps 2 and 3 in its folder. Days, notes and
passwords stay.

**Something that has gone missing.** Cloudflare can put the database back to how it
was at any minute of the last 7 days. That goes for both books at once, and whatever
was saved after that minute is lost, even a new password. So both of you save a copy
first. Then open the black window in this folder again and type this, with your own
date and time in it. The `+06:00` stands for Bangladesh time.

```bash
npx wrangler d1 time-travel restore his-her-180 --timestamp=2027-01-05T21:30:00+06:00
```

Type `y` when it asks. At the end it says how to undo it. If you have put a newer
version of the site online since that minute, also run `npm run online` once more. A
site that was uploaded in the dashboard brings its tables up to date by itself.

**This folder.** Keep it, because new links are made from here. Don't put it on
GitHub or share it: the folder `private` holds the text of both books.

## Going back to the old app

The old app is still in your Cloudflare account, only without its address. The
names in Cloudflare's dashboard can differ a little from these.

1. Open https://dash.cloudflare.com, then **Workers & Pages**, then `his-her-180`.
2. Under **Settings**, **Domains & Routes**, remove 180.ylarena.online.
3. Go back to **Workers & Pages** and open the old app, by the name you wrote down.
4. Under **Settings**, **Domains & Routes**, add 180.ylarena.online as a custom
   domain.

To use the new site again, run `npm run online` and type `y` when Wrangler asks
whether to go on. The days and notes will still be there.

One thing doesn't come back by itself. A phone that has opened the new site no
longer gets the old app's water reminders. They have to be switched on again in the
old app.

## Good to know

- **Never delete `his-her-180` in Cloudflare**, neither the Worker nor the database.
  The key that locks the notes is in the Worker. Without it, nobody can read the
  notes again.
- **Who can read the notes.** On the site, only the person who wrote them. In the
  database they are locked. But whoever has the Cloudflare login could make a new
  link for either book, or put a changed version of the site online.
- **If the site asks for an emailed code** before it opens, Cloudflare Access is
  switched on for the address. In the dashboard, open **Zero Trust**, **Access**,
  **Applications**, and take 180.ylarena.online off the application that has it.
