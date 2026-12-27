import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const BUSY_TIMEOUT_MS = Number(process.env.LEAD_STORE_BUSY_TIMEOUT_MS) || 10_000;
const MAX_RETRIES = 5;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isBusy(err) {
  const code = err?.errcode ?? err?.code;
  return code === 5 || code === 6 || /SQLITE_BUSY|SQLITE_LOCKED|database is locked/i.test(String(err?.message));
}

// busy_timeout covers most contention; this covers the rare cases SQLite
// reports BUSY immediately (e.g. while another process switches to WAL).
async function withRetry(fn) {
  for (let attempt = 0; ; attempt++) {
    try {
      return fn();
    } catch (err) {
      if (!isBusy(err) || attempt >= MAX_RETRIES) throw err;
      await sleep(20 * 2 ** attempt + Math.random() * 20);
    }
  }
}

function cleanText(value, field) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new TypeError(`${field} must be a string`);
  }
  return String(value);
}

export async function openLeadStore(file) {
  if (typeof file !== 'string' || file === '') throw new TypeError('file path is required');
  const path = resolve(file);
  mkdirSync(dirname(path), { recursive: true });

  const db = new DatabaseSync(path, { timeout: BUSY_TIMEOUT_MS });

  await withRetry(() => {
    db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
    db.exec('PRAGMA journal_mode = WAL');
  });
  // FULL makes every commit fsync the WAL, so a saved lead survives a crash or power loss.
  db.exec('PRAGMA synchronous = FULL');
  await withRetry(() =>
    db.exec(`
      CREATE TABLE IF NOT EXISTS leads (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        phone      TEXT NOT NULL UNIQUE,
        name       TEXT,
        source     TEXT,
        visits     INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      )
    `),
  );

  const upsert = db.prepare(`
    INSERT INTO leads (phone, name, source) VALUES (?, ?, ?)
    ON CONFLICT(phone) DO UPDATE SET
      name       = excluded.name,
      source     = excluded.source,
      visits     = visits + 1,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    RETURNING phone, name, source, visits
  `);
  const selectAll = db.prepare('SELECT phone, name, source, visits FROM leads ORDER BY id');

  let closed = false;
  const ensureOpen = () => {
    if (closed) throw new Error('lead store is closed');
  };

  return {
    async save({ phone, name, source } = {}) {
      ensureOpen();
      const p = cleanText(phone, 'phone')?.trim();
      if (!p) throw new TypeError('phone is required');
      const row = await withRetry(() => upsert.get(p, cleanText(name, 'name'), cleanText(source, 'source')));
      return { ...row };
    },

    async all() {
      ensureOpen();
      return (await withRetry(() => selectAll.all())).map((r) => ({ ...r }));
    },

    async close() {
      if (closed) return;
      closed = true;
      db.close();
    },
  };
}
