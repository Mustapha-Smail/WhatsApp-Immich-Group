import Database from 'better-sqlite3';

// Append-only. Index i upgrades a database from user_version i to i + 1.
export const MIGRATIONS = [
  // v1: the original schema, kept so data directories from the first version upgrade in place.
  `CREATE TABLE IF NOT EXISTS jobs (
     id TEXT PRIMARY KEY,
     filename TEXT NOT NULL,
     mimetype TEXT NOT NULL,
     timestamp INTEGER NOT NULL,
     status TEXT NOT NULL DEFAULT 'pending',
     asset_id TEXT,
     last_error TEXT
   );
   CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
  // v2: retry bookkeeping, so failing jobs back off instead of blocking the queue.
  `ALTER TABLE jobs ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE jobs ADD COLUMN next_attempt_at INTEGER NOT NULL DEFAULT 0;
   CREATE INDEX IF NOT EXISTS jobs_queue ON jobs (status, next_attempt_at, timestamp);`,
  // v3: media imported from phone chat exports, keyed by content, so re-running an import resumes.
  `CREATE TABLE IF NOT EXISTS export_items (
     sha1 TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     taken_at INTEGER NOT NULL,
     status TEXT NOT NULL,
     asset_id TEXT,
     updated_at INTEGER NOT NULL
   );`,
  // v4: birthday messages. A send keeps the person's name, so history survives deleting them.
  // At most one scheduled send per person and year; tests and manual sends are not limited.
  `CREATE TABLE IF NOT EXISTS birthdays (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,
     month INTEGER NOT NULL,
     day INTEGER NOT NULL,
     year INTEGER,
     phone TEXT,
     target TEXT NOT NULL DEFAULT 'group',
     send_time TEXT,
     message TEXT,
     notes TEXT,
     enabled INTEGER NOT NULL DEFAULT 1,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE TABLE IF NOT EXISTS birthday_sends (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     birthday_id INTEGER,
     name TEXT NOT NULL,
     year INTEGER NOT NULL,
     kind TEXT NOT NULL,
     chat_id TEXT NOT NULL,
     text TEXT NOT NULL,
     status TEXT NOT NULL,
     error TEXT,
     message_id TEXT,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE UNIQUE INDEX IF NOT EXISTS birthday_sends_once ON birthday_sends (birthday_id, year) WHERE kind = 'scheduled';
   CREATE INDEX IF NOT EXISTS birthday_sends_recent ON birthday_sends (created_at);`,
  // v5: a person's own send window ends here; null = an exact time (send_time).
  'ALTER TABLE birthdays ADD COLUMN send_time_end TEXT;',
  // v6: rows of one grouped message (several people born the same day) share a group id.
  `ALTER TABLE birthday_sends ADD COLUMN group_id TEXT;
   CREATE INDEX IF NOT EXISTS birthday_sends_group ON birthday_sends (group_id);`,
];

/** Opens the state database and brings its schema up to date. */
export function openDatabase(file) {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  // The control CLI and the bridge's repositories write to the same file concurrently.
  db.pragma('busy_timeout = 5000');
  const version = db.pragma('user_version', { simple: true });
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v]);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
  return db;
}
