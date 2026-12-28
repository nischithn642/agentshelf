import { DatabaseSync } from 'node:sqlite';

export function openStore(path) {
  if (typeof path !== 'string' || path.trim().length === 0) {
    throw new TypeError('path must be a non-empty string');
  }

  const db = new DatabaseSync(path);
  let closed = false;

  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = DELETE;
      PRAGMA synchronous = FULL;
      CREATE TABLE IF NOT EXISTS tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1))
      ) STRICT;
    `);

    const insert = db.prepare(
      'INSERT INTO tasks (title) VALUES (?) RETURNING id, title, done',
    );
    const select = db.prepare('SELECT id, title, done FROM tasks ORDER BY id ASC');
    const finish = db.prepare('UPDATE tasks SET done = 1 WHERE id = ?');

    function assertOpen() {
      if (closed) throw new Error('Store is closed');
    }

    function toTask(row) {
      return { id: row.id, title: row.title, done: row.done === 1 };
    }

    return {
      add(title) {
        assertOpen();
        if (typeof title !== 'string' || title.trim().length === 0) {
          throw new TypeError('title must be a non-empty string');
        }
        return toTask(insert.get(title));
      },

      list() {
        assertOpen();
        return select.all().map(toTask);
      },

      complete(id) {
        assertOpen();
        if (!Number.isSafeInteger(id) || id <= 0) {
          throw new TypeError('id must be a positive safe integer');
        }
        return finish.run(id).changes > 0;
      },

      close() {
        if (!closed) {
          db.close();
          closed = true;
        }
      },
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
