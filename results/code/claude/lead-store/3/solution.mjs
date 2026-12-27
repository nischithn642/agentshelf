import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const BUSY_TIMEOUT_MS = Number(process.env.LEAD_STORE_BUSY_TIMEOUT_MS) || 15000;

function normalizePhone(phone) {
  if (typeof phone !== 'string' && typeof phone !== 'number') {
    throw new TypeError('phone is required');
  }
  const normalized = String(phone).trim().replace(/[\s\-().]/g, '');
  if (!normalized) throw new TypeError('phone is required');
  return normalized;
}

function optionalText(value, field) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new TypeError(`${field} must be a string`);
  return value;
}

export function openLeadStore(file) {
  if (!file || typeof file !== 'string') throw new TypeError('file path is required');
  const path = resolve(file);
  mkdirSync(dirname(path), { recursive: true });

  const db = new DatabaseSync(path, { timeout: BUSY_TIMEOUT_MS });
  // WAL lets many processes read while one writes; synchronous=FULL fsyncs the
  // WAL on every commit so a saved lead survives a crash or power loss.
  db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA synchronous = FULL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS leads (
      id     INTEGER PRIMARY KEY AUTOINCREMENT,
      phone  TEXT NOT NULL UNIQUE,
      name   TEXT,
      source TEXT,
      visits INTEGER NOT NULL DEFAULT 1
    )
  `);

  const upsert = db.prepare(`
    INSERT INTO leads (phone, name, source, visits) VALUES (?, ?, ?, 1)
    ON CONFLICT(phone) DO UPDATE SET
      name = excluded.name,
      source = excluded.source,
      visits = leads.visits + 1
    RETURNING phone, name, source, visits
  `);
  const selectAll = db.prepare(
    'SELECT phone, name, source, visits FROM leads ORDER BY id ASC'
  );

  let closed = false;
  const ensureOpen = () => {
    if (closed) throw new Error('lead store is closed');
  };

  return {
    async save({ phone, name, source } = {}) {
      ensureOpen();
      const row = upsert.get(
        normalizePhone(phone),
        optionalText(name, 'name'),
        optionalText(source, 'source')
      );
      return { ...row };
    },
    async all() {
      ensureOpen();
      return selectAll.all().map((row) => ({ ...row }));
    },
    async close() {
      if (closed) return;
      closed = true;
      db.close();
    },
  };
}
