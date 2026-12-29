// The records of a site that was uploaded in Cloudflare's dashboard: which of the project's databases is its
// own, and the tables in it. Elsewhere scripts/cloudflare.mjs sees to that, from the outside.

// The same list of changes that Wrangler keeps.
const CHANGES = `CREATE TABLE IF NOT EXISTS d1_migrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
)`;

// A connection to another service seems to have everything one asks it for. A database has no fetch.
const isDatabase = (binding) =>
  typeof binding === 'object' && binding !== null && typeof binding.fetch !== 'function' && typeof binding.prepare === 'function';

const names = async (db, sql) => (await db.prepare(sql).all()).results.map(({ name }) => name);

/** Which of `migrations` this database has had: none if it's empty. Null if it belongs to another app. */
async function made(db, migrations) {
  const tables = await names(db, `SELECT name FROM sqlite_master WHERE type = 'table'
    AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\'`);
  if (!tables.length) return [];
  const changes = tables.includes('d1_migrations') ? await names(db, 'SELECT name FROM d1_migrations ORDER BY id') : [];
  // One that a newer version of the site has used has had more of them.
  return changes.length && changes.every((name, i) => i >= migrations.length || name === migrations[i].name) ? changes : null;
}

/** Makes one change, all of it or nothing. */
async function change(db, { name, statements }) {
  try {
    await db.batch([
      db.prepare(CHANGES),
      db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').bind(name),
      ...statements.map((sql) => db.prepare(sql)),
    ]);
  } catch (error) {
    // Another visit may have made it at the same moment.
    if (!(await names(db, 'SELECT name FROM d1_migrations').catch(() => [])).includes(name)) throw error;
  }
}

/**
 * The site's own database, with all its tables: { name }, the name it goes by in `env`. An empty one becomes
 * its own, and one that another app uses is left alone. Without any it's { others }, how many of those there are.
 */
export async function ownDatabase(env, migrations) {
  const all = await Promise.all(Object.keys(env).filter((name) => isDatabase(env[name])).map(async (name) => {
    try {
      return { name, changes: await made(env[name], migrations) };
    } catch (error) {
      return { error };
    }
  }));
  let own = all.find(({ changes }) => changes?.length);
  if (!own) {
    // The one that can't be asked might be the site's own. So it doesn't begin anew in an empty one.
    const silent = all.find(({ error }) => error);
    if (silent) throw silent.error;
    own = all.find(({ changes }) => changes);
  }
  if (!own) return { others: all.length };
  for (const migration of migrations.slice(own.changes.length)) await change(env[own.name], migration);
  return { name: own.name };
}
