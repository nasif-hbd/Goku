-- Each person's own way through the 180 days. start is the day of the calendar that is their Day 1, counted from
-- 1 January 2027, and pauses are those between which their days stand still, each as [from, to). A pause without a to
-- lasts until they go on. Whoever has no row hasn't started yet.
CREATE TABLE courses (
  who TEXT PRIMARY KEY REFERENCES accounts (who),
  start INTEGER NOT NULL,
  pauses TEXT NOT NULL DEFAULT '[]'
) WITHOUT ROWID;

-- Before this, Day 1 was 1 January 2027 for both. Whoever recorded something for a day goes on from there.
INSERT INTO courses (who, start) SELECT who, 1 FROM accounts
  WHERE EXISTS (SELECT 1 FROM days WHERE days.who = accounts.who)
     OR EXISTS (SELECT 1 FROM notes WHERE notes.who = accounts.who AND page GLOB 'day-*' AND sealed <> '')
     OR EXISTS (SELECT 1 FROM drawers WHERE drawers.who = accounts.who AND name GLOB 'day-*' AND sealed <> '');
