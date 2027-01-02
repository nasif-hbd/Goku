# The Android app is an app of its own

Asked for on 2 January 2027: an app that needs no Chrome, for Android 12 and newer, phone and tablet, all in one file.

**Before:** a small shell that asked Chrome to show the site. Without Chrome, or with Chrome switched off, there was little left of it.

**Now:** the app shows the site in its own window, with the web view that every Android has. Nothing else has to be installed. There are no libraries in it, so the file stays near 130 kB.

## What the app does itself

| What | How |
| --- | --- |
| Water reminders | Android's own alarm wakes the app at each time. No push service and no clock Worker are needed. Right before it shows one, the app asks the site whether that person still wants it: changed times, a pause and a logout count at once. With no connection it keeps to the last plan. |
| "I drank a glass" | On the reminder itself. It is written down without opening the app. |
| Saving a copy | Goes to Downloads. |
| A ritual's timer | Keeps the screen on while it runs. |
| No connection | Says so, and goes on by itself. |
| Links to other sites | Open in the browser, never in the app. |

A reminder says that it's time to drink, and nothing about the person.

## Decisions

- **Only the site itself can talk to the app.** Any other address leaves the app, so nothing else can set reminders or save files.
- **A refused certificate is refused.** The app says that the connection isn't safe and offers no way around it.
- **The same signing key for good.** Android takes an update only with the same key, and `build.mjs` stops when the key is another one.
- **The site carries the app.** `/holy-glow-up.apk` is part of the one zip, and the settings link to it. Inside the app that link is hidden.
- **Older than Android 12 is left out**, as asked.

## Tried on

Emulated devices, with the file tapped in Files as people do: a phone with Android 12 (and its web view from 2021) and a tablet with Android 14. The makers' own installers (vivo, Xiaomi) can't be tried here.
