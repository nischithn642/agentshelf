import { createServer } from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';

const WEBHOOK_PATH = '/webhook';
const MAX_BODY_BYTES = 3 * 1024 * 1024;
const DEDUP_TTL_MS = 24 * 60 * 60 * 1000;
const DEDUP_MAX_ENTRIES = 100_000;
const MAX_CONCURRENT_HANDLERS = 20;

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

function validSignature(rawBody, header, appSecret) {
  if (typeof header !== 'string' || !header.startsWith('sha256=')) return false;
  const expected = 'sha256=' + createHmac('sha256', appSecret).update(rawBody).digest('hex');
  return safeEqual(header.toLowerCase(), expected);
}

function extractTextMessages(payload) {
  const out = [];
  if (!payload || typeof payload !== 'object') return out;
  for (const entry of Array.isArray(payload.entry) ? payload.entry : []) {
    for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
      if (change?.field !== 'messages') continue;
      const messages = change.value?.messages;
      for (const msg of Array.isArray(messages) ? messages : []) {
        if (
          msg?.type === 'text' &&
          typeof msg.id === 'string' && msg.id &&
          typeof msg.from === 'string' &&
          typeof msg.text?.body === 'string'
        ) {
          out.push({ id: msg.id, from: msg.from, text: msg.text.body });
        }
      }
    }
  }
  return out;
}

// Remembers message ids so Meta's redeliveries are dropped.
class SeenIds {
  #map = new Map(); // id -> expiresAt, insertion-ordered

  add(id) {
    const now = Date.now();
    this.#prune(now);
    const exp = this.#map.get(id);
    if (exp !== undefined && exp > now) return false;
    this.#map.delete(id);
    this.#map.set(id, now + DEDUP_TTL_MS);
    return true;
  }

  #prune(now) {
    for (const [id, exp] of this.#map) {
      if (exp > now && this.#map.size <= DEDUP_MAX_ENTRIES) break;
      this.#map.delete(id);
    }
  }
}

// Runs handlers in the background with bounded concurrency; failures are logged, never thrown.
class HandlerQueue {
  #pending = [];
  #active = 0;
  #idleWaiters = [];

  constructor(handler) {
    this.handler = handler;
  }

  push(item) {
    this.#pending.push(item);
    this.#drain();
  }

  #drain() {
    while (this.#active < MAX_CONCURRENT_HANDLERS && this.#pending.length) {
      const item = this.#pending.shift();
      this.#active++;
      Promise.resolve()
        .then(() => this.handler(item))
        .catch((err) => {
          console.error(`[whatsapp-webhook] onMessage failed for message ${item.id}:`, err);
        })
        .finally(() => {
          this.#active--;
          this.#drain();
          if (this.#active === 0 && this.#pending.length === 0) {
            for (const resolve of this.#idleWaiters.splice(0)) resolve();
          }
        });
    }
  }

  idle() {
    if (this.#active === 0 && this.#pending.length === 0) return Promise.resolve();
    return new Promise((resolve) => this.#idleWaiters.push(resolve));
  }
}

function send(res, status, body = '', contentType = 'text/plain; charset=utf-8') {
  if (res.headersSent) return;
  res.writeHead(status, { 'Content-Type': contentType, 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export async function start({
  port = process.env.PORT ?? 3000,
  verifyToken = process.env.WHATSAPP_VERIFY_TOKEN,
  appSecret = process.env.WHATSAPP_APP_SECRET,
  onMessage,
} = {}) {
  if (!verifyToken) throw new Error('verifyToken (or WHATSAPP_VERIFY_TOKEN) is required');
  if (!appSecret) throw new Error('appSecret (or WHATSAPP_APP_SECRET) is required');
  if (typeof onMessage !== 'function') throw new Error('onMessage must be a function');

  const seen = new SeenIds();
  const queue = new HandlerQueue(onMessage);

  function handleVerify(url, res) {
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');
    if (mode === 'subscribe' && token !== null && challenge !== null && safeEqual(token, verifyToken)) {
      return send(res, 200, challenge);
    }
    return send(res, 403, 'Forbidden');
  }

  async function handleEvent(req, res) {
    const raw = await readBody(req);
    if (!validSignature(raw, req.headers['x-hub-signature-256'], appSecret)) {
      return send(res, 401, 'Invalid signature');
    }
    let payload;
    try {
      payload = JSON.parse(raw.toString('utf8'));
    } catch {
      return send(res, 400, 'Invalid JSON');
    }
    const messages = extractTextMessages(payload);
    // Acknowledge first; handlers run in the background.
    send(res, 200, 'EVENT_RECEIVED');
    for (const msg of messages) {
      if (seen.add(msg.id)) queue.push(msg);
    }
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname.replace(/\/+$/, '') || '/';
      if (path !== WEBHOOK_PATH) return send(res, 404, 'Not Found');
      if (req.method === 'GET') return handleVerify(url, res);
      if (req.method === 'POST') return await handleEvent(req, res);
      res.setHeader('Allow', 'GET, POST');
      return send(res, 405, 'Method Not Allowed');
    } catch (err) {
      if (err?.status) return send(res, err.status, err.message);
      console.error('[whatsapp-webhook] request error:', err);
      send(res, 500, 'Internal Server Error');
    }
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  server.on('clientError', (_err, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    else socket.destroy();
  });

  server.listen(Number(port));
  await once(server, 'listening');

  let closing;
  return {
    port: server.address().port,
    server,
    close() {
      closing ??= (async () => {
        const closed = new Promise((resolve, reject) =>
          server.close((err) => (err ? reject(err) : resolve())),
        );
        server.closeIdleConnections();
        await closed;
        await queue.idle();
      })();
      return closing;
    },
  };
}
