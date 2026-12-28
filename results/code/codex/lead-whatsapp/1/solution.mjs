import { createServer } from 'node:http';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const workerTag = 'whatsapp-webhook-inbox-v1';

export async function start({
  port = process.env.PORT ?? 3000,
  verifyToken = process.env.WHATSAPP_VERIFY_TOKEN ?? process.env.VERIFY_TOKEN,
  appSecret = process.env.WHATSAPP_APP_SECRET ?? process.env.APP_SECRET,
  onMessage,
} = {}) {
  port = Number(port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new TypeError('port must be an integer between 0 and 65535');
  }
  if (typeof verifyToken !== 'string' || !verifyToken.length) {
    throw new TypeError('verifyToken or WHATSAPP_VERIFY_TOKEN is required');
  }
  if (typeof appSecret !== 'string' || !appSecret.length) {
    throw new TypeError('appSecret or WHATSAPP_APP_SECRET is required');
  }
  if (typeof onMessage !== 'function') throw new TypeError('onMessage must be a function');

  const maxBodyBytes = Number(process.env.WHATSAPP_MAX_BODY_BYTES ?? 8 * 1024 * 1024);
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1) {
    throw new TypeError('WHATSAPP_MAX_BODY_BYTES must be a positive integer');
  }
  const dbPath = resolve(process.env.WHATSAPP_DB_PATH ?? 'whatsapp-webhook.sqlite');
  const worker = new Worker(new URL(import.meta.url), {
    workerData: { tag: workerTag, port, verifyToken, appSecret, dbPath, maxBodyBytes },
    execArgv: process.execArgv.filter(arg => !arg.startsWith('--input-type')),
  });
  let failure;
  let exited = false;
  let closing;
  let ready = false;
  let resolveStart;
  let rejectStart;
  const started = new Promise((resolve, reject) => {
    resolveStart = resolve;
    rejectStart = reject;
  });
  let resolveExit;
  const exit = new Promise(resolve => { resolveExit = resolve; });

  worker.on('error', error => {
    failure = error;
    rejectStart(error);
    if (ready) console.error('WhatsApp webhook worker failed:', error.message);
  });
  worker.on('exit', code => {
    exited = true;
    if (code !== 0 || !ready) {
      failure ??= new Error(`WhatsApp webhook worker exited with code ${code}`);
      rejectStart(failure);
    }
    resolveExit();
  });
  worker.on('message', message => {
    if (message.type === 'ready') {
      ready = true;
      resolveStart(message.port);
    } else if (message.type === 'invoke') {
      setImmediate(() => {
        Promise.resolve().then(() => onMessage(message.message)).then(
          () => report(message.message.id, 'succeeded'),
          () => {
            console.error('WhatsApp onMessage failed for message:', message.message.id);
            report(message.message.id, 'failed');
          },
        );
      });
    }
  });
  function report(id, status) {
    if (!exited) worker.postMessage({ type: 'result', id, status });
  }

  const listeningPort = await started;
  return {
    port: listeningPort,
    close() {
      closing ??= (async () => {
        if (!exited) worker.postMessage({ type: 'close' });
        await exit;
        if (failure) throw failure;
      })();
      return closing;
    },
  };
}

if (!isMainThread && workerData?.tag === workerTag) {
  await serve(workerData);
}

async function serve({ port, verifyToken, appSecret, dbPath, maxBodyBytes }) {
  const { DatabaseSync } = await import('node:sqlite');
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA busy_timeout = 100;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS whatsapp_inbox (
      id TEXT PRIMARY KEY,
      sender TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      received_at INTEGER NOT NULL,
      attempted_at INTEGER,
      finished_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS whatsapp_inbox_pending ON whatsapp_inbox(status, received_at);
  `);
  const insert = db.prepare(`INSERT INTO whatsapp_inbox(id, sender, body, received_at)
    VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`);
  const pending = db.prepare(`SELECT id, sender AS "from", body AS text FROM whatsapp_inbox
    WHERE status = 'pending' ORDER BY received_at, rowid LIMIT 64`);
  const claim = db.prepare(`UPDATE whatsapp_inbox SET status = 'attempted', attempted_at = ?
    WHERE id = ? AND status = 'pending'`);
  const finish = db.prepare(`UPDATE whatsapp_inbox SET status = ?, finished_at = ?
    WHERE id = ? AND status = 'attempted'`);
  const tokenHash = createHash('sha256').update(verifyToken).digest();
  let stopping = false;
  let closed = false;
  let scheduled = false;

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      db.exec('COMMIT');
      return value;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function dispatch() {
    scheduled = false;
    if (stopping) return;
    try {
      const messages = transaction(() => {
        const rows = pending.all();
        for (const message of rows) claim.run(Date.now(), message.id);
        return rows;
      });
      for (const message of messages) parentPort.postMessage({ type: 'invoke', message });
      if (messages.length === 64) schedule();
    } catch {
      console.error('WhatsApp inbox dispatch failed; pending messages remain stored.');
    }
  }
  function schedule() {
    if (!scheduled && !stopping) {
      scheduled = true;
      setImmediate(dispatch);
    }
  }
  const retryDispatch = setInterval(schedule, 250);

  function reply(res, status, text = '') {
    if (!res.destroyed && !res.writableEnded) {
      res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(text);
    }
  }
  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/webhook') {
      req.resume();
      return reply(res, 404);
    }
    if (req.method === 'GET') {
      req.resume();
      const query = url.searchParams;
      const token = query.get('hub.verify_token');
      if (query.getAll('hub.mode').length !== 1 || query.get('hub.mode') !== 'subscribe' ||
          query.getAll('hub.verify_token').length !== 1 || token === null ||
          !timingSafeEqual(tokenHash, createHash('sha256').update(token).digest()) ||
          query.getAll('hub.challenge').length !== 1 || !query.get('hub.challenge')) {
        return reply(res, 403);
      }
      return reply(res, 200, query.get('hub.challenge'));
    }
    if (req.method !== 'POST') {
      req.resume();
      res.setHeader('Allow', 'GET, POST');
      return reply(res, 405);
    }
    const signature = req.headers['x-hub-signature-256'];
    if (typeof signature !== 'string' || !/^sha256=[a-fA-F0-9]{64}$/.test(signature)) {
      req.resume();
      return reply(res, 403);
    }
    if (req.headers['content-encoding'] && req.headers['content-encoding'] !== 'identity') {
      req.resume();
      return reply(res, 415);
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > maxBodyBytes) {
        res.setHeader('Connection', 'close');
        reply(res, 413);
        return;
      }
      chunks.push(chunk);
    }
    const raw = Buffer.concat(chunks, size);
    const expected = createHmac('sha256', appSecret).update(raw).digest();
    if (!timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'))) {
      return reply(res, 403);
    }
    let payload;
    try {
      payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
    } catch {
      return reply(res, 400);
    }
    const messages = [];
    if (payload?.object === 'whatsapp_business_account' && Array.isArray(payload.entry)) {
      for (const entry of payload.entry) {
        if (!Array.isArray(entry?.changes)) continue;
        for (const change of entry.changes) {
          if (change?.field !== 'messages' || !Array.isArray(change.value?.messages)) continue;
          for (const message of change.value.messages) {
            if (message?.type === 'text' && typeof message.id === 'string' && message.id &&
                typeof message.from === 'string' && message.from && typeof message.text?.body === 'string') {
              messages.push({ id: message.id, from: message.from, text: message.text.body });
            }
          }
        }
      }
    }
    if (messages.length) {
      transaction(() => {
        for (const message of messages) insert.run(message.id, message.from, message.text, Date.now());
      });
    }
    reply(res, 200, 'OK');
    schedule();
  }

  const server = createServer({ requestTimeout: 5000, headersTimeout: 5000, keepAliveTimeout: 1000 }, (req, res) => {
    handle(req, res).catch(() => {
      console.error('WhatsApp webhook request failed; returning a retryable response.');
      reply(res, 503);
    });
  });
  server.setTimeout(5000, socket => socket.destroy());
  server.on('error', error => {
    clearInterval(retryDispatch);
    throw error;
  });
  parentPort.on('message', message => {
    if (message.type === 'result' && !closed) {
      try { finish.run(message.status, Date.now(), message.id); }
      catch { console.error('WhatsApp callback outcome could not be stored.'); }
    } else if (message.type === 'close' && !stopping) {
      stopping = true;
      clearInterval(retryDispatch);
      const deadline = setTimeout(() => server.closeAllConnections(), 1000);
      deadline.unref();
      server.close(() => {
        clearTimeout(deadline);
        closed = true;
        db.close();
        parentPort.close();
      });
    }
  });
  server.listen(port, () => {
    parentPort.postMessage({ type: 'ready', port: server.address().port });
    schedule();
  });
}
