import http from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';

const MAX_BODY_BYTES = 3 * 1024 * 1024;
const DEDUPE_TTL_MS = 24 * 60 * 60 * 1000;
const DEDUPE_MAX_ENTRIES = 100_000;

// Remembers message ids for a while so Meta's redeliveries are dropped.
// Bounded by age and count so memory cannot grow without limit.
class SeenIds {
  #map = new Map();

  addIfNew(id) {
    const now = Date.now();
    this.#prune(now);
    if (this.#map.has(id)) return false;
    this.#map.set(id, now);
    return true;
  }

  #prune(now) {
    for (const [id, at] of this.#map) {
      if (now - at < DEDUPE_TTL_MS && this.#map.size <= DEDUPE_MAX_ENTRIES) break;
      this.#map.delete(id);
    }
  }
}

function validSignature(appSecret, rawBody, header) {
  if (typeof header !== 'string' || !header.startsWith('sha256=')) return false;
  const received = Buffer.from(header.slice(7), 'hex');
  const expected = createHmac('sha256', appSecret).update(rawBody).digest();
  return received.length === expected.length && timingSafeEqual(received, expected);
}

function extractTextMessages(payload) {
  const out = [];
  const entries = Array.isArray(payload?.entry) ? payload.entry : [];
  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const messages = Array.isArray(change?.value?.messages) ? change.value.messages : [];
      for (const m of messages) {
        if (m?.type !== 'text' || typeof m.id !== 'string' || typeof m.text?.body !== 'string') continue;
        out.push({ id: m.id, from: String(m.from ?? ''), text: m.text.body });
      }
    }
  }
  return out;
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
  if (!verifyToken) throw new Error('verifyToken (or WHATSAPP_VERIFY_TOKEN) is required');
  if (!appSecret) throw new Error('appSecret (or WHATSAPP_APP_SECRET) is required');
  if (typeof onMessage !== 'function') throw new Error('onMessage must be a function');

  const seen = new SeenIds();

  // Runs the handler detached from the HTTP response; failures are isolated per message.
  const dispatch = (message) => {
    if (!seen.addIfNew(message.id)) return;
    setImmediate(() => {
      Promise.resolve()
        .then(() => onMessage(message))
        .catch((err) => logger.error?.(`onMessage failed for ${message.id}:`, err));
    });
  };

  const handleVerify = (res, url) => {
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');
    const tokenOk =
      typeof token === 'string' &&
      Buffer.byteLength(token) === Buffer.byteLength(verifyToken) &&
      timingSafeEqual(Buffer.from(token), Buffer.from(verifyToken));
    if (mode === 'subscribe' && tokenOk && challenge !== null) return send(res, 200, challenge);
    return send(res, 403, 'Forbidden');
  };

  const handleEvent = async (req, res) => {
    let raw;
    try {
      raw = await readBody(req);
    } catch (err) {
      return send(res, err.status ?? 400, 'Bad Request');
    }
    if (!validSignature(appSecret, raw, req.headers['x-hub-signature-256'])) {
      return send(res, 401, 'Invalid signature');
    }
    let payload;
    try {
      payload = JSON.parse(raw.toString('utf8'));
    } catch {
      return send(res, 400, 'Invalid JSON');
    }
    // Acknowledge first so Meta never waits on our handler.
    send(res, 200, 'EVENT_RECEIVED');
    for (const message of extractTextMessages(payload)) dispatch(message);
  };

  const server = http.createServer((req, res) => {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return send(res, 400, 'Bad Request');
    }
    if (url.pathname !== '/webhook') return send(res, 404, 'Not Found');
    if (req.method === 'GET') return handleVerify(res, url);
    if (req.method === 'POST') {
      return handleEvent(req, res).catch((err) => {
        logger.error?.('webhook handler error:', err);
        send(res, 500, 'Internal Server Error');
      });
    }
    res.setHeader('Allow', 'GET, POST');
    return send(res, 405, 'Method Not Allowed');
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
  server.on('error', (err) => logger.error?.('server error:', err));

  return {
    server,
    port: server.address().port,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
        server.closeIdleConnections();
      }),
  };
}
