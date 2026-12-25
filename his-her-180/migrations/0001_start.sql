-- Times are milliseconds since 1970. Tokens are kept only as SHA-256.

CREATE TABLE accounts (
  who TEXT PRIMARY KEY CHECK (who IN ('his', 'her')),
  salt TEXT NOT NULL,
  verifier TEXT NOT NULL,
  flower_open INTEGER NOT NULL DEFAULT 0
);

-- A set-up link is deleted once it has been used.
CREATE TABLE links (
  digest TEXT PRIMARY KEY,
  who TEXT NOT NULL CHECK (who IN ('his', 'her')),
  expires_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  digest TEXT PRIMARY KEY,
  who TEXT NOT NULL REFERENCES accounts (who),
  expires_at INTEGER NOT NULL
);

-- Password tries, per address and per account.
CREATE TABLE attempts (
  bucket TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  resets_at INTEGER NOT NULL
);

CREATE TABLE days (
  who TEXT NOT NULL REFERENCES accounts (who),
  day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 180),
  done INTEGER NOT NULL DEFAULT 0,
  skin INTEGER NOT NULL DEFAULT 0,
  move INTEGER NOT NULL DEFAULT 0,
  mind INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (who, day)
) WITHOUT ROWID;

-- sealed is the encrypted text, or nothing for a note that has been emptied. rev
-- goes up by one with every save, so an older copy can't replace a newer one.
CREATE TABLE notes (
  who TEXT NOT NULL REFERENCES accounts (who),
  page TEXT NOT NULL,
  rev INTEGER NOT NULL,
  sealed TEXT NOT NULL,
  PRIMARY KEY (who, page)
) WITHOUT ROWID;
