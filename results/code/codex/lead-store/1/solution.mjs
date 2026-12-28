import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export function openLeadStore(file) {
  if (typeof file !== 'string' || file.trim() === '' || file === ':memory:') {
    throw new TypeError('file must be a persistent database file path');
  }

  const path = resolve(file);
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);

  try {
    db.exec('PRAGMA busy_timeout = 30000');
    const { journal_mode } = db.prepare('PRAGMA journal_mode = WAL').get();
    if (journal_mode !== 'wal') {
      throw new Error('Could not enable SQLite WAL journaling');
    }
    db.exec(`
      PRAGMA synchronous = FULL;
      PRAGMA fullfsync = ON;
      PRAGMA checkpoint_fullfsync = ON;
      CREATE TABLE IF NOT EXISTS leads (
        id INTEGER PRIMARY KEY,
        phone TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        source TEXT NOT NULL,
        visits INTEGER NOT NULL DEFAULT 1 CHECK (visits >= 1)
      ) STRICT;
    `);

    const upsert = db.prepare(`
      INSERT INTO leads (phone, name, source, visits)
      VALUES (?, ?, ?, 1)
      ON CONFLICT (phone) DO UPDATE SET
        name = excluded.name,
        source = excluded.source,
        visits = leads.visits + 1
    `);
    const selectAll = db.prepare(`
      SELECT phone, name, source, visits FROM leads ORDER BY id ASC
    `);

    return {
      save({ phone, name, source }) {
        if (typeof phone !== 'string' || phone.trim() === '') {
          throw new TypeError('phone must be a nonempty string');
        }
        if (typeof name !== 'string' || typeof source !== 'string') {
          throw new TypeError('name and source must be strings');
        }
        upsert.run(phone, name, source);
      },
      all() {
        return selectAll.all().map(({ phone, name, source, visits }) => ({
          phone, name, source, visits,
        }));
      },
      close() {
        db.close();
      },
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
