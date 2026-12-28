import { createServer } from 'node:http';
import { performance } from 'node:perf_hooks';

const WINDOW_MS = 60_000;
const LIMIT = 5;

export async function start(port = process.env.PORT ?? 3000) {
  const listenPort = Number(port);
  if (!Number.isInteger(listenPort) || listenPort < 0 || listenPort > 65535) {
    throw new RangeError('port must be an integer between 0 and 65535');
  }
  const maxCallers = Number(process.env.RATE_LIMIT_MAX_CALLERS ?? 100_000);
  if (!Number.isSafeInteger(maxCallers) || maxCallers < 1) {
    throw new RangeError('RATE_LIMIT_MAX_CALLERS must be a positive safe integer');
  }

  const callers = new Map();
  const prune = (times, now) => {
    while (times.length && times[0] <= now - WINDOW_MS) times.shift();
  };
  const sweep = () => {
    const now = performance.now();
    for (const [caller, times] of callers) {
      prune(times, now);
      if (!times.length) callers.delete(caller);
    }
  };

  const server = createServer({
    requestTimeout: 15_000,
    headersTimeout: 10_000,
    keepAliveTimeout: 5_000,
    maxHeaderSize: 16_384,
  }, (req, res) => {
    const reply = (status, message, headers = {}) => {
      res.writeHead(status, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        ...headers,
      });
      res.end(message);
      req.resume();
    };

    // The transport address is authoritative; forwarded headers are untrusted.
    const caller = req.socket.remoteAddress ?? 'unknown';
    const now = performance.now();
    let times = callers.get(caller);
    if (times) prune(times, now);
    else {
      if (callers.size >= maxCallers) {
        reply(503, 'Rate limiter at capacity\n', { 'Retry-After': '60' });
        return;
      }
      times = [];
      callers.set(caller, times);
    }

    if (times.length >= LIMIT) {
      const retryAfter = Math.max(1, Math.ceil((times[0] + WINDOW_MS - now) / 1000));
      reply(429, 'Too many requests\n', { 'Retry-After': String(retryAfter) });
      return;
    }
    times.push(now);

    const pathname = req.url?.split('?', 1)[0];
    if (pathname !== '/ping') reply(404, 'Not found\n');
    else if (req.method !== 'GET') reply(405, 'Method not allowed\n', { Allow: 'GET' });
    else reply(200, 'pong\n');
  });

  await new Promise((resolve, reject) => {
    const onError = (error) => reject(error);
    server.once('error', onError);
    server.listen(listenPort, process.env.HOST ?? '0.0.0.0', () => {
      server.off('error', onError);
      resolve();
    });
  });

  const cleanup = setInterval(sweep, WINDOW_MS);
  cleanup.unref();
  let closing;
  return {
    async close() {
      if (!closing) {
        clearInterval(cleanup);
        closing = new Promise((resolve, reject) => {
          const timeout = setTimeout(() => server.closeAllConnections(), 5_000);
          timeout.unref();
          server.close((error) => {
            clearTimeout(timeout);
            callers.clear();
            if (error) reject(error);
            else resolve();
          });
        });
      }
      return closing;
    },
  };
}
