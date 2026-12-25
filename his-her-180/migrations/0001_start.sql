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
