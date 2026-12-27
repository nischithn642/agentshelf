import http from 'node:http';

const envInt = (name, fallback) => {
  const n = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

// Sliding-window log limiter: keeps at most `limit` timestamps per caller.
export function createRateLimiter({ limit = 5, windowMs = 60_000, now = Date.now } = {}) {
  const hits = new Map();

  function prune(key, t) {
    const log = hits.get(key);
    if (!log) return [];
    while (log.length && log[0] <= t - windowMs) log.shift();
    if (!log.length) hits.delete(key);
    return log;
  }

  return {
    limit,
    windowMs,
    consume(key) {
      const t = now();
      const log = prune(key, t);
      if (log.length >= limit) {
        const retryAfterMs = log[0] + windowMs - t;
        return { allowed: false, remaining: 0, retryAfter: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
      }
      log.push(t);
      hits.set(key, log);
      return { allowed: true, remaining: limit - log.length, retryAfter: 0 };
    },
    sweep() {
      const t = now();
      for (const key of [...hits.keys()]) prune(key, t);
    },
  };
}

function clientKey(req, trustProxy) {
  if (trustProxy) {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

export async function start(port = Number(process.env.PORT) || 0) {
  const limiter = createRateLimiter({
    limit: envInt('RATE_LIMIT_MAX', 5),
    windowMs: envInt('RATE_LIMIT_WINDOW_MS', 60_000),
  });
  const trustProxy = /^(1|true|yes)$/i.test(process.env.TRUST_PROXY ?? '');

  const server = http.createServer((req, res) => {
    const result = limiter.consume(clientKey(req, trustProxy));
    res.setHeader('RateLimit-Limit', String(limiter.limit));
    res.setHeader('RateLimit-Remaining', String(result.remaining));

    if (!result.allowed) {
      res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(result.retryAfter) });
      res.end(JSON.stringify({ error: 'Too Many Requests' }));
      return;
    }

    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (req.method === 'GET' && path === '/ping') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('pong');
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not Found' }));
  });

  const sweeper = setInterval(() => limiter.sweep(), limiter.windowMs);
  sweeper.unref();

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
    async close() {
      clearInterval(sweeper);
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
        server.closeAllConnections();
      });
    },
  };
}
