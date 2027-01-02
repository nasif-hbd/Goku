# Put Holy Glow Up online

Everything happens in Cloudflare's dashboard, in a browser. You need two things: the
Cloudflare login that has ylarena.online, and `holy-glow-up-site.zip`. The names in the
dashboard can differ a little from the ones here.

Is the site online already, and is this a newer zip? Then step 3 is all there is to do, and
step 5 once, if you want the water reminders.

## 1. Make a database

1. Open https://dash.cloudflare.com, then **D1 SQL database**. It is under **Storage
   & databases** in the menu.
2. Choose **Create Database**, name it `his-her-180` and create it. Leave it empty.
   The site fills it by itself.

## 2. Connect it

1. Open **Workers & Pages**, then the project that has 180.ylarena.online.
2. Under **Settings**, **Bindings**, choose **Add**, then **D1 database**. If you can
   choose between Production and Preview there, it's **Production**.
3. Write `RECORDS` as the variable name, choose `his-her-180` and save. If another
   database is connected there already, leave it. It belongs to the old app.

## 3. Upload the zip

1. In the same project, choose **Create a new deployment**, and **Production**.
2. Drop the zip in as it is, without unpacking it, and deploy it.
3. Open https://180.ylarena.online. If something is still missing, the page there
   says what it is.

## 4. Log in

Each book has a password from the start, five words in a row. You get both of them with
the zip. Send the other person theirs privately.

On the site, press **Log in**, choose your book and type its password. That is all that
either of you has to do. The first time, a page then offers to choose a password of your
own. Do that, or press **Keep the one I have**.

**Sign up**, beside it, does both at once: choose your book, type the password you were given
and one of your own.

After that the phone stays logged in for a year, in the browser where you logged in.
Some apps, such as Messenger, open links in a small browser of their own. Its menu
has a way to open the link in the phone's own browser. Use that before you log in.

Until you change them, whoever has seen both passwords can open both books. You can choose
your own at any time later, in **Settings**.

To open the site like an app, choose **Add to Home Screen** in the phone's browser.
An iPhone may ask for the password once more there. If the old app is still on the
home screen, delete its icon. It opens the new site too, but can keep its old name
and picture.

**The 180 days start on Friday 15 January 2027** by themselves. Whoever wants to start earlier
opens **Today** and presses **Start today**, or chooses another day there. Whoever has started
or recorded something already goes on as before.

**You can start over**, with **Reset** in **Settings** and your own password. Either a day you
choose is today's day again, and everything from it on is deleted, or all progress is deleted
and you choose a new Day 1. Nothing brings back what is deleted, so save a copy first.

**You can pause for several days**, with **Pause for some days** on the day's page or in
**Settings**. No day counts then and no reminders come. It goes on by itself, or when you press
**Go on today**.

**You see each other's progress** under **Together**: coloured days, days in a row and today's
water. Each of you can switch that off there. Notes, mood and everything else stay private, and
so does the period tracker unless she switches its dates on.

The site has four looks, with the same pages, days and notes in each: Pine, Garden, Dahlia and
Coffee. Press **Look** at the top of any page to change between them, and to choose
**Light** or **Dark**. The same buttons are in **Settings**. Each phone or computer
remembers its own choice.

## 5. Let it remind you to drink water

The site can send a reminder ten times a day, also while it is closed. For that, something
has to tell it the time. A site that was uploaded can't do that by itself, so a second, tiny
program does. You make it once, and never touch it again.

1. In the dashboard, open **Workers & Pages** and create a new **Worker**, not a Pages
   project. Take the one that says Hello World, name it `his-her-180-clock` and deploy it.
2. Choose **Edit code**, replace everything there with these lines, and deploy it again:

   ```js
   export default {
     async scheduled() {
       await fetch('https://180.ylarena.online/clock');
     },
   };
   ```

3. In that Worker's **Settings**, under **Trigger Events** or **Triggers**, add a **Cron
   Trigger**. Its schedule is `*/5 * * * *`.
4. Wait a quarter of an hour, then open **Water** on the site. It says whether the clock is
   ticking. If it still isn't, any service that opens `https://180.ylarena.online/clock`
   every five minutes does the same.

Then each of you opens **Water** on your own phone, logged in, and presses **Turn on for this
device**. A first reminder comes at once. The hours, and how many a day, are under **Change the
times** on the same page.

On an iPhone it only works from the Home Screen: add the site there first, open it from
there, log in and then turn the reminders on. It takes iOS 16.4 or newer.

## 6. Switch the companion on, if you want it

The site has a companion to ask things, which is Google's Gemini. It needs a key from
Google, which is free. Without one, everything else works.

1. Open https://aistudio.google.com/apikey, log in with a Google account and create an API
   key. Never send it to anyone.
2. In the dashboard, open the project that has 180.ylarena.online. Under **Settings**,
   **Variables and Secrets**, add one of the type **Secret**. Its name is `GEMINI_API_KEY`,
   and its value is the key.
3. Do step 3 once more, with the same zip. A project only sees a new key from its next
   deployment on.

If it doesn't answer, the page says why, with Google's own code. For the key, the model or the
place, look at the same settings: `GEMINI_API_KEY` is the key, `GEMINI_MODEL` can be left out,
and **Placement** set to **Smart** helps if Google doesn't answer in the place where Cloudflare
asked it. Then do step 3 once more.

What either of you asks goes to Google, which may use it to make its products better as long
as the key is a free one. Your notes and your notebook are never sent.

## 7. Put it on phones, tablets and PCs as an app, if you like

Both apps show https://180.ylarena.online in a window of their own, without an address bar.
Everything stays on the site, so a day coloured in on the phone is there on the PC too.

**Android phone or tablet**, Android 11 or newer. The app is complete by itself: it needs no
Chrome, and reminds you to drink without the clock of step 5. Do step 3 with the newest zip
first, as the site has to know the app.

1. If there is an older Holy Glow Up or his & her 180 on the device, remove it.
2. Open https://180.ylarena.online/holy-glow-up.apk in Chrome on the device. That downloads the
   app. Its link is also in **Settings** on the site.
3. Open the file from Chrome's downloads. Android asks whether Chrome may install apps. Tap
   **Settings**, not **Cancel**, and switch on **Allow from this source**. If Android doesn't go on
   by itself, go back and open the file again.
4. Tap **Install**. If Play Protect says that it doesn't know the app, choose **More details**,
   then **Install anyway**.

If the device still says that the app wasn't installed, allow it there by hand and do step 3
again. The setting is called **Install unknown apps**. Look for that in the search of the
Settings app, choose the app that you open the file from, such as Chrome or Files, and switch
it on. On a Xiaomi it's under **Security & privacy**, **More security & privacy**, **Special
permissions**.

A cable is the other way, as Google asks less of apps that come through one. Extract
`holy-glow-up-phone-from-pc.zip` on a PC, double-click `install-on-phone` in it, and do what its
window says. It gets a tool from Google for this.

Some phones stop apps that haven't been open for a while, above all those from vivo and Xiaomi.
If reminders stay away, open the phone's settings for Holy Glow Up, allow **Autostart**, and set
its battery use to **No restrictions**.

**PC**, Windows 10 or 11. Open `holy-glow-up-pc-setup.zip` and double-click `holy-glow-up-setup.exe`
in it. Windows may say that it protected your PC, as it doesn't know who made the program.
Choose **More info**, then **Run anyway**. The app then has its icon on the desktop and in
the Start menu. It opens in Chrome, or in Edge on a PC without Chrome. To remove it, use
Windows' own list of installed apps. Your days and notes stay.

**PC, without any file.** Open https://180.ylarena.online in Chrome. Choose the three dots
at the top right, then **Cast, save and share**, then the line that starts with **Install**,
and **Install** again. This puts the app in the Start menu too.

Then log in there once. Reminders are switched on for each device, on the page **Water**.

## Later

**A forgotten password.** In the dashboard, open **D1 SQL database**, `his-her-180`
and **Console**. Paste one of these lines and press **Execute**. The first is for
his180:

```sql
INSERT INTO links (digest, who, expires_at) VALUES ('new-h' || lower(hex(randomblob(21))), 'his', (unixepoch() + 1209600) * 1000) RETURNING 'https://180.ylarena.online/start#' || substr(digest, 5) AS link;
```

And this one is for her180:

```sql
INSERT INTO links (digest, who, expires_at) VALUES ('new-h' || lower(hex(randomblob(21))), 'her', (unixepoch() + 1209600) * 1000) RETURNING 'https://180.ylarena.online/start#' || substr(digest, 5) AS link;
```

It answers with a new link. If you don't see one, this line shows it:

```sql
SELECT who, 'https://180.ylarena.online/start#' || substr(digest, 5) AS link FROM links WHERE digest LIKE 'new-%';
```

The link works once, for 14 days, and lets that person choose a new password. Days
and notes stay. It only works once one of you has logged in. Until then, the passwords
that came with the zip are the way in.

**A copy of what you've recorded.** On the site, open **Settings** and press **Save a
copy**. You get one file with everything you've recorded and written. Each person can do
that for their own book only.

**A newer version of the site.** Upload its zip as in step 3, and keep that one instead
of the zip before. Days, notes and passwords stay.

**Something that has gone missing.** Cloudflare can put the database back to how it
was at any minute of the last 7 days, for both books at once. That takes a command. It
is under **Later** in [docs/with-commands.md](docs/with-commands.md).

## Going back to the old app

Open the project in **Workers & Pages** and find the old app's last deployment under
**Deployments**. Its menu, the three dots, has **Rollback to this deployment**. The
same menu brings the new site back, with all its days and notes.

The old app keeps its records in a database of its own, and nothing of them is copied
to the new site. To keep a copy you can read, log in to the old app, open
**Settings** and press **Export all my records**. Everyone who used it has to do that
with their own login.

One thing doesn't come back by itself. A phone that has opened the new site no
longer gets the old app's water reminders. They have to be switched on again in the
old app.

## Good to know

- **Keep the zip to yourselves, and only the newest one.** It has the passwords that both
  of you began with, and they open the books in it. Cloudflare doesn't get them, because
  they aren't in one of its files but in the list of what is in the zip.
- **Upload it as it is.** In its files the books are sealed. Anything else you upload
  can be read by whoever finds its address.
- **A newer version is made from the newest zip**, so don't lose it. One that was unpacked
  and packed again won't do, because that loses the passwords in it. The site itself
  doesn't need the zip any more once it is uploaded.
- **Never delete the database `his-her-180`.** It holds the days, the notes and the
  passwords, and the keys that open the notes and the books.
- **Who can read the notes.** On the site, only the person who wrote them. But whoever
  has the Cloudflare login has the database with its keys, and could open everything.
- **If the site asks for an emailed code** before it opens, Cloudflare Access is
  switched on for the address. In the dashboard, open **Zero Trust**, **Access**,
  **Applications**, and take 180.ylarena.online off the application that has it.
