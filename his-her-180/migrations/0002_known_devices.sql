-- Devices that have logged in before. Strangers can use up everyone else's tries at a
-- password, and not theirs. Kept as hashes, like logins.
CREATE TABLE devices (
  digest TEXT NOT NULL,
  who TEXT NOT NULL CHECK (who IN ('his', 'her')),
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (digest, who)
) WITHOUT ROWID;
