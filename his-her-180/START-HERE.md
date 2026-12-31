# Put his & her 180 online

Everything happens in Cloudflare's dashboard, in a browser. You need two things: the
Cloudflare login that has ylarena.online, and `his-her-180-site.zip`. The names in the
dashboard can differ a little from the ones here.

Is the site online already, and is this a newer zip? Then step 3 is all there is to do.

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
either of you has to do.

After that the phone stays logged in for a year, in the browser where you logged in.
Some apps, such as Messenger, open links in a small browser of their own. Its menu
has a way to open the link in the phone's own browser. Use that before you log in.

Until you change them, whoever has seen both passwords can open both books. To have one
that nobody else knows, open **Settings** and choose your own.

To open the site like an app, choose **Add to Home Screen** in the phone's browser.
An iPhone may ask for the password once more there. If the old app is still on the
home screen, delete its icon. It opens the new site too, but can keep its old name
and picture.

Day 1 is Friday 1 January 2027. Until then the books can be read, and nothing can
be coloured in yet.

The site has three looks, with the same pages, days and notes in each: Garden, Dahlia and
Coffee. Press **Look** at the top of any page to change between them, and to choose
**Light** or **Dark**. The same buttons are in **Settings**. Each phone or computer
remembers its own choice.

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
copy**. You get one file with your coloured days, your ticks and everything you've
written. Each person can do that for their own book only.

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
