import http from 'node:http';
import crypto from 'node:crypto';

const MAX_BODY_BYTES = 3 * 1024 * 1024;
const DEDUP_TTL_MS = 3 * 24 * 60 * 60 * 1000; // Meta retries deliveries for days
const DEDUP_MAX_ENTRIES = 200_000;
const RETRY_DELAYS_MS = [1_000, 5_000, 30_000];

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function validSignature(header, rawBody, appSecret) {
  if (typeof header !== 'string' || !header.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  return safeEqual(header.slice(7).toLowerCase(), expected);
}

function extractTextMessages(payload) {
  const out = [];
  if (!payload || payload.object !== 'whatsapp_business_account') return out;
  for (const entry of Array.isArray(payload.entry) ? payload.entry : []) {
    for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
      if (change?.field !== 'messages') continue;
      const messages = change.value?.messages;
      for (const m of Array.isArray(messages) ? messages : []) {
        if (
          m?.type === 'text' &&
          typeof m.id === 'string' && m.id &&
          typeof m.from === 'string' &&
          typeof m.text?.body === 'string'
        ) {
          out.push({ id: m.id, from: m.from, text: m.text.body });
        }
      }
    }
  }
  return out;
}

class SeenIds {
  #map = new Map(); // id -> expiry; insertion order == expiry order

  // Returns true if the id was newly added.
  add(id) {
    const now = Date.now();
    for (const [key, expiry] of this.#map) {
      if (expiry > now && this.#map.size < DEDUP_MAX_ENTRIES) break;
      this.#map.delete(key);
    }
    if (this.#map.has(id)) return false;
    this.#map.set(id, now + DEDUP_TTL_MS);
    return true;
  }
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

function send(res, status, body = '', type = 'text/plain') {
  if (res.headersSent) return;
  res.writeHead(status, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

export async function start({
  port = Number(process.env.PORT ?? 3000),
  verifyToken = process.env.WHATSAPP_VERIFY_TOKEN,
  appSecret = process.env.WHATSAPP_APP_SECRET,
  onMessage,
  logger = console,
} = {}) {
  if (!verifyToken) throw new Error('verifyToken (WHATSAPP_VERIFY_TOKEN) is required');
  if (!appSecret) throw new Error('appSecret (WHATSAPP_APP_SECRET) is required');
  if (typeof onMessage !== 'function') throw new Error('onMessage must be a function');

  const seen = new SeenIds();
  const timers = new Set();
  let closed = false;

  function deliver(message, attempt = 0) {
    Promise.resolve()
      .then(() => onMessage(message))
      .catch((err) => {
        if (closed || attempt >= RETRY_DELAYS_MS.length) {
          logger.error?.(`onMessage failed for ${message.id}, giving up:`, err);
          return;
        }
        logger.warn?.(`onMessage failed for ${message.id} (attempt ${attempt + 1}), retrying:`, err);
        const t = setTimeout(() => {
          timers.delete(t);
          deliver(message, attempt + 1);
        }, RETRY_DELAYS_MS[attempt]);
        t.unref();
        timers.add(t);
      });
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/webhook') return send(res, 404, 'Not found');

    if (req.method === 'GET') {
      const mode = url.searchParams.get('hub.mode');
      const token = url.searchParams.get('hub.verify_token');
      const challenge = url.searchParams.get('hub.challenge');
      if (mode === 'subscribe' && token !== null && challenge !== null && safeEqual(token, verifyToken)) {
        return send(res, 200, challenge);
      }
      return send(res, 403, 'Forbidden');
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return send(res, 405, 'Method not allowed');
    }

    const raw = await readBody(req);
    if (!validSignature(req.headers['x-hub-signature-256'], raw, appSecret)) {
      return send(res, 401, 'Invalid signature');
    }

    let payload;
    try {
      payload = JSON.parse(raw.toString('utf8'));
    } catch {
      return send(res, 400, 'Invalid JSON');
    }

    // Acknowledge first; processing happens after the response is sent.
    send(res, 200, 'OK');

    for (const message of extractTextMessages(payload)) {
      if (seen.add(message.id)) deliver(message);
    }
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      if (err?.status === 413) return send(res, 413, 'Payload too large');
      logger.error?.('Webhook request failed:', err);
      send(res, 500, 'Internal error');
    });
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      server.off('error', reject);
      resolve();
    });
  });

  return {
    server,
    port: server.address().port,
    close() {
      closed = true;
      for (const t of timers) clearTimeout(t);
      timers.clear();
      return new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
        server.closeAllConnections();
      });
    },
  };
}
