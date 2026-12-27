import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const BUSY_TIMEOUT_MS = Number(process.env.LEAD_STORE_BUSY_TIMEOUT_MS) || 10_000;

function normalizePhone(phone) {
  if (typeof phone !== 'string' && typeof phone !== 'number') {
    throw new TypeError('phone is required');
  }
  const raw = String(phone).trim();
  const normalized = (raw.startsWith('+') ? '+' : '') + raw.replace(/[^0-9]/g, '');
  if (normalized.replace('+', '') === '') throw new TypeError('phone is required');
  return normalized;
}

function optionalText(value) {
  return value == null ? null : String(value);
}

export function openLeadStore(file) {
  const path = resolve(file);
  mkdirSync(dirname(path), { recursive: true });

  const db = new DatabaseSync(path, { timeout: BUSY_TIMEOUT_MS });
  db.exec(`
    PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS};
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS leads (
      id     INTEGER PRIMARY KEY AUTOINCREMENT,
      phone  TEXT NOT NULL UNIQUE,
      name   TEXT,
      source TEXT,
      visits INTEGER NOT NULL DEFAULT 1
    );
  `);

  const upsert = db.prepare(`
    INSERT INTO leads (phone, name, source, visits) VALUES (?, ?, ?, 1)
    ON CONFLICT(phone) DO UPDATE SET
      name = excluded.name,
      source = excluded.source,
      visits = visits + 1
    RETURNING phone, name, source, visits
  `);
  const selectAll = db.prepare(
    'SELECT phone, name, source, visits FROM leads ORDER BY id'
  );

  return {
    async save({ phone, name, source } = {}) {
      const row = upsert.get(normalizePhone(phone), optionalText(name), optionalText(source));
      return { ...row };
    },
    async all() {
      return selectAll.all().map((row) => ({ ...row }));
    },
    async close() {
      if (db.isOpen) db.close();
    },
  };
}
