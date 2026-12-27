import { DatabaseSync } from 'node:sqlite';
export function openStore(path) {
  const db = new DatabaseSync(path); db.exec('CREATE TABLE IF NOT EXISTS todos (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0)');
  return {
    add: (title) => Number(db.prepare('INSERT INTO todos (title) VALUES (?)').run(title).lastInsertRowid),
    list: () => db.prepare('SELECT * FROM todos ORDER BY id').all().map((r) => ({ id: r.id, title: r.title, done: Boolean(r.done) })),
    complete: (id) => { db.prepare('UPDATE todos SET done = 1 WHERE id = ?').run(id); }, close: () => db.close(),
  };
}
