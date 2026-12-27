import { DatabaseSync } from 'node:sqlite';
export function openLeadStore(file) {
  const db = new DatabaseSync(file, { timeout: 15000 });
  db.exec('PRAGMA busy_timeout = 15000; CREATE TABLE IF NOT EXISTS leads (id INTEGER PRIMARY KEY, phone TEXT UNIQUE NOT NULL, name TEXT, source TEXT, visits INTEGER NOT NULL DEFAULT 1)');
  const put = db.prepare('INSERT INTO leads (phone, name, source) VALUES (?, ?, ?) ON CONFLICT (phone) DO UPDATE SET name = excluded.name, source = excluded.source, visits = visits + 1');
  const get = db.prepare('SELECT phone, name, source, visits FROM leads ORDER BY id');
  return { save: ({ phone, name, source }) => { put.run(phone, name, source); }, all: () => get.all() };
}
