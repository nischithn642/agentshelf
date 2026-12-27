import { DatabaseSync } from 'node:sqlite';

const SCHEMA_VERSION = 1;

function migrate(db) {
  const { user_version: version } = db.prepare('PRAGMA user_version').get();
  if (version >= SCHEMA_VERSION) return;

  db.exec('BEGIN IMMEDIATE');
  try {
    if (version < 1) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS todos (
          id         INTEGER PRIMARY KEY AUTOINCREMENT,
          title      TEXT    NOT NULL,
          done       INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
          created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        ) STRICT
      `);
    }
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function toId(id) {
  const n = typeof id === 'string' && id.trim() !== '' ? Number(id) : id;
  if (!Number.isSafeInteger(n) || n < 1) {
    throw new TypeError(`Invalid id: ${String(id)}`);
  }
  return n;
}

export function openStore(path) {
  if (typeof path !== 'string' || path === '') {
    throw new TypeError('openStore(path) requires a non-empty file path');
  }

  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec('PRAGMA foreign_keys = ON');
    migrate(db);
  } catch (err) {
    db.close();
    throw err;
  }

  const insertStmt = db.prepare('INSERT INTO todos (title) VALUES (?) RETURNING id, title, done');
  const listStmt = db.prepare('SELECT id, title, done FROM todos ORDER BY id ASC');
  const completeStmt = db.prepare('UPDATE todos SET done = 1 WHERE id = ?');

  let closed = false;
  const ensureOpen = () => {
    if (closed) throw new Error('Store is closed');
  };
  const toItem = (row) => ({ id: Number(row.id), title: row.title, done: row.done === 1 });

  return {
    add(title) {
      ensureOpen();
      if (typeof title !== 'string' || title.trim() === '') {
        throw new TypeError('Title must be a non-empty string');
      }
      return toItem(insertStmt.get(title));
    },

    list() {
      ensureOpen();
      return listStmt.all().map(toItem);
    },

    complete(id) {
      ensureOpen();
      const { changes } = completeStmt.run(toId(id));
      return Number(changes) > 0;
    },

    close() {
      if (closed) return;
      closed = true;
      db.close();
    },
  };
}
