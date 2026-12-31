-- Everything else that a person keeps: what they drank, how they felt and what they ticked on a day, their own rituals,
-- how often they want to be reminded, their notebook, and what they asked. Each thing has a name, see src/drawers.js.
-- It is sealed like a note, and rev goes up by one with every save.
CREATE TABLE drawers (
  who TEXT NOT NULL REFERENCES accounts (who),
  name TEXT NOT NULL,
  rev INTEGER NOT NULL,
  sealed TEXT NOT NULL,
  PRIMARY KEY (who, name)
) WITHOUT ROWID;

-- The phones and computers that are reminded to drink water. id is the SHA-256 of the address that a reminder goes to,
-- and sealed is that address with its keys. session is the login that switched it on: when that ends, so do the
-- reminders. sent is the time of the last one, or of when they were switched on.
CREATE TABLE pushes (
  id TEXT PRIMARY KEY,
  who TEXT NOT NULL REFERENCES accounts (who),
  session TEXT NOT NULL,
  sealed TEXT NOT NULL,
  sent INTEGER NOT NULL
) WITHOUT ROWID;
