-- Keys that the site keeps by itself where it was uploaded in Cloudflare's dashboard, see src/upload.js:
-- one for the notes, and one for each set of sealed books. Put online with scripts/cloudflare.mjs, it has
-- a secret of the Worker instead, and this stays empty.
CREATE TABLE keys (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL
) WITHOUT ROWID;
